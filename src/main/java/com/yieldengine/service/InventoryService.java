package com.yieldengine.service;

import com.yieldengine.record.marketplace.*;
import com.yieldengine.dto.request.CreateTimeSlotRequest;
import com.yieldengine.dto.request.ResourceGroupRequest;
import com.yieldengine.entity.*;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.SlotUnavailableException;
import com.yieldengine.i18n.DynamicTranslationService;
import com.yieldengine.mapper.InventoryMapper;
import com.yieldengine.repository.*;
import com.yieldengine.utils.CommonTextAndPageUtils;
import com.yieldengine.security.AuthContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import java.sql.Timestamp;
import com.yieldengine.validate.AuthAndRbacValidator;
import com.yieldengine.validate.InventoryAndPolicyValidator;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.*;

@Slf4j
@Service
@RequiredArgsConstructor
public class InventoryService {

    private final TenantRepository tenantRepository;
    private final SportTypeRepository sportTypeRepository;
    private final CancellationPolicyRepository cancellationPolicyRepository;
    private final ResourceGroupRepository resourceGroupRepository;
    private final UnitRepository unitRepository;
    private final TimeSlotRepository timeSlotRepository;
    private final SlotInventoryRepository slotInventoryRepository;
    private final YieldRuleSetRepository yieldRuleSetRepository;
    private final NamedParameterJdbcTemplate catalogueJdbc;
    private final PricingEngineService pricingEngineService;
    private final AuditLogService auditLogService;
    private final InventoryMapper inventoryMapper;
    private final InventoryAndPolicyValidator inventoryValidator;
    private final AuthAndRbacValidator authValidator;
    private final CourtMediaStorageService courtMediaStorageService;
    private final VenueMasterFloorService venueMasterFloors;

    @Autowired(required = false)
    private DynamicTranslationService translationService;

    @Transactional
    public SportType createSportType(CreateSportTypeRequest request) {
        String normalizedCode = CommonTextAndPageUtils.normalizeUpperCode(request.code());
        inventoryValidator.validateUniqueSportCode(normalizedCode);

        String cleanName = request.name().trim();
        Map<String, Map<String, String>> translations = translationService != null
                ? translationService.buildFieldTranslations(null, Map.of("name", cleanName), null)
                : Map.of("vi", Map.of("name", cleanName));

        SportType sport = SportType.builder()
                .code(normalizedCode)
                .name(cleanName)
                .status("ACTIVE")
                .translations(translations)
                .build();
        return sportTypeRepository.save(sport);
    }

    @Transactional(readOnly = true)
    public List<SportType> listActiveSportTypes() {
        List<SportType> rows = sportTypeRepository.findByStatusOrderByNameAsc("ACTIVE");
        if (translationService == null) {
            return rows;
        }
        return rows.stream()
                .map(s -> SportType.builder()
                        .id(s.getId())
                        .code(s.getCode())
                        .name(translationService.resolveText(s.getTranslations(), "name", s.getName()))
                        .status(s.getStatus())
                        .translations(s.getTranslations())
                        .createdAt(s.getCreatedAt())
                        .build())
                .toList();
    }

