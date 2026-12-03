package com.yieldengine.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.yieldengine.i18n.Messages;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.repository.custom.VenueMasterFloorRepositoryCustom;
import com.yieldengine.validate.VenueFloorGeometry;
import com.yieldengine.validate.VenueFloorGeometry.Rectangle;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class VenueMasterFloorService {
    private static final Map<String, Set<String>> SPORT_MODELS = Map.of(
            "PICKLEBALL", Set.of("PICKLEBALL_STD", "PICKLEBALL_VIP", "PICKLEBALL_COMPACT"),
            "BADMINTON", Set.of("BADMINTON_BWF", "BADMINTON_VIP"),
            "TENNIS", Set.of("TENNIS_ITF", "TENNIS_COMPACT"),
            "FOOTBALL", Set.of("FOOTBALL_5V5", "FOOTBALL_7V7", "FOOTBALL_FUTSAL", "FOOTBALL_11V11"),
            "BASKETBALL", Set.of("BASKETBALL_5V5", "BASKETBALL_3X3"));
    private static final Set<String> CUSTOM_MODELS = Set.of("CUSTOM_STD", "CUSTOM_VIP", "CUSTOM_MINI");

    private final VenueMasterFloorRepositoryCustom masterFloorRepository;
    private final ObjectMapper json;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Editor loadEditor(UUID tenantId) {
        var units = loadUnits(tenantId);
        return new Editor(toLayout(loadStored(tenantId), units, false), units, loadGroups(tenantId));
    }

    public InternalViews loadInternal(UUID tenantId) {
        Stored stored = loadStored(tenantId);
        if (stored == null) return new InternalViews(null, null);
        var units = loadUnits(tenantId);
        return new InternalViews(toLayout(stored, units, false), toLayout(stored, units, true));
    }

    public Layout loadPublic(UUID tenantId, UUID groupId) {
        Stored stored = loadStored(tenantId);
        if (stored == null || stored.publishedPlan() == null) return null;
        var layout = toLayout(stored, loadUnits(tenantId), true);
        return layout.courts().stream().anyMatch(court -> court.unit().groupId().equals(groupId)) ? layout : null;
    }

    @Transactional
    public Layout save(UUID tenantId, Save request) {
        lockVenue(tenantId);
        Stored current = loadStored(tenantId);
        int version = current == null ? 0 : current.version();
        if (request.version() != version) {
            throw new BusinessConflictException("VENUE_FLOOR_VERSION_CONFLICT",
                    Messages.get("masterfloor.version_conflict"));
        }

        var units = loadUnits(tenantId);
        var inventory = byId(units);
        Plan draft = request.plan().normalized();
        validate(draft, inventory);
        boolean publish = request.action() == Action.PUBLISH;
        if (publish && draft.placements().stream().noneMatch(placement -> inventory.get(placement.unitId()).publicVisible())) {
            throw new IllegalArgumentException(Messages.get("masterfloor.publish_needs_visible_court"));
        }

        int nextVersion = version + 1;
        Plan publishedPlan = publish ? draft : current == null || request.action() == Action.UNPUBLISH
                ? null : current.publishedPlan();
        Integer publishedVersion = publish ? Integer.valueOf(nextVersion) : publishedPlan == null ? null : current.publishedVersion();
        masterFloorRepository.upsertMasterPlan(tenantId, nextVersion, encode(draft), encode(publishedPlan), publishedVersion);
        return toLayout(new Stored(nextVersion, draft, publishedPlan, publishedVersion), units, false);
    }

    @Transactional
    public void removeRetiredCourt(UUID tenantId, UUID unitId) {
        lockVenue(tenantId);
        Stored stored = loadStored(tenantId);
        if (stored == null) return;

        int nextVersion = stored.version() + 1;
        Plan draft = stored.draft().withoutCourt(unitId);
        Plan published = stored.publishedPlan() == null ? null : stored.publishedPlan().withoutCourt(unitId);
        Integer publishedVersion = stored.publishedVersion();
        if (publishedVersion != null && publishedVersion == stored.version()) publishedVersion = nextVersion;

        masterFloorRepository.updateMasterPlan(tenantId, nextVersion, encode(draft), encode(published), publishedVersion);
    }

    private void lockVenue(UUID tenantId) {
        if (!masterFloorRepository.lockTenant(tenantId)) {
            throw new ResourceNotFoundException(Messages.get("masterfloor.venue_not_found"));
        }
    }

    static void validate(Plan plan, Map<UUID, Unit> units) {
        var courts = new HashSet<UUID>();
        var landmarkIds = new HashSet<UUID>();
        for (var landmark : plan.landmarks()) {
            if (!landmarkIds.add(landmark.id())) throw new IllegalArgumentException(Messages.get("masterfloor.duplicate_landmark"));
            checkBounds(plan, landmark.rectangle(), landmark.label());
        }
        for (int index = 0; index < plan.placements().size(); index++) {
            var court = plan.placements().get(index);
            Unit unit = units.get(court.unitId());
            if (!courts.add(court.unitId()) || unit == null) {
                throw new IllegalArgumentException(Messages.get("masterfloor.invalid_or_duplicate_court"));
            }
            if (court.modelCode() != null && !SPORT_MODELS.getOrDefault(unit.sportCode(), CUSTOM_MODELS).contains(court.modelCode())) {
                throw new IllegalArgumentException(Messages.get("masterfloor.model_sport_mismatch", court.label()));
            }
            Rectangle rectangle = court.rectangle();
            checkBounds(plan, rectangle, court.label());
            for (int otherIndex = 0; otherIndex < index; otherIndex++) {
                var other = plan.placements().get(otherIndex);
                checkOverlap(rectangle, court.label(), other.rectangle(), other.label());
            }
            for (var landmark : plan.landmarks()) {
                checkOverlap(rectangle, court.label(), landmark.rectangle(), landmark.label());
            }
        }
    }

    private static void checkBounds(Plan plan, Rectangle rectangle, String label) {
        if (!VenueFloorGeometry.inside(rectangle, plan.widthCm(), plan.lengthCm())) {
            throw new IllegalArgumentException(Messages.get("masterfloor.out_of_bounds", label));
        }
    }

    private static void checkOverlap(Rectangle rectangle, String label, Rectangle other, String otherLabel) {
        if (VenueFloorGeometry.overlaps(rectangle, other)) {
            throw new IllegalArgumentException(Messages.get("masterfloor.overlap", label, otherLabel));
        }
    }

    private static Map<UUID, Unit> byId(List<Unit> units) {
        return units.stream().collect(Collectors.toMap(Unit::id, Function.identity()));
    }

    private static Layout toLayout(Stored stored, List<Unit> units, boolean publicOnly) {
        if (stored == null) return null;
        Plan plan = publicOnly ? stored.publishedPlan() : stored.draft();
        if (plan == null) return null;
        Map<UUID, Unit> index = byId(units);
        var courts = plan.placements().stream()
                .filter(placement -> index.containsKey(placement.unitId()))
                .map(placement -> new Court(placement, index.get(placement.unitId())))
                .filter(court -> !publicOnly || court.unit().publicVisible())
                .toList();
        int version = publicOnly ? stored.publishedVersion() : stored.version();
        return new Layout(plan.title(), plan.widthCm(), plan.lengthCm(), version, stored.publishedVersion(),
                courts, plan.landmarks());
    }

    private List<Unit> loadUnits(UUID tenantId) {
        return masterFloorRepository.findUnitsForVenue(tenantId).stream()
                .map(row -> new Unit(
                        row.id(),
                        row.groupId(),
                        row.unitNumber(),
                        row.groupName(),
                        row.sportCode(),
                        row.sportName(),
                        row.publicVisible()
                ))
                .toList();
    }

    private List<Group> loadGroups(UUID tenantId) {
        return masterFloorRepository.findGroupsForVenue(tenantId).stream()
                .map(row -> new Group(
                        row.groupId(),
                        row.groupName(),
                        row.sportCode(),
                        row.sportName(),
                        row.publicVisible()
                ))
                .toList();
    }

    private Stored loadStored(UUID tenantId) {
        return masterFloorRepository.findByTenantId(tenantId)
                .map(row -> new Stored(
                        row.version(),
                        decode(row.draftJson()),
                        decode(row.publishedPlanJson()),
                        row.publishedVersion()
                ))
                .orElse(null);
    }

    private Plan decode(String payload) {
        if (payload == null) return null;
        try {
            return json.readValue(payload, Plan.class);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException(Messages.get("masterfloor.decode_failed"), ex);
        }
    }

    private String encode(Plan plan) {
        if (plan == null) return null;
        try {
            return json.writeValueAsString(plan);
        } catch (JsonProcessingException ex) {
            throw new IllegalStateException(Messages.get("masterfloor.encode_failed"), ex);
        }
    }

    public enum Action { DRAFT, PUBLISH, UNPUBLISH }
    public enum LandmarkType { ENTRANCE, RECEPTION, CORRIDOR, OBSTACLE }

    private record Stored(int version, Plan draft, Plan publishedPlan, Integer publishedVersion) {}
    public record Unit(UUID id, UUID groupId, String unitNumber, String groupName, String sportCode,
                       String sportName, boolean publicVisible) {}
    public record Court(Placement placement, Unit unit) {}
    public record Group(UUID groupId, String groupName, String sportCode, String sportName, boolean publicVisible) {}
    public record Editor(Layout layout, List<Unit> units, List<Group> groups) {}
    public record InternalViews(Layout draft, Layout published) {}
    public record Layout(String title, int widthCm, int lengthCm, int version, Integer publishedVersion,
                         List<Court> courts, List<Landmark> landmarks) {}

    public record Save(@NotNull @Min(0) Integer version, @NotNull Action action, @Valid @NotNull Plan plan) {}

    public record Plan(@NotBlank @Size(max = 80) String title,
                       @NotNull @Min(500) @Max(50000) Integer widthCm,
                       @NotNull @Min(500) @Max(50000) Integer lengthCm,
                       @NotNull @Size(max = 160) List<@NotNull @Valid Placement> placements,
                       @NotNull @Size(max = 60) List<@NotNull @Valid Landmark> landmarks) {
        Plan withoutCourt(UUID unitId) {
            return new Plan(title, widthCm, lengthCm, placements.stream().filter(court -> !court.unitId().equals(unitId)).toList(), landmarks);
        }

        Plan normalized() {
            return new Plan(title.strip(), widthCm, lengthCm, placements.stream().map(Placement::normalized).toList(),
                    landmarks.stream().map(Landmark::normalized).toList());
        }
    }

    public record Placement(@NotNull UUID unitId, @NotBlank @Size(max = 48) String label,
                            @NotNull @Min(-50000) @Max(50000) Integer xCm,
                            @NotNull @Min(-50000) @Max(50000) Integer yCm,
                            @NotNull @Min(100) @Max(50000) Integer widthCm,
                            @NotNull @Min(100) @Max(50000) Integer lengthCm,
                            @NotNull @Min(-360) @Max(360) Integer rotationDeg,
                            @Size(max = 40) String modelCode) {
        Rectangle rectangle() {
            return new Rectangle(xCm, yCm, widthCm, lengthCm, rotationDeg);
        }

        Placement normalized() {
            return new Placement(unitId, label.strip(), xCm, yCm, widthCm, lengthCm, rotationDeg, modelCode);
        }
    }

    public record Landmark(@NotNull UUID id, @NotNull LandmarkType type, @NotBlank @Size(max = 48) String label,
                           @NotNull @Min(0) @Max(50000) Integer xCm,
                           @NotNull @Min(0) @Max(50000) Integer yCm,
                           @NotNull @Min(25) @Max(50000) Integer widthCm,
                           @NotNull @Min(25) @Max(50000) Integer lengthCm) {
        Rectangle rectangle() {
            return new Rectangle(xCm, yCm, widthCm, lengthCm, 0);
        }

        Landmark normalized() {
            return new Landmark(id, type, label.strip(), xCm, yCm, widthCm, lengthCm);
        }
    }
}
