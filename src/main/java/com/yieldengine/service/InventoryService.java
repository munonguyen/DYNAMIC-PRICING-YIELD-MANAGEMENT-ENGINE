package com.yieldengine.service;

import com.yieldengine.exception.ErrorCode;
import com.yieldengine.builder.MarketplaceAndInventoryBuilder;
import com.yieldengine.record.marketplace.*;
import com.yieldengine.dto.request.CreateTimeSlotRequest;
import com.yieldengine.dto.request.ResourceGroupRequest;
import com.yieldengine.entity.*;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.SlotUnavailableException;
import com.yieldengine.i18n.DynamicTranslationService;
import com.yieldengine.i18n.Messages;
import com.yieldengine.mapper.InventoryMapper;
import com.yieldengine.repository.*;
import com.yieldengine.repository.custom.InventoryRepositoryCustom;
import com.yieldengine.repository.custom.InventoryRepositoryCustom.*;
import com.yieldengine.utils.CommonTextAndPageUtils;
import com.yieldengine.security.AuthContext;
import org.springframework.beans.factory.annotation.Autowired;
import com.yieldengine.validate.AuthAndRbacValidator;
import com.yieldengine.validate.InventoryAndPolicyValidator;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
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
    private final InventoryRepositoryCustom inventoryRepository;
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
        if (request.acceptedPaymentProviders() != null) {
            Set<String> supported = Set.of("PAYOS");
            List<String> normalizedProviders = request.acceptedPaymentProviders().stream()
                    .filter(Objects::nonNull)
                    .map(code -> code.trim().toUpperCase(Locale.ROOT))
                    .filter(supported::contains)
                    .distinct()
                    .toList();
            if (normalizedProviders.isEmpty()) {
                throw new IllegalArgumentException(
                        "Cần chọn ít nhất 1 cổng thanh toán online hợp lệ (PAYOS).");
            }
            tenant.setAcceptedPaymentProviders(new ArrayList<>(normalizedProviders));
        }
        if (translationService != null) {
            Map<String, String> viFields = new LinkedHashMap<>();
            if (tenant.getName() != null)
                viFields.put("name", tenant.getName());
            if (tenant.getAddress() != null)
                viFields.put("address", tenant.getAddress());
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
                Map.of("checkinMode", tenant.getCheckinMode(), "staffChatEnabled", tenant.getIsStaffChatEnabled()));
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
                Map.of("name", savedPolicy.getName(), "tiersCount", tierEntities.size()));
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
                .orElseThrow(
                        () -> new ResourceNotFoundException("Môn thể thao không tồn tại hoặc đã ngừng hoạt động."));

        CancellationPolicy policy = null;
        if (request.getCancellationPolicyId() != null) {
            policy = cancellationPolicyRepository.findByIdAndTenantId(request.getCancellationPolicyId(), tenant.getId())
                    .orElseThrow(() -> new ResourceNotFoundException("CancellationPolicy not found for venue"));
        }

        inventoryValidator.validateResourceGroupRequest(request, policy);

        ResourceGroup group = inventoryMapper.toResourceGroup(request, tenant, sportType, policy);
        if (translationService != null && group.getName() != null) {
            group.setTranslations(
                    translationService.buildFieldTranslations(null, Map.of("name", group.getName()), null));
        }
        group = resourceGroupRepository.saveAndFlush(group);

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

        inventoryRepository.initCourtRatingSummary(group.getId(), tenant.getId());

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

        group = resourceGroupRepository.saveAndFlush(group);
        auditLogService.record(
                null,
                null,
                group.getTenant().getId(),
                "GROUP_PUBLISH_CHANGED",
                "RESOURCE_GROUP",
                groupId.toString(),
                Map.of("publishStatus", group.getPublishStatus()));
        if (publish) {
            LocalDate today = LocalDate.now(com.yieldengine.utils.TimeAndRangeUtils.resolveZoneId(group.getTimezone()));
            ensureOperationalSlotsForDate(group, today);
        }
        return group;
    }

    @Transactional(readOnly = true)
    public List<PublishedListingResponse> browsePublishedListings(String sportCode, UUID tenantId, Instant from,
            Instant to) {
        String normalizedSport = CommonTextAndPageUtils.normalizeOptionalUpperCode(sportCode);
        Instant startRange = from != null ? from : Instant.now();
        Instant endRange = to != null ? to : startRange.plus(Duration.ofDays(2));

        inventoryValidator.validateScheduleDateWindow(startRange, endRange);
        return assembleListings(resourceGroupRepository.findPublishedListings(normalizedSport, tenantId), startRange,
                endRange);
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
        String rentalMode = request.rentalMode() != null
                ? request.rentalMode()
                : (group.getRentalMode() != null ? group.getRentalMode().name() : "FIXED_SLOT");
        Long meteredHourlyRateVnd = request.meteredHourlyRateVnd() != null
                ? request.meteredHourlyRateVnd() : group.getMeteredHourlyRateVnd();
        Integer meteredBillingIncrementMinutes = request.meteredBillingIncrementMinutes() != null
                ? request.meteredBillingIncrementMinutes() : group.getMeteredBillingIncrementMinutes();
        Integer meteredMinimumBillableMinutes = request.meteredMinimumBillableMinutes() != null
                ? request.meteredMinimumBillableMinutes() : group.getMeteredMinimumBillableMinutes();
        Integer maximumDurationHours = request.maxDurationHours() != null
                ? request.maxDurationHours() : group.resolvedMaxDurationHours();
        inventoryValidator.validateMeteredRentalConfig(rentalMode, meteredHourlyRateVnd,
                meteredBillingIncrementMinutes, meteredMinimumBillableMinutes, maximumDurationHours,
                group.getSlotMinutes());
        if (request.operatingHours() != null) {
            inventoryValidator.validateOperatingHours(request.operatingHours(), group.getSlotMinutes());
        }
        boolean changedPrice = min != group.getMinPrice() || base != group.getBasePrice() || max != group.getMaxPrice();
        group.setMinPrice(min);
        group.setBasePrice(base);
        group.setMaxPrice(max);
        if (request.rentalMode() != null) {
            group.setRentalMode(com.yieldengine.enums.RentalMode.valueOf(request.rentalMode()));
        }
        if (request.meteredHourlyRateVnd() != null) {
            group.setMeteredHourlyRateVnd(request.meteredHourlyRateVnd());
        }
        if (request.meteredBillingIncrementMinutes() != null) {
            group.setMeteredBillingIncrementMinutes(request.meteredBillingIncrementMinutes());
        }
        if (request.meteredMinimumBillableMinutes() != null) {
            group.setMeteredMinimumBillableMinutes(request.meteredMinimumBillableMinutes());
        }
        if (request.depositPercent() != null)
            group.setDepositPercent(request.depositPercent());
        if (request.checkinMode() != null)
            group.setCheckinMode(request.checkinMode());
        if (request.balancePaymentMode() != null) {
            group.setBalancePaymentMode(request.balancePaymentMode());
        }
        if (request.addOnServices() != null) {
            group.setAddOnServices(new ArrayList<>(request.addOnServices()));
        }
        if (request.allowNextMonthBooking() != null) {
            group.setAllowNextMonthBooking(request.allowNextMonthBooking());
        }
        if (request.maxAdvanceDays() != null) {
            boolean allowNextMonth = Boolean.TRUE.equals(group.getAllowNextMonthBooking());
            int capped = allowNextMonth
                    ? Math.min(62, Math.max(30, request.maxAdvanceDays()))
                    : Math.min(30, Math.max(1, request.maxAdvanceDays()));
            group.setMaxAdvanceDays(capped);
        } else if (Boolean.TRUE.equals(request.allowNextMonthBooking())
                && (group.getMaxAdvanceDays() == null || group.getMaxAdvanceDays() < 30)) {
            group.setMaxAdvanceDays(45);
        } else if (Boolean.FALSE.equals(request.allowNextMonthBooking()) && group.getMaxAdvanceDays() != null
                && group.getMaxAdvanceDays() > 14) {
            group.setMaxAdvanceDays(7);
        }
        if (request.maxDurationHours() != null) {
            group.setMaxDurationHours((short) Math.min(8, Math.max(1, request.maxDurationHours())));
        }
        if (request.description() != null) {
            String trimmed = request.description().trim();
            group.setDescription(trimmed.isEmpty() ? null : trimmed);
        }
        if (request.specs() != null) {
            group.setCourtSpecs(request.specs().normalized());
        }
        if (request.operatingHours() != null) {
            group.setOperatingHours(List.copyOf(request.operatingHours()));
        }
        if (changedPrice) {
            inventoryRepository.clearFutureSlotPrices(groupId);
        }
        ResourceGroup saved = resourceGroupRepository.save(group);
        if (request.operatingHours() != null) {
            auditLogService.record(null, null, group.getTenant().getId(), "OPERATING_HOURS_UPDATED",
                    "RESOURCE_GROUP", groupId.toString(), Map.of("operatingHours", group.getOperatingHours()));
        }
        if (request.rentalMode() != null || request.meteredHourlyRateVnd() != null
                || request.meteredBillingIncrementMinutes() != null || request.meteredMinimumBillableMinutes() != null) {
            auditLogService.record(null, null, group.getTenant().getId(), "RENTAL_MODE_UPDATED",
                    "RESOURCE_GROUP", groupId.toString(), Map.of(
                            "rentalMode", rentalMode,
                            "meteredHourlyRateVnd", meteredHourlyRateVnd != null ? meteredHourlyRateVnd : 0L,
                            "meteredBillingIncrementMinutes", meteredBillingIncrementMinutes != null ? meteredBillingIncrementMinutes : 0,
                            "meteredMinimumBillableMinutes", meteredMinimumBillableMinutes != null ? meteredMinimumBillableMinutes : 0
                    ));
        }
        return saved;
    }

    /**
     * Queries upcoming bookable multi-hour continuous blocks for a specific date
     * within the group's Lessor-configured horizon.
     * Lazily ensures standard hourly operational slots exist (06:00-23:00 local
     * venue time) so Today / Tomorrow / Next Month work out of the box.
     */
    @Transactional
    public List<SlotListingQuoteDto> browseGroupSlotsForDate(UUID groupId, LocalDate requestedDate,
            int rawDurationSlots) {
        ResourceGroup group = getVisibleResourceGroup(groupId);
        ZoneId zone = com.yieldengine.utils.TimeAndRangeUtils.resolveZoneId(group.getTimezone());
        Instant now = Instant.now();
        LocalDate today = LocalDate.now(zone);
        LocalDate targetDate = requestedDate != null ? requestedDate : today;

        if (targetDate.isBefore(today)) {
            throw new IllegalArgumentException("Không thể xem lịch đặt của ngày trong quá khứ.");
        }
        long daysAhead = ChronoUnit.DAYS.between(today, targetDate);
        int maxDays = group.resolvedMaxAdvanceDays();
        if (daysAhead > maxDays) {
            throw new BusinessConflictException(ErrorCode.BOOKING_HORIZON_EXCEEDED, Boolean.TRUE.equals(group.getAllowNextMonthBooking())
                            ? "Cụm sân mở đặt lịch trước tối đa " + maxDays + " ngày."
                            : "Chủ sân hiện chỉ mở đặt lịch trước tối đa " + maxDays + " ngày (chưa mở tháng sau).");
        }

        int durationSlots = group.getRentalMode() == com.yieldengine.enums.RentalMode.METERED
                ? group.resolvedMaxDurationHours()
                : TimeSlotSequenceHelper.validateDurationSlots(group, rawDurationSlots);
        ensureOperationalSlotsForDate(group, targetDate.minusDays(1));
        ensureOperationalSlotsForDate(group, targetDate);

        Instant dayStart = targetDate.atStartOfDay(zone).toInstant();
        Instant dayEnd = targetDate.plusDays(1).atStartOfDay(zone).toInstant();
        Instant minSlotStart = targetDate.equals(today) ? now : dayStart.minusSeconds(1);

        var rawSlots = inventoryRepository.findOpenRawSlots(groupId, minSlotStart, dayEnd).stream()
                .filter(r -> OperatingHoursWindow.scheduleCovers(group.getOperatingHours(), r.start(), r.end(), zone))
                .toList();
        if (rawSlots.isEmpty()) {
            return List.of();
        }
        int stepMinutes = group.getSlotMinutes() != null && group.getSlotMinutes() > 0 ? group.getSlotMinutes() : 60;
        int minuteMod = (stepMinutes % 60 == 0) ? 60 : 30;
        var alignedSlots = rawSlots.stream().filter(r -> {
            var zdt = r.start().atZone(zone);
            return zdt.getSecond() == 0 && zdt.getNano() == 0 && (zdt.getMinute() % minuteMod == 0);
        }).toList();
        if (alignedSlots.isEmpty()) {
            return List.of();
        }
        rawSlots = alignedSlots;

        List<UUID> activeUnitIds = inventoryRepository.findActiveUnitIds(groupId);
        var activeLocks = inventoryRepository.findActiveUnitLocks(
                group.getTenant().getId(),
                activeUnitIds,
                rawSlots.get(0).start(),
                rawSlots.get(rawSlots.size() - 1).end());

        List<SlotListingQuoteDto> result = new ArrayList<>();
        for (int i = 0; i <= rawSlots.size() - durationSlots; i++) {
            var first = rawSlots.get(i);
            boolean contiguous = true;
            long blockPrice = first.price();
            int minCapacity = first.capacity();
            int minSlotAvail = first.available();
            var prev = first;

            for (int offset = 1; offset < durationSlots; offset++) {
                var next = rawSlots.get(i + offset);
                if (!next.start().equals(prev.end())) {
                    contiguous = false;
                    break;
                }
                blockPrice += next.price();
                minCapacity = Math.min(minCapacity, next.capacity());
                minSlotAvail = Math.min(minSlotAvail, next.available());
                prev = next;
            }
            if (!contiguous) {
                continue;
            }

            Instant blockStart = first.start();
            Instant blockEnd = prev.end();
            int continuousFreeUnits = 0;
            if (minSlotAvail > 0 && !activeUnitIds.isEmpty()) {
                for (UUID unitId : activeUnitIds) {
                    boolean blocked = false;
                    for (var lock : activeLocks) {
                        if (lock.unitId().equals(unitId)
                                && lock.start().isBefore(blockEnd)
                                && lock.end().isAfter(blockStart)) {
                            blocked = true;
                            break;
                        }
                    }
                    if (!blocked) {
                        continuousFreeUnits++;
                    }
                }
            }
            int effectiveAvailable = Math.min(minSlotAvail, Math.max(0, continuousFreeUnits));
            result.add(new SlotListingQuoteDto(blockStart, blockEnd, minCapacity, effectiveAvailable, blockPrice));
        }
        return result;
    }

    private void ensureOperationalSlotsForDate(ResourceGroup group, LocalDate date) {
        if (!"ACTIVE".equals(group.getStatus())) {
            return;
        }
        ZoneId zone = com.yieldengine.utils.TimeAndRangeUtils.resolveZoneId(group.getTimezone());
        Instant now = Instant.now();
        int stepMinutes = group.getSlotMinutes() != null && group.getSlotMinutes() > 0 ? group.getSlotMinutes() : 60;
        int activeCapacity = (int) unitRepository.findByResourceGroupId(group.getId()).stream()
                .filter(u -> "ACTIVE".equals(u.getStatus()))
                .count();
        if (activeCapacity <= 0) {
            return;
        }

        List<OperatingHoursWindow> schedule = group.getOperatingHours() == null
                ? List.of() : group.getOperatingHours();
        for (OperatingHoursWindow window : schedule) {
            if (window.dayOfWeek() != date.getDayOfWeek().getValue()) continue;
            Instant cursor = window.startAt(date).atZone(zone).toInstant();
            Instant closing = window.endAt(date).atZone(zone).toInstant();
            while (!cursor.plus(Duration.ofMinutes(stepMinutes)).isAfter(closing)) {
                Instant slotEnd = cursor.plus(Duration.ofMinutes(stepMinutes));
                if (cursor.isAfter(now)) {
                    if (inventoryRepository.insertTimeSlotAndInventoryIfAbsent(
                            group.getId(), group.getTenant().getId(), cursor, slotEnd, activeCapacity)) {
                        TimeSlot ts = TimeSlot.builder()
                                .id(new SlotId(group.getId(), cursor))
                                .tenantId(group.getTenant().getId())
                                .slotEnd(slotEnd)
                                .totalCapacity(activeCapacity)
                                .status("OPEN")
                                .contextMultiplier(java.math.BigDecimal.ONE)
                                .build();
                        pricingEngineService.recalculateAndSnapshot(ts);
                    }
                }
                cursor = slotEnd;
            }
        }
    }

    // Shared by the bounded public catalogue reader; groups must already be visibility-filtered.
    List<PublishedListingResponse> assembleListings(List<ResourceGroup> groups, Instant from, Instant to) {
        if (groups.isEmpty())
            return List.of();
        var groupIds = groups.stream().map(ResourceGroup::getId).toList();
        var media = courtMediaStorageService.listMediaGroupedByGroupIds(groupIds);
        Map<UUID, Integer> unitCounts = inventoryRepository.countNonRetiredUnitsByGroupIds(groupIds);
        var ratings = inventoryRepository.findRatingSummariesByGroupIds(groupIds);
        var slotAggs = inventoryRepository.aggregateUpcomingSlotStats(groupIds, from, to);
        var slots = inventoryRepository.findTopUpcomingSlots(groupIds, from, to);
        return groups.stream().map(group -> {
            var gallery = media.getOrDefault(group.getId(), List.of());
            var cover = gallery.stream().findFirst().map(CourtMediaDto::url).orElse(null);
            String resolvedGroupName = translationService != null
                    ? translationService.resolveText(group.getTranslations(), "name", group.getName())
                    : group.getName();
            String resolvedVenueName = translationService != null
                    ? translationService.resolveText(group.getTenant().getTranslations(), "name",
                            group.getTenant().getName())
                    : group.getTenant().getName();
            String resolvedVenueAddress = translationService != null
                    ? translationService.resolveText(group.getTenant().getTranslations(), "address",
                            group.getTenant().getAddress())
                    : group.getTenant().getAddress();
            String resolvedSportName = translationService != null
                    ? translationService.resolveText(group.getSportType().getTranslations(), "name",
                            group.getSportType().getName())
                    : group.getSportType().getName();
            List<CourtAddOn> resolvedAddOns = translationService != null
                    ? translationService.localizeAddOns(group.getAddOnServices())
                    : group.getAddOnServices();

            boolean metered = group.getRentalMode() == com.yieldengine.enums.RentalMode.METERED;
            List<SlotListingQuoteDto> topSlots = metered ? List.of() : slots.getOrDefault(group.getId(), List.of());
            RatingSnap ratingSnap = ratings.getOrDefault(group.getId(), new RatingSnap(0.0, 0));
            SummaryAgg agg = metered ? null : slotAggs.get(group.getId());
            SlotListingQuoteDto nextOpen = topSlots.stream()
                    .filter(s -> s.availableCourts() > 0)
                    .findFirst()
                    .orElse(topSlots.isEmpty() ? null : topSlots.get(0));
            ListingSlotSummaryDto slotSummary = metered ? null : new ListingSlotSummaryDto(
                    agg != null ? agg.openCnt() : 0,
                    agg != null ? agg.morningCnt() : 0,
                    agg != null ? agg.afternoonCnt() : 0,
                    agg != null ? agg.eveningCnt() : 0,
                    agg != null ? agg.maxAvail() : 0,
                    agg != null && agg.lowestPrice() != null ? agg.lowestPrice() : group.getMinPrice(),
                    nextOpen != null ? nextOpen.slotStart() : null,
                    nextOpen != null ? nextOpen.slotEnd() : null,
                    nextOpen != null ? nextOpen.availableCourts() : 0,
                    nextOpen != null ? nextOpen.currentDynamicPrice() : group.getBasePrice());

            int totalUnits = unitCounts.getOrDefault(group.getId(), 0);
            CourtSpecsDto specsDto = resolveListingSpecs(group, totalUnits);

            return MarketplaceAndInventoryBuilder.publishedListing(
                    group,
                    resolvedGroupName,
                    resolvedVenueName,
                    resolvedVenueAddress,
                    resolvedSportName,
                    cover,
                    gallery,
                    topSlots,
                    resolvedAddOns,
                    totalUnits,
                    ratingSnap.avgRating(),
                    ratingSnap.reviewCount(),
                    slotSummary,
                    specsDto);
        }).toList();
    }

    private static CourtSpecsDto resolveListingSpecs(ResourceGroup group, int totalUnits) {
        CourtSpecsDto stored = group.getCourtSpecs() != null ? group.getCourtSpecs().normalized() : null;
        String sportCode = group.getSportType() != null ? group.getSportType().getCode() : "";
        String defaultSurface = switch (sportCode) {
            case "PICKLEBALL" -> "Sơn Acrylic nhiều lớp USAPA chống trượt, giảm chấn khớp";
            case "FOOTBALL" -> "Cỏ nhân tạo FIFA Quality Pro êm chân, thoát nước nhanh";
            case "BADMINTON" -> "Thảm PVC Yonex chuẩn liên đoàn BWF chống trơn trượt";
            case "TENNIS" -> "Mặt cứng Acrylic tiêu chuẩn thi đấu ITF";
            case "BASKETBALL" -> "Sàn gỗ / Acrylic đàn hồi chống chấn thương tiêu chuẩn FIBA";
            default -> "Mặt sân thể thao tiêu chuẩn thi đấu, bảo dưỡng định kỳ";
        };
        String defaultLighting = "Hệ thống đèn LED chống chói 550–700 Lux";
        String sportName = group.getSportType() != null ? group.getSportType().getName() : "thể thao";
        String defaultDimensions = "Kích thước tiêu chuẩn " + sportName + " (" + Math.max(1, totalUnits)
                + " sân vật lý)";
        String defaultRoofType = "Không gian thoáng rộng chuẩn thể thao";
        List<String> defaultAmenities = List.of(
                "Bãi đỗ xe rộng rãi",
                "Phòng thay đồ & Nhà vệ sinh",
                "PIN_COUNTER".equalsIgnoreCase(group.resolveEffectiveCheckinMode())
                        ? "Nhận sân bằng PIN 6 số"
                        : "Check-in mã QR nhanh");
        if (stored == null) {
            return new CourtSpecsDto(defaultSurface, defaultLighting, defaultDimensions, defaultRoofType,
                    defaultAmenities, List.of(), null);
        }
        return new CourtSpecsDto(
                stored.surface() != null ? stored.surface() : defaultSurface,
                stored.lighting() != null ? stored.lighting() : defaultLighting,
                stored.dimensions() != null ? stored.dimensions() : defaultDimensions,
                stored.roofType() != null ? stored.roofType() : defaultRoofType,
                stored.amenities() != null && !stored.amenities().isEmpty() ? stored.amenities() : defaultAmenities,
                stored.highlights() != null ? stored.highlights() : List.of(),
                stored.venueRules());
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
                request, currentNonRetired, existingByCode.keySet());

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
                Map.of("addedCodes", requestedCodes));
        return createdOnly ? saved.stream().map(InventoryService::toPhysicalUnitDto).toList() : listGroupUnits(groupId);
    }

    @Transactional
    public PhysicalUnitDto updateGroupUnit(UUID unitId, UpdateCourtUnitRequest request) {
        UUID groupId = requireUnitGroupId(unitId);
        lockUnitGroup(groupId);
        Unit unit = unitRepository.lockForManagement(unitId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy sân vật lý: " + unitId));
        ResourceGroup group = unit.getResourceGroup();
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
            if ("RETIRED".equals(nextStatus)) {
                Unit savedCode = unitRepository.saveAndFlush(unit);
                UnitRetirementResult result = performUnitRetirement(
                        groupId, group, savedCode, allUnits, Boolean.TRUE.equals(request.reassignActiveOrders()));
                return new PhysicalUnitDto(
                        result.id(), result.groupId(), result.unitNumber(), result.status(), savedCode.getCreatedAt());
            }
            if ("MAINTENANCE".equals(nextStatus)) {
                handleDeactivationLocksAndGuard(
                        groupId, group, unit, allUnits, Boolean.TRUE.equals(request.reassignActiveOrders()));
            }
            unit.setStatus(nextStatus);
        }

        Unit saved = unitRepository.saveAndFlush(unit);
        syncFutureSlotCapacity(groupId);
        auditLogService.record(
                null,
                null,
                group.getTenant().getId(),
                "UNIT_UPDATED",
                "UNIT",
                unitId.toString(),
                Map.of("unitNumber", saved.getUnitNumber(), "status", saved.getStatus()));
        return toPhysicalUnitDto(saved);
    }

    @Transactional
    public UnitRetirementResult retireGroupUnit(UUID unitId, boolean reassignActiveOrders) {
        UUID groupId = requireUnitGroupId(unitId);
        lockUnitGroup(groupId);
        Unit unit = unitRepository.lockForManagement(unitId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy sân vật lý: " + unitId));
        ResourceGroup group = unit.getResourceGroup();
        List<Unit> allUnits = unitRepository.findByResourceGroupId(groupId);
        return performUnitRetirement(groupId, group, unit, allUnits, reassignActiveOrders);
    }

    private UnitRetirementResult performUnitRetirement(
            UUID groupId,
            ResourceGroup group,
            Unit unit,
            List<Unit> allUnits,
            boolean reassignActiveOrders) {
        List<String> reassignedTargets = handleDeactivationLocksAndGuard(
                groupId, group, unit, allUnits, reassignActiveOrders);

        String unitNumber = unit.getUnitNumber();
        UUID unitId = unit.getId();
        UUID tenantId = group.getTenant().getId();

        unit.setStatus("RETIRED");
        unitRepository.saveAndFlush(unit);
        syncFutureSlotCapacity(groupId);
        Integer floorVersion = pruneRetiredUnitFromFloorPlan(groupId, unitId);
        venueMasterFloors.removeRetiredCourt(tenantId, unitId);

        long remainingRefs = countUnitReferences(unitId);
        boolean hardDeleted = false;
        if (remainingRefs == 0) {
            unitRepository.delete(unit);
            unitRepository.flush();
            hardDeleted = true;
        }

        auditLogService.record(
                null,
                null,
                tenantId,
                hardDeleted ? "UNIT_DELETED" : "UNIT_RETIRED",
                "UNIT",
                unitId.toString(),
                Map.of(
                        "unitNumber", unitNumber,
                        "hardDeleted", hardDeleted,
                        "reassignedOrderCount", reassignedTargets.size(),
                        "reassignedToUnits", reassignedTargets.stream().distinct().toList()));
        return new UnitRetirementResult(
                unitId,
                groupId,
                unitNumber,
                "RETIRED",
                reassignedTargets.size(),
                reassignedTargets.stream().distinct().toList(),
                hardDeleted,
                floorVersion);
    }

    private List<String> handleDeactivationLocksAndGuard(
            UUID groupId,
            ResourceGroup group,
            Unit unit,
            List<Unit> allUnits,
            boolean reassignActiveOrders) {
        inventoryValidator.validateHasRemainingActiveUnits(
                unit, allUnits, "PUBLISHED".equals(group.getPublishStatus()));
        purgeExpiredHoldLocksInGroup(groupId, unit.getTenantId());
        if (reassignActiveOrders) {
            return reassignActiveLocksToFreeSiblingUnits(groupId, unit);
        }
        boolean occupied = hasActiveUpcomingLocks(unit.getId(), unit.getTenantId());
        inventoryValidator.validateUnitDeactivationSafe(
                unit, allUnits, occupied, "PUBLISHED".equals(group.getPublishStatus()));
        return List.of();
    }

    private void purgeExpiredHoldLocksInGroup(UUID groupId, UUID tenantId) {
        inventoryRepository.purgeExpiredHoldLocksInGroup(groupId, tenantId);
    }

    private boolean hasActiveUpcomingLocks(UUID unitId, UUID tenantId) {
        return inventoryRepository.hasActiveUpcomingLocks(unitId, tenantId);
    }

    private List<String> reassignActiveLocksToFreeSiblingUnits(UUID groupId, Unit sourceUnit) {
        var locks = inventoryRepository.lockActiveUpcomingUnitLocks(sourceUnit.getId(), sourceUnit.getTenantId());
        if (locks.isEmpty()) {
            return List.of();
        }

        DateTimeFormatter slotFormatter = DateTimeFormatter.ofPattern("HH:mm dd/MM")
                .withZone(ZoneId.of("Asia/Ho_Chi_Minh"));
        List<String> targets = new ArrayList<>(locks.size());

        for (var lockRow : locks) {
            var candidate = inventoryRepository.findFirstFreeSiblingUnitForUpdate(
                    groupId,
                    sourceUnit.getId(),
                    lockRow.periodText());
            if (candidate.isEmpty()) {
                String slotText = lockRow.startAt() != null ? slotFormatter.format(lockRow.startAt())
                        : lockRow.periodText();
                throw new BusinessConflictException(ErrorCode.UNIT_HAS_UNTRANSFERABLE_ORDERS, Messages.get("inventory.unit_cannot_reassign_full", sourceUnit.getUnitNumber(), slotText));
            }

            UUID targetUnitId = candidate.get().unitId();
            inventoryRepository.reassignUnitTimeLock(lockRow.lockId(), targetUnitId);
            if (lockRow.reservationId() != null) {
                inventoryRepository.reassignReservationUnit(lockRow.reservationId(), targetUnitId);
            }
            targets.add(candidate.get().unitNumber());
        }
        return targets;
    }

    private long countUnitReferences(UUID unitId) {
        return inventoryRepository.countUnitReferences(unitId);
    }

    private UUID requireUnitGroupId(UUID unitId) {
        return inventoryRepository.findGroupIdByUnitId(unitId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy sân vật lý: " + unitId));
    }

    @Transactional(readOnly = true)
    public UUID getUnitTenantId(UUID unitId) {
        return unitRepository.findById(unitId)
                .map(Unit::getTenantId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy sân vật lý: " + unitId));
    }

    private void lockUnitGroup(UUID groupId) {
        if (!inventoryRepository.lockResourceGroupForNoKeyUpdate(groupId)) {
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
        inventoryRepository.syncFutureSlotCapacity(groupId, activeCount);
    }

    private Integer pruneRetiredUnitFromFloorPlan(UUID groupId, UUID unitId) {
        return inventoryRepository.pruneRetiredUnitFromFloorPlan(groupId, unitId);
    }

    private static PhysicalUnitDto toPhysicalUnitDto(Unit unit) {
        return new PhysicalUnitDto(
                unit.getId(),
                unit.getResourceGroup().getId(),
                unit.getUnitNumber(),
                unit.getStatus(),
                unit.getCreatedAt());
    }

    private static int compareUnitNumbers(String a, String b) {
        String numA = a.replaceAll("[^0-9]", "");
        String numB = b.replaceAll("[^0-9]", "");
        String prefixA = a.replaceAll("[0-9]", "");
        String prefixB = b.replaceAll("[0-9]", "");
        int prefixCmp = prefixA.compareToIgnoreCase(prefixB);
        if (prefixCmp != 0)
            return prefixCmp;
        if (!numA.isEmpty() && !numB.isEmpty()) {
            try {
                int cmp = Long.compare(Long.parseLong(numA), Long.parseLong(numB));
                if (cmp != 0)
                    return cmp;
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
        ZoneId zone = com.yieldengine.utils.TimeAndRangeUtils.resolveZoneId(group.getTimezone());
        if (!OperatingHoursWindow.scheduleCovers(group.getOperatingHours(), request.getSlotStart(), request.getSlotEnd(), zone)) {
            throw new BusinessConflictException(ErrorCode.VENUE_CLOSED, "Khung giờ nằm ngoài giờ hoạt động đã cài đặt.");
        }
        if (timeSlotRepository.existsById(new SlotId(group.getId(), request.getSlotStart()))) {
            throw new BusinessConflictException(ErrorCode.SLOT_ALREADY_EXISTS);
        }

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