    @Transactional
    public Tenant updateVenueSettings(UUID tenantId, UpdateVenueSettingsRequest request) {
        Tenant tenant = tenantRepository.findById(tenantId)
                .orElseThrow(() -> new ResourceNotFoundException("Venue not found: " + tenantId));

        if (request.name() != null && !request.name().isBlank()) {
            tenant.setName(request.name().trim());
        }
        if (request.address() != null) {
            tenant.setAddress(request.address().trim());
        }
        if (request.phone() != null) {
            tenant.setPhone(request.phone().trim());
        }
        if (request.latitude() != null && request.longitude() != null) {
            tenant.setLatitude(request.latitude());
            tenant.setLongitude(request.longitude());
        }
        if (request.checkinMode() != null) {
            tenant.setCheckinMode(request.checkinMode());
        }
        if (request.isStaffChatEnabled() != null) {
            tenant.setIsStaffChatEnabled(request.isStaffChatEnabled());
        }
        if (translationService != null) {
            Map<String, String> viFields = new LinkedHashMap<>();
            if (tenant.getName() != null) viFields.put("name", tenant.getName());
            if (tenant.getAddress() != null) viFields.put("address", tenant.getAddress());
            tenant.setTranslations(translationService.buildFieldTranslations(tenant.getTranslations(), viFields, null));
        }

        tenant = tenantRepository.save(tenant);
        auditLogService.record(
                null,
                null,
                tenantId,
                "VENUE_SETTINGS_UPDATED",
                "TENANT",
                tenantId.toString(),
                Map.of("checkinMode", tenant.getCheckinMode(), "staffChatEnabled", tenant.getIsStaffChatEnabled())
        );
        return tenant;
    }

    @Transactional
    public CancellationPolicy createCancellationPolicy(UUID tenantId, CreateCancellationPolicyRequest request) {
        authValidator.validateVenueExists(tenantId);
        inventoryValidator.validatePolicyTiers(request.tiers());

        CancellationPolicy persistedPolicy = cancellationPolicyRepository.saveAndFlush(CancellationPolicy.builder()
                .tenantId(tenantId)
                .name(request.name().trim())
                .status("ACTIVE")
                .build());

        UUID policyId = persistedPolicy.getId();
        List<CancellationPolicyTier> tierEntities = request.tiers().stream()
                .map(tierDto -> CancellationPolicyTier.builder()
                        .id(new CancellationPolicyTierId(policyId, tierDto.minHoursBefore()))
                        .policy(persistedPolicy)
                        .refundPercent(tierDto.refundPercent())
                        .build())
                .toList();

        persistedPolicy.getTiers().addAll(tierEntities);
        CancellationPolicy savedPolicy = cancellationPolicyRepository.save(persistedPolicy);

        auditLogService.record(
                null,
                null,
                tenantId,
                "CANCELLATION_POLICY_CREATED",
                "CANCELLATION_POLICY",
                savedPolicy.getId().toString(),
                Map.of("name", savedPolicy.getName(), "tiersCount", tierEntities.size())
        );
        return savedPolicy;
    }

    @Transactional(readOnly = true)
    public List<CancellationPolicy> listCancellationPolicies(UUID tenantId) {
        return cancellationPolicyRepository.findByTenantIdOrderByCreatedAtDesc(tenantId);
    }

    @Transactional
    public ResourceGroup createResourceGroup(ResourceGroupRequest request) {
        Tenant tenant = resolveOrDefaultTenant(request.getTenantId());

        String sportCode = CommonTextAndPageUtils.normalizeOptionalUpperCode(request.getSportCode());
        final String effectiveSportCode = sportCode != null ? sportCode : "PICKLEBALL";
        SportType sportType = sportTypeRepository.findByCode(effectiveSportCode)
                .filter(sport -> "ACTIVE".equals(sport.getStatus()))
                .orElseThrow(() -> new ResourceNotFoundException("Môn thể thao không tồn tại hoặc đã ngừng hoạt động."));

        CancellationPolicy policy = null;
        if (request.getCancellationPolicyId() != null) {
            policy = cancellationPolicyRepository.findByIdAndTenantId(request.getCancellationPolicyId(), tenant.getId())
                    .orElseThrow(() -> new ResourceNotFoundException("CancellationPolicy not found for venue"));
        }

        inventoryValidator.validateResourceGroupRequest(request, policy);

        ResourceGroup group = inventoryMapper.toResourceGroup(request, tenant, sportType, policy);
        if (translationService != null && group.getName() != null) {
            group.setTranslations(translationService.buildFieldTranslations(null, Map.of("name", group.getName()), null));
        }
        group = resourceGroupRepository.save(group);

        yieldRuleSetRepository.save(YieldRuleSet.builder()
                .resourceGroup(group)
                .tenantId(tenant.getId())
                .versionNo(1)
                .status("ACTIVE")
                .effective("(,)")
                .build());

        List<Unit> units = new ArrayList<>();
        for (int i = 1; i <= request.getTotalUnits(); i++) {
            units.add(Unit.builder()
                    .tenantId(tenant.getId())
                    .resourceGroup(group)
                    .unitNumber(String.format("SAN_%02d", i))
                    .status("ACTIVE")
                    .build());
        }
        unitRepository.saveAll(units);

        log.info("Created ResourceGroup {} ({}) with {} units for venue {}",
                group.getCode(), sportType.getCode(), request.getTotalUnits(), tenant.getCode());
        return group;
    }

