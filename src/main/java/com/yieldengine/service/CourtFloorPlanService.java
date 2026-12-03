package com.yieldengine.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.entity.SlotId;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.DynamicTranslationService;
import com.yieldengine.i18n.Messages;
import com.yieldengine.repository.SlotInventoryRepository;
import com.yieldengine.repository.TimeSlotRepository;
import com.yieldengine.repository.UnitRepository;
import com.yieldengine.repository.custom.CourtFloorPlanRepositoryCustom;
import com.yieldengine.validate.CourtFloorPlanValidator;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class CourtFloorPlanService {

    private final CourtFloorPlanRepositoryCustom floorPlanRepository;
    private final ObjectMapper json;
    private final InventoryService inventory;
    private final TimeSlotRepository timeSlots;
    private final SlotInventoryRepository slotInventory;
    private final UnitRepository units;
    private final VenueMasterFloorService masterFloors;

    @Autowired(required = false)
    private DynamicTranslationService translationService;

    @Autowired(required = false)
    private CourtFloorPlanValidator floorPlanValidator;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public BookingAvailability loadBookingAvailability(UUID groupId, Instant slotStart) {
        return loadBookingAvailability(groupId, slotStart, 1);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public BookingAvailability loadBookingAvailability(UUID groupId, Instant slotStart, int durationSlots) {
        var group = inventory.getResourceGroup(groupId);
        if (!InventoryService.isPublishedForBooking(group)) {
            throw new ResourceNotFoundException(Messages.get("inventory.group_not_found"));
        }
        int safeDuration = Math.max(1, Math.min(group.resolvedMaxDurationHours(), durationSlots));
        Instant now = floorPlanRepository.currentDbTime();
        List<com.yieldengine.entity.TimeSlot> span;
        boolean available = false;
        Instant blockEnd;
        try {
            span = TimeSlotSequenceHelper.resolveConsecutiveSlots(timeSlots, group, slotStart, safeDuration, false);
            blockEnd = span.get(span.size() - 1).getSlotEnd();
            available = span.stream().allMatch(s ->
                    InventoryService.isOpenForBooking(group, s, now) && slotInventory.findById(s.getId())
                            .filter(counts -> counts.getHeldCount() + counts.getConfirmedCount() < counts.getTotalCapacity())
                            .isPresent()
            );
        } catch (com.yieldengine.exception.SlotUnavailableException ex) {
            int mins = group.getSlotMinutes() != null ? group.getSlotMinutes() : 60;
            blockEnd = slotStart.plus(java.time.Duration.ofMinutes((long) mins * safeDuration));
        }
        final boolean isBlockAvailable = available;
        var courts = units.findAvailability(groupId, slotStart, blockEnd).stream()
                .map(unit -> new BookingCourt(unit.getId(), unit.getUnitNumber(), bookingStatus(unit, isBlockAvailable)))
                .toList();
        Layout layout = currentLayout(groupId);
        if (layout != null) {
            var visibleUnits = courts.stream().map(BookingCourt::id).collect(Collectors.toSet());
            var localizedPlacements = layout.placements().stream()
                    .filter(placement -> visibleUnits.contains(placement.unitId()))
                    .map(placement -> Messages.isEnglish() && translationService != null
                            ? new CourtPlacement(
                                    placement.unitId(),
                                    translationService.translate(placement.label(), "vi", "en"),
                                    placement.xCm(),
                                    placement.yCm(),
                                    placement.widthCm(),
                                    placement.lengthCm(),
                                    placement.zoneName() != null
                                            ? translationService.translate(placement.zoneName(), "vi", "en")
                                            : null,
                                    placement.surfaceSpec() != null
                                            ? translationService.translate(placement.surfaceSpec(), "vi", "en")
                                            : null,
                                    placement.features() != null
                                            ? placement.features().stream()
                                                    .map(f -> translationService.translate(f, "vi", "en")).toList()
                                            : null,
                                    placement.positionNote() != null
                                            ? translationService.translate(placement.positionNote(), "vi", "en")
                                            : null,
                                    placement.courtType(),
                                    placement.tier(),
                                    placement.rotationDeg())
                            : placement)
                    .toList();
            var localizedLandmarks = layout.landmarks().stream()
                    .map(lm -> Messages.isEnglish() && translationService != null
                            ? new FloorLandmark(
                                    lm.id(),
                                    lm.type(),
                                    translationService.translate(lm.label(), "vi", "en"),
                                    lm.xCm(),
                                    lm.yCm(),
                                    lm.widthCm(),
                                    lm.lengthCm())
                            : lm)
                    .toList();
            layout = new Layout(
                    layout.groupId(),
                    layout.widthCm(),
                    layout.lengthCm(),
                    localizedPlacements,
                    layout.version(),
                    layout.archetype(),
                    layout.venueModel(),
                    localizedLandmarks);
        }
        return new BookingAvailability(layout, courts, masterFloors.loadPublic(group.getTenant().getId(), groupId));
    }

    private static BookingStatus bookingStatus(UnitRepository.AvailabilityRow unit, boolean available) {
        if (!"ACTIVE".equals(unit.getStatus()) || unit.getMaintenance())
            return BookingStatus.UNAVAILABLE;
        if (unit.getOccupied())
            return BookingStatus.TAKEN;
        return available ? BookingStatus.AVAILABLE : BookingStatus.UNAVAILABLE;
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Editor load(UUID tenantId, UUID groupId) {
        requireGroup(tenantId, groupId, false);
        return new Editor(currentLayout(groupId), listUnits(tenantId, groupId));
    }

    public List<Layout> loadForVenue(UUID tenantId) {
        return floorPlanRepository.findByTenantId(tenantId).stream()
                .map(this::toLayout)
                .toList();
    }

    @Transactional
    public Layout save(UUID tenantId, UUID groupId, Draft draft) {
        requireGroup(tenantId, groupId, true);
        Layout current = currentLayout(groupId);
        int revision = current == null ? 0 : current.version();
        var activeUnits = listUnits(tenantId, groupId);
        var normalized = draft.placements().stream().map(CourtPlacement::normalized).toList();
        var normalizedLandmarks = (draft.landmarks() == null ? List.<FloorLandmark>of() : draft.landmarks())
                .stream()
                .map(FloorLandmark::normalized)
                .toList();
        String archetype = normalizeArchetype(draft.archetype());
        VenueModelSpec modelSpec = draft.venueModel() != null
                ? draft.venueModel().normalized()
                : VenueModelSpec.empty();

        if (floorPlanValidator != null) {
            floorPlanValidator.validateDraft(draft, revision, normalized, normalizedLandmarks, activeUnits);
        } else {
            if (draft.version() != revision) {
                throw new BusinessConflictException("FLOORPLAN_VERSION_CONFLICT",
                        Messages.get("booking.floorplan_stale"));
            }
            CourtFloorPlanValidator.validatePlacements(draft, normalized, activeUnits);
            CourtFloorPlanValidator.validateLandmarks(draft, normalizedLandmarks);
        }

        floorPlanRepository.upsertFloorPlan(
                groupId,
                tenantId,
                draft.widthCm(),
                draft.lengthCm(),
                toJson(normalized),
                revision + 1,
                archetype,
                toJson(modelSpec),
                toJson(normalizedLandmarks)
        );

        return new Layout(
                groupId,
                draft.widthCm(),
                draft.lengthCm(),
                normalized,
                revision + 1,
                archetype,
                modelSpec,
                normalizedLandmarks);
    }

    private void requireGroup(UUID tenantId, UUID groupId, boolean forUpdate) {
        if (!floorPlanRepository.existsActiveGroup(tenantId, groupId, forUpdate)) {
            throw new ResourceNotFoundException(Messages.get("booking.group_not_found_in_venue"));
        }
    }

    private Layout currentLayout(UUID groupId) {
        return floorPlanRepository.findByGroupId(groupId)
                .map(this::toLayout)
                .orElse(null);
    }

    private List<PhysicalCourt> listUnits(UUID tenantId, UUID groupId) {
        return floorPlanRepository.findPhysicalCourts(tenantId, groupId).stream()
                .map(row -> new PhysicalCourt(row.id(), row.unitNumber()))
                .toList();
    }

    static void validatePlacements(Draft draft, List<CourtPlacement> placements, List<PhysicalCourt> units) {
        CourtFloorPlanValidator.validatePlacements(draft, placements, units);
    }

    static void validateLandmarks(Draft draft, List<FloorLandmark> landmarks) {
        CourtFloorPlanValidator.validateLandmarks(draft, landmarks);
    }

    private static String normalizeArchetype(String raw) {
        if (raw == null || raw.isBlank())
            return "PARALLEL_FACING";
        return raw.strip().toUpperCase(Locale.ROOT);
    }

    private Layout toLayout(CourtFloorPlanRepositoryCustom.StoredCourtFloorPlan row) {
        try {
            List<CourtPlacement> placements = json.readValue(
                    row.placementsJson(),
                    new TypeReference<List<CourtPlacement>>() {
                    });
            String archetype = row.archetype();
            String modelRaw = row.venueModelJson();
            VenueModelSpec venueModel = modelRaw == null || modelRaw.isBlank()
                    ? VenueModelSpec.empty()
                    : json.readValue(modelRaw, VenueModelSpec.class);
            String landmarksRaw = row.landmarksJson();
            List<FloorLandmark> landmarks = landmarksRaw == null || landmarksRaw.isBlank()
                    ? List.of()
                    : json.readValue(landmarksRaw, new TypeReference<List<FloorLandmark>>() {
                    });
            return new Layout(
                    row.groupId(),
                    row.widthCm(),
                    row.lengthCm(),
                    placements,
                    row.version(),
                    normalizeArchetype(archetype),
                    venueModel,
                    landmarks);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException(Messages.get("floorplan.decode_failed"), ex);
        }
    }

    private String toJson(Object value) {
        try {
            return json.writeValueAsString(value);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException(Messages.get("floorplan.encode_failed"), ex);
        }
    }

    public record PhysicalCourt(UUID id, String unitNumber) {
    }

    public enum BookingStatus {
        AVAILABLE, TAKEN, UNAVAILABLE
    }

    public record BookingCourt(UUID id, String unitNumber, BookingStatus status) {
    }

    public record BookingAvailability(Layout layout, List<BookingCourt> courts,
            VenueMasterFloorService.Layout masterFloor) {
    }

    public record Editor(Layout layout, List<PhysicalCourt> units) {
    }

    public record VenueModelSpec(
            @Size(max = 32) String environmentType,
            @Size(max = 120) String surfaceType,
            @Size(max = 120) String lightingType,
            @Size(max = 32) String ceilingHeightM,
            List<@Size(max = 64) String> amenities,
            @Size(max = 400) String overviewNote) {
        public static VenueModelSpec empty() {
            return new VenueModelSpec("COVERED_DOME", null, null, null, List.of(), null);
        }

        public VenueModelSpec normalized() {
            String env = environmentType == null || environmentType.isBlank()
                    ? "COVERED_DOME"
                    : environmentType.strip().toUpperCase(Locale.ROOT);
            List<String> cleanAmenities = amenities == null
                    ? List.of()
                    : amenities.stream()
                            .filter(item -> item != null && !item.isBlank())
                            .map(String::strip)
                            .distinct()
                            .limit(16)
                            .toList();
            return new VenueModelSpec(
                    env,
                    trimOrNull(surfaceType),
                    trimOrNull(lightingType),
                    trimOrNull(ceilingHeightM),
                    cleanAmenities,
                    trimOrNull(overviewNote));
        }
    }

    public record FloorLandmark(
            @NotBlank @Size(max = 48) String id,
            @NotBlank @Size(max = 32) String type,
            @NotBlank @Size(max = 64) String label,
            @NotNull @Min(0) @Max(50000) Integer xCm,
            @NotNull @Min(0) @Max(50000) Integer yCm,
            @NotNull @Min(25) @Max(50000) Integer widthCm,
            @NotNull @Min(25) @Max(50000) Integer lengthCm) {
        int right() {
            return xCm + widthCm;
        }

        int bottom() {
            return yCm + lengthCm;
        }

        FloorLandmark normalized() {
            return new FloorLandmark(
                    id.strip(),
                    type.strip().toUpperCase(Locale.ROOT),
                    label.strip(),
                    xCm,
                    yCm,
                    widthCm,
                    lengthCm);
        }
    }

    public record Layout(
            UUID groupId,
            int widthCm,
            int lengthCm,
            List<CourtPlacement> placements,
            int version,
            String archetype,
            VenueModelSpec venueModel,
            List<FloorLandmark> landmarks) {
        public Layout(UUID groupId, int widthCm, int lengthCm, List<CourtPlacement> placements, int version) {
            this(groupId, widthCm, lengthCm, placements, version, "PARALLEL_FACING", VenueModelSpec.empty(), List.of());
        }
    }

    public record Draft(
            @NotNull @Min(100) @Max(50000) Integer widthCm,
            @NotNull @Min(100) @Max(50000) Integer lengthCm,
            @NotNull @Min(0) Integer version,
            @NotNull List<@NotNull @Valid CourtPlacement> placements,
            @Size(max = 40) String archetype,
            @Valid VenueModelSpec venueModel,
            List<@NotNull @Valid FloorLandmark> landmarks) {
        public Draft(Integer widthCm, Integer lengthCm, Integer version, List<CourtPlacement> placements) {
            this(widthCm, lengthCm, version, placements, "PARALLEL_FACING", VenueModelSpec.empty(), List.of());
        }
    }

    public record CourtPlacement(
            @NotNull UUID unitId,
            @NotBlank @Size(max = 48) String label,
            @NotNull @Min(-50000) @Max(50000) Integer xCm,
            @NotNull @Min(-50000) @Max(50000) Integer yCm,
            @NotNull @Min(25) @Max(50000) Integer widthCm,
            @NotNull @Min(25) @Max(50000) Integer lengthCm,
            @Size(max = 64) String zoneName,
            @Size(max = 96) String surfaceSpec,
            List<@Size(max = 48) String> features,
            @Size(max = 200) String positionNote,
            @Size(max = 64) String courtType,
            @Size(max = 32) String tier,
            @Min(-360) @Max(360) Integer rotationDeg) {
        public CourtPlacement(UUID unitId, String label, Integer xCm, Integer yCm, Integer widthCm, Integer lengthCm) {
            this(unitId, label, xCm, yCm, widthCm, lengthCm, null, null, null, null, null, null, null);
        }

        public CourtPlacement(
                UUID unitId,
                String label,
                Integer xCm,
                Integer yCm,
                Integer widthCm,
                Integer lengthCm,
                String zoneName,
                String surfaceSpec,
                List<String> features,
                String positionNote) {
            this(unitId, label, xCm, yCm, widthCm, lengthCm, zoneName, surfaceSpec, features, positionNote, null, null,
                    null);
        }

        public CourtPlacement(
                UUID unitId,
                String label,
                Integer xCm,
                Integer yCm,
                Integer widthCm,
                Integer lengthCm,
                String zoneName,
                String surfaceSpec,
                List<String> features,
                String positionNote,
                String courtType,
                String tier) {
            this(unitId, label, xCm, yCm, widthCm, lengthCm, zoneName, surfaceSpec, features, positionNote, courtType,
                    tier, null);
        }

        public int effectiveRotationDeg() {
            if (rotationDeg == null)
                return 0;
            int mod = rotationDeg % 360;
            return mod < 0 ? mod + 360 : mod;
        }

        public com.yieldengine.validate.VenueFloorGeometry.Rectangle toGeometryRectangle() {
            return new com.yieldengine.validate.VenueFloorGeometry.Rectangle(
                    xCm, yCm, widthCm, lengthCm, effectiveRotationDeg());
        }

        CourtPlacement normalized() {
            List<String> cleanFeatures = features == null
                    ? null
                    : features.stream()
                            .filter(f -> f != null && !f.isBlank())
                            .map(String::strip)
                            .distinct()
                            .limit(10)
                            .toList();
            String cleanCourtType = trimOrNull(courtType);
            String cleanTier = trimOrNull(tier);
            return new CourtPlacement(
                    unitId,
                    label.strip(),
                    xCm,
                    yCm,
                    widthCm,
                    lengthCm,
                    trimOrNull(zoneName),
                    trimOrNull(surfaceSpec),
                    cleanFeatures,
                    trimOrNull(positionNote),
                    cleanCourtType != null ? cleanCourtType.toUpperCase(Locale.ROOT) : null,
                    cleanTier != null ? cleanTier.toUpperCase(Locale.ROOT) : null,
                    effectiveRotationDeg());
        }
    }

    private static String trimOrNull(String value) {
        if (value == null)
            return null;
        String stripped = value.strip();
        return stripped.isEmpty() ? null : stripped;
    }
}