    @Transactional
    public ResourceGroup updatePublishStatus(UUID groupId, boolean publish) {
        lockUnitGroup(groupId);
        ResourceGroup group = getResourceGroup(groupId);
        if (publish) {
            inventoryValidator.validateGroupPublishable(groupId, Instant.now());
            group.setPublishStatus("PUBLISHED");
        } else {
            group.setPublishStatus("UNPUBLISHED");
        }

        group = resourceGroupRepository.save(group);
        auditLogService.record(
                null,
                null,
                group.getTenant().getId(),
                "GROUP_PUBLISH_CHANGED",
                "RESOURCE_GROUP",
                groupId.toString(),
                Map.of("publishStatus", group.getPublishStatus())
        );
        return group;
    }

    @Transactional(readOnly = true)
    public List<PublishedListingResponse> browsePublishedListings(String sportCode, UUID tenantId, Instant from, Instant to) {
        String normalizedSport = CommonTextAndPageUtils.normalizeOptionalUpperCode(sportCode);
        Instant startRange = from != null ? from : Instant.now();
        Instant endRange = to != null ? to : startRange.plus(Duration.ofDays(2));

        inventoryValidator.validateScheduleDateWindow(startRange, endRange);
        return assembleListings(resourceGroupRepository.findPublishedListings(normalizedSport, tenantId), startRange, endRange);
    }

    @Transactional(readOnly = true)
    public List<PublishedListingResponse> listManagedGroups(UUID tenantId) {
        Instant now = Instant.now();
        var groups = resourceGroupRepository.findByTenantIdOrderByCreatedAtDesc(tenantId).stream()
                .filter(group -> group.getDeletedAt() == null).toList();
        return assembleListings(groups, now, now.plus(Duration.ofDays(7)));
    }

    @Transactional
    public ResourceGroup updateGroup(UUID groupId, UpdateCourtGroupRequest request) {
        ResourceGroup group = getResourceGroup(groupId);
        long min = request.minPrice() != null ? request.minPrice() : group.getMinPrice();
        long base = request.basePrice() != null ? request.basePrice() : group.getBasePrice();
        long max = request.maxPrice() != null ? request.maxPrice() : group.getMaxPrice();
        inventoryValidator.validateGroupUpdate(group, request, min, base, max);
        boolean changedPrice = min != group.getMinPrice() || base != group.getBasePrice() || max != group.getMaxPrice();
        group.setMinPrice(min);
        group.setBasePrice(base);
        group.setMaxPrice(max);
        if (request.depositPercent() != null) group.setDepositPercent(request.depositPercent());
        if (request.checkinMode() != null) group.setCheckinMode(request.checkinMode());
        if (request.addOnServices() != null) {
            group.setAddOnServices(new ArrayList<>(request.addOnServices()));
        }
        if (changedPrice) {
            catalogueJdbc.update("DELETE FROM slot_price_current WHERE group_id = :id AND slot_start >= now()", Map.of("id", groupId));
        }
        return resourceGroupRepository.save(group);
    }

    private List<PublishedListingResponse> assembleListings(List<ResourceGroup> groups, Instant from, Instant to) {
        if (groups.isEmpty()) return List.of();
        var groupIds = groups.stream().map(ResourceGroup::getId).toList();
        var media = courtMediaStorageService.listMediaGroupedByGroupIds(groupIds);
        Map<UUID, Integer> unitCounts = new HashMap<>();
        catalogueJdbc.query("""
                SELECT group_id, COUNT(*) AS unit_count
                FROM units
                WHERE group_id IN (:groups) AND status <> 'RETIRED'
                GROUP BY group_id
                """, Map.of("groups", groupIds), row -> {
            unitCounts.put(row.getObject("group_id", UUID.class), row.getInt("unit_count"));
        });
        Map<UUID, List<SlotListingQuoteDto>> slots = new HashMap<>();
        catalogueJdbc.query("""
                SELECT ts.group_id, ts.slot_start, ts.slot_end, ts.total_capacity,
                       GREATEST(0, COALESCE(si.total_capacity - si.held_count - si.confirmed_count, 0)) AS available,
                       COALESCE(sp.current_price, rg.base_price) AS price
                FROM time_slots ts
                JOIN resource_groups rg ON rg.id = ts.group_id
                LEFT JOIN slot_inventory si ON si.group_id = ts.group_id AND si.slot_start = ts.slot_start
                LEFT JOIN slot_price_current sp ON sp.group_id = ts.group_id AND sp.slot_start = ts.slot_start
                WHERE ts.group_id IN (:groups) AND ts.slot_start >= :from AND ts.slot_start < :to AND ts.status = 'OPEN'
                ORDER BY ts.slot_start
                """, Map.of("groups", groupIds, "from", Timestamp.from(from), "to", Timestamp.from(to)), row -> {
            UUID groupId = row.getObject("group_id", UUID.class);
            slots.computeIfAbsent(groupId, id -> new ArrayList<>()).add(new SlotListingQuoteDto(
                    row.getTimestamp("slot_start").toInstant(), row.getTimestamp("slot_end").toInstant(),
                    row.getInt("total_capacity"), row.getInt("available"), row.getLong("price")));
        });
        return groups.stream().map(group -> {
            var gallery = media.getOrDefault(group.getId(), List.of());
            var cover = gallery.stream().findFirst().map(CourtMediaDto::url).orElse(null);
            String resolvedGroupName = translationService != null
                    ? translationService.resolveText(group.getTranslations(), "name", group.getName())
                    : group.getName();
            String resolvedVenueName = translationService != null
                    ? translationService.resolveText(group.getTenant().getTranslations(), "name", group.getTenant().getName())
                    : group.getTenant().getName();
            String resolvedVenueAddress = translationService != null
                    ? translationService.resolveText(group.getTenant().getTranslations(), "address", group.getTenant().getAddress())
                    : group.getTenant().getAddress();
            String resolvedSportName = translationService != null
                    ? translationService.resolveText(group.getSportType().getTranslations(), "name", group.getSportType().getName())
                    : group.getSportType().getName();
            List<CourtAddOn> resolvedAddOns = translationService != null
                    ? translationService.localizeAddOns(group.getAddOnServices())
                    : group.getAddOnServices();

            return new PublishedListingResponse(group.getId(), group.getCode(), resolvedGroupName,
                    group.getTenant().getId(), resolvedVenueName, resolvedVenueAddress,
                    group.getSportType().getCode(), resolvedSportName, group.getBasePrice(),
                    group.getMinPrice(), group.getMaxPrice(), group.getDepositPercent(), group.getSlotMinutes(),
                    group.resolveEffectiveCheckinMode(), cover, gallery, slots.getOrDefault(group.getId(), List.of()),
                    "PUBLISHED".equals(group.getPublishStatus()), resolvedAddOns,
                    Boolean.TRUE.equals(group.getTenant().getIsStaffChatEnabled()),
                    unitCounts.getOrDefault(group.getId(), 0));
        }).toList();
    }

    @Transactional(readOnly = true)
    public List<PhysicalUnitDto> listGroupUnits(UUID groupId) {
        getResourceGroup(groupId);
        return unitRepository.findByResourceGroupId(groupId).stream()
                .filter(unit -> !"RETIRED".equalsIgnoreCase(unit.getStatus()))
                .sorted(Comparator.comparing(Unit::getUnitNumber, InventoryService::compareUnitNumbers))
                .map(InventoryService::toPhysicalUnitDto)
                .toList();
    }

    @Transactional
    public List<PhysicalUnitDto> addGroupUnits(UUID groupId, AddCourtUnitsRequest request, boolean createdOnly) {
        lockUnitGroup(groupId);
        ResourceGroup group = getResourceGroup(groupId);
        List<Unit> existing = unitRepository.findByResourceGroupId(groupId);
        Map<String, Unit> existingByCode = new HashMap<>();
        long currentNonRetired = 0;
        for (Unit u : existing) {
            existingByCode.put(u.getUnitNumber().toUpperCase(Locale.ROOT), u);
            if (!"RETIRED".equalsIgnoreCase(u.getStatus())) {
                currentNonRetired++;
            }
        }

        List<String> requestedCodes = inventoryValidator.validateAndResolveNewUnitCodes(
                request, currentNonRetired, existingByCode.keySet()
        );

        List<Unit> toSave = new ArrayList<>();
        for (String code : requestedCodes) {
            Unit match = existingByCode.get(code.toUpperCase(Locale.ROOT));
            inventoryValidator.validateUnitCodeAvailableForAdd(match, code);
            if (match != null) {
                match.setStatus("ACTIVE");
                toSave.add(match);
            } else {
                toSave.add(Unit.builder()
                        .tenantId(group.getTenant().getId())
                        .resourceGroup(group)
                        .unitNumber(code)
                        .status("ACTIVE")
                        .build());
            }
        }
        List<Unit> saved = unitRepository.saveAll(toSave);
        syncFutureSlotCapacity(groupId);

        auditLogService.record(
                null,
                null,
                group.getTenant().getId(),
                "GROUP_UNITS_ADDED",
                "RESOURCE_GROUP",
                groupId.toString(),
                Map.of("addedCodes", requestedCodes)
        );
        return createdOnly ? saved.stream().map(InventoryService::toPhysicalUnitDto).toList() : listGroupUnits(groupId);
    }

    @Transactional
    public PhysicalUnitDto updateGroupUnit(UUID unitId, UpdateCourtUnitRequest request) {
        UUID groupId = catalogueJdbc.query("""
                SELECT group_id FROM units WHERE id = :unitId
                """, Map.of("unitId", unitId), (rs, row) -> rs.getObject("group_id", UUID.class))
                .stream().findFirst().orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy sân vật lý: " + unitId));
        lockUnitGroup(groupId);
        Unit unit = unitRepository.lockForManagement(unitId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy sân vật lý: " + unitId));
        ResourceGroup group = unit.getResourceGroup();
        boolean retiring = !"RETIRED".equals(unit.getStatus()) && "RETIRED".equals(request.status());
        List<Unit> allUnits = unitRepository.findByResourceGroupId(groupId);

        if (request.unitNumber() != null) {
            String nextCode = inventoryValidator.normalizeAndValidateUnitCode(request.unitNumber());
            if (!nextCode.equalsIgnoreCase(unit.getUnitNumber())) {
                inventoryValidator.validateUnitCodeRenameUnique(unitId, nextCode, allUnits);
                unit.setUnitNumber(nextCode);
            }
        }

        if (request.status() != null && !request.status().equalsIgnoreCase(unit.getStatus())) {
            String nextStatus = request.status().toUpperCase(Locale.ROOT);
            if ("MAINTENANCE".equals(nextStatus) || "RETIRED".equals(nextStatus)) {
                boolean occupied = Boolean.TRUE.equals(catalogueJdbc.queryForObject("""
                        SELECT EXISTS (
                            SELECT 1 FROM unit_time_locks
                            WHERE unit_id = :unitId AND tenant_id = :tenantId
                              AND kind IN ('HOLD', 'BOOKING')
                              AND period && tstzrange(NOW(), NULL, '[)')
                              AND (kind <> 'HOLD' OR expires_at IS NULL OR expires_at > NOW())
                        )
                        """, Map.of("unitId", unitId, "tenantId", unit.getTenantId()), Boolean.class));
                inventoryValidator.validateUnitDeactivationSafe(unit, allUnits, occupied,
                        "PUBLISHED".equals(group.getPublishStatus()));
            }
            unit.setStatus(nextStatus);
        }

        Unit saved = unitRepository.save(unit);
        syncFutureSlotCapacity(groupId);
        if (retiring) {
            pruneRetiredUnitFromFloorPlan(groupId, unitId);
            venueMasterFloors.removeRetiredCourt(group.getTenant().getId(), unitId);
        }
        auditLogService.record(
                null,
                null,
                group.getTenant().getId(),
                "UNIT_UPDATED",
                "UNIT",
                unitId.toString(),
                Map.of("unitNumber", saved.getUnitNumber(), "status", saved.getStatus())
        );
        return toPhysicalUnitDto(saved);
    }

    @Transactional(readOnly = true)
    public UUID getUnitTenantId(UUID unitId) {
        return unitRepository.findById(unitId)
                .map(Unit::getTenantId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy sân vật lý: " + unitId));
    }

    private void lockUnitGroup(UUID groupId) {
        if (catalogueJdbc.query("SELECT id FROM resource_groups WHERE id = :id FOR NO KEY UPDATE",
                Map.of("id", groupId), (rs, row) -> rs.getObject(1, UUID.class)).isEmpty()) {
            throw new ResourceNotFoundException("Không tìm thấy cụm sân.");
        }
    }

    private void syncFutureSlotCapacity(UUID groupId) {
        int activeCount = (int) unitRepository.findByResourceGroupId(groupId).stream()
                .filter(u -> "ACTIVE".equalsIgnoreCase(u.getStatus()))
                .count();
        if (activeCount <= 0) {
            return;
        }
        catalogueJdbc.update("""
                UPDATE slot_inventory
                SET total_capacity = GREATEST(:cap, held_count + confirmed_count),
                    updated_at = NOW()
                WHERE group_id = :groupId AND slot_start >= NOW()
                """, Map.of("groupId", groupId, "cap", activeCount));
        catalogueJdbc.update("""
                UPDATE time_slots ts
                SET total_capacity = COALESCE(
                        (SELECT si.total_capacity FROM slot_inventory si
                         WHERE si.group_id = ts.group_id AND si.slot_start = ts.slot_start),
                        :cap
                    )
                WHERE ts.group_id = :groupId AND ts.slot_start >= NOW() AND ts.status = 'OPEN'
                """, Map.of("groupId", groupId, "cap", activeCount));
    }

    private void pruneRetiredUnitFromFloorPlan(UUID groupId, UUID unitId) {
        catalogueJdbc.update("""
                UPDATE court_floor_plans
                SET placements = COALESCE(
                        (SELECT jsonb_agg(elem) FROM jsonb_array_elements(placements) elem
                         WHERE elem->>'unitId' <> :unitIdText),
                        '[]'::jsonb
                    ),
                    version = version + 1,
                    updated_at = CURRENT_TIMESTAMP
                WHERE group_id = :groupId
                  AND placements @> CAST(:needle AS jsonb)
                """, Map.of(
                "groupId", groupId,
                "unitIdText", unitId.toString(),
                "needle", "[{\"unitId\":\"" + unitId + "\"}]"
        ));
    }

    private static PhysicalUnitDto toPhysicalUnitDto(Unit unit) {
        return new PhysicalUnitDto(
                unit.getId(),
                unit.getResourceGroup().getId(),
                unit.getUnitNumber(),
                unit.getStatus(),
                unit.getCreatedAt()
        );
    }

    private static int compareUnitNumbers(String a, String b) {
        String numA = a.replaceAll("[^0-9]", "");
        String numB = b.replaceAll("[^0-9]", "");
        String prefixA = a.replaceAll("[0-9]", "");
        String prefixB = b.replaceAll("[0-9]", "");
        int prefixCmp = prefixA.compareToIgnoreCase(prefixB);
        if (prefixCmp != 0) return prefixCmp;
        if (!numA.isEmpty() && !numB.isEmpty()) {
            try {
                int cmp = Long.compare(Long.parseLong(numA), Long.parseLong(numB));
                if (cmp != 0) return cmp;
            } catch (NumberFormatException ignored) {
            }
        }
        return a.compareToIgnoreCase(b);
    }

    @Transactional(readOnly = true)
    public ResourceGroup getResourceGroup(UUID id) {
        return resourceGroupRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("ResourceGroup not found: " + id));
    }

    @Transactional(readOnly = true)
    public ResourceGroup getVisibleResourceGroup(UUID id) {
        ResourceGroup group = getResourceGroup(id);
        if (isPublishedForBooking(group) || AuthContext.current().filter(actor -> actor.hasPlatformRole("ADMIN")
                || actor.hasTenantRole(group.getTenant().getId(), "MANAGER", "STAFF")).isPresent()) {
            return group;
        }
        throw new ResourceNotFoundException("Không tìm thấy cụm sân.");
    }

    static boolean isPublishedForBooking(ResourceGroup group) {
        return "PUBLISHED".equals(group.getPublishStatus()) && "ACTIVE".equals(group.getStatus())
                && group.getDeletedAt() == null && "ACTIVE".equals(group.getTenant().getStatus());
    }

    static boolean isOpenForBooking(ResourceGroup group, TimeSlot slot, Instant now) {
        return isPublishedForBooking(group) && "OPEN".equals(slot.getStatus()) && slot.getSlotStart().isAfter(now);
    }

    static void requireOpenForBooking(ResourceGroup group, TimeSlot slot, Instant now) {
        if (!isOpenForBooking(group, slot, now)) {
            throw new SlotUnavailableException("Khung giờ này đã đóng. Vui lòng chọn ca khác.");
        }
    }

    @Transactional
    public TimeSlot createTimeSlot(CreateTimeSlotRequest request) {
        inventoryValidator.validateTimeSlotRequest(request);
        ResourceGroup group = getResourceGroup(request.getGroupId());

        int capacity = (request.getTotalCapacity() != null && request.getTotalCapacity() > 0)
                ? request.getTotalCapacity()
                : (int) unitRepository.findByResourceGroupId(group.getId()).stream()
                        .filter(u -> "ACTIVE".equals(u.getStatus()))
                        .count();
        if (capacity <= 0) {
            capacity = 1;
        }

        TimeSlot timeSlot = inventoryMapper.toTimeSlot(request, group, capacity);
        timeSlot = timeSlotRepository.save(timeSlot);

        SlotInventory inventory = inventoryMapper.toSlotInventory(request, group, capacity);
        slotInventoryRepository.save(inventory);

        pricingEngineService.recalculateAndSnapshot(timeSlot);
        return timeSlot;
    }

    @Transactional(readOnly = true)
    public List<TimeSlot> getSlots(UUID groupId, Instant start, Instant end) {
        inventoryValidator.validateScheduleDateWindow(start, end);
        return timeSlotRepository.findSlotsInRange(groupId, start, end);
    }

    private Tenant resolveOrDefaultTenant(UUID tenantId) {
        if (tenantId != null) {
            return tenantRepository.findById(tenantId)
                    .orElseThrow(() -> new ResourceNotFoundException("Tenant not found: " + tenantId));
        }
        return tenantRepository.findAll().stream().findFirst()
                .orElseGet(() -> tenantRepository.save(Tenant.builder()
                        .code("DEFAULT_TENANT")
                        .name("Default System Tenant")
                        .status("ACTIVE")
                        .build()));
    }

}
