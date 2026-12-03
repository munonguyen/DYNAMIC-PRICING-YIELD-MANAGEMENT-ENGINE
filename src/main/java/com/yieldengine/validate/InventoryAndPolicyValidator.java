package com.yieldengine.validate;

import com.yieldengine.dto.request.CreateTimeSlotRequest;
import com.yieldengine.dto.request.ResourceGroupRequest;
import com.yieldengine.entity.CancellationPolicy;
import com.yieldengine.entity.ResourceGroup;
import com.yieldengine.entity.Unit;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.marketplace.AddCourtUnitsRequest;
import com.yieldengine.record.marketplace.CourtAddOn;
import com.yieldengine.record.marketplace.PolicyTierDto;
import com.yieldengine.record.marketplace.UpdateCourtGroupRequest;
import com.yieldengine.record.marketplace.OperatingHoursWindow;
import com.yieldengine.repository.SportTypeRepository;
import com.yieldengine.repository.UnitRepository;
import com.yieldengine.repository.YieldRuleSetRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

/**
 * Validator for Catalogue, Court Groups, Physical Units, Publishing pre-conditions, and Cancellation Policies (UC-04..10).
 */
@Component
@RequiredArgsConstructor
public class InventoryAndPolicyValidator {

    public static final int MAX_UNITS_PER_GROUP = 60;
    public static final int MAX_UNITS_BATCH_ADD = 40;
    public static final int MAX_SCHEDULE_RANGE_DAYS = 31;

    private final SportTypeRepository sportTypeRepository;
    private final UnitRepository unitRepository;
    private final YieldRuleSetRepository yieldRuleSetRepository;

    public void validateUniqueSportCode(String normalizedCode) {
        if (sportTypeRepository.findByCode(normalizedCode).isPresent()) {
            throw new BusinessConflictException("SPORT_CODE_EXISTS", Messages.get("inventory.sport_code_exists", normalizedCode));
        }
    }

    public void validatePolicyTiers(List<PolicyTierDto> tiers) {
        if (tiers == null || tiers.isEmpty()) {
            throw new IllegalArgumentException(Messages.get("inventory.policy_tier_empty"));
        }
        Set<Integer> seenHours = new HashSet<>();
        for (PolicyTierDto tier : tiers) {
            if (tier.minHoursBefore() < 0) {
                throw new IllegalArgumentException(Messages.get("inventory.policy_hours_negative"));
            }
            if (tier.refundPercent() < 0 || tier.refundPercent() > 100) {
                throw new IllegalArgumentException(Messages.get("inventory.policy_tier_invalid_percent"));
            }
            if (!seenHours.add(tier.minHoursBefore())) {
                throw new IllegalArgumentException(Messages.get("inventory.policy_hours_duplicate", tier.minHoursBefore()));
            }
        }
    }

    public void validateResourceGroupRequest(ResourceGroupRequest request, CancellationPolicy resolvedPolicy) {
        if (request.getMinPrice() > request.getBasePrice() || request.getBasePrice() > request.getMaxPrice()) {
            throw new IllegalArgumentException(Messages.get("inventory.metered_config_invalid"));
        }
        short depositPct = request.getDepositPercent() != null ? request.getDepositPercent() : 0;
        if (depositPct < 0 || depositPct > 100) {
            throw new IllegalArgumentException(Messages.get("inventory.deposit_percent_invalid"));
        }
        if (depositPct > 0 && resolvedPolicy == null) {
            throw new IllegalArgumentException(Messages.get("inventory.deposit_requires_policy"));
        }
        int slotMinutes = request.getSlotMinutes() != null ? request.getSlotMinutes() : 60;
        List<OperatingHoursWindow> operatingHours = request.getOperatingHours() != null
                ? request.getOperatingHours()
                : OperatingHoursWindow.standardWeeklySchedule(slotMinutes);
        OperatingHoursWindow.validateSchedule(operatingHours, slotMinutes);
        validateMeteredRentalConfig(request.getRentalMode(), request.getMeteredHourlyRateVnd(),
                request.getMeteredBillingIncrementMinutes(), request.getMeteredMinimumBillableMinutes(),
                request.getMaxDurationHours() != null ? request.getMaxDurationHours() : 5,
                request.getSlotMinutes() != null ? request.getSlotMinutes() : 60);
    }

    public void validateMeteredRentalConfig(
            String rentalMode,
            Long hourlyRateVnd,
            Integer billingIncrementMinutes,
            Integer minimumBillableMinutes,
            Integer maximumDurationHours,
            Integer slotMinutes
    ) {
        String mode = rentalMode == null ? "FIXED_SLOT" : rentalMode;
        if (!"METERED".equals(mode)) {
            return;
        }
        if (hourlyRateVnd == null || hourlyRateVnd <= 0
                || billingIncrementMinutes == null
                || !List.of(1, 15, 30, 60).contains(billingIncrementMinutes)
                || minimumBillableMinutes == null || minimumBillableMinutes < 1
                || minimumBillableMinutes % billingIncrementMinutes != 0
                || maximumDurationHours == null || maximumDurationHours < 1
                || minimumBillableMinutes > maximumDurationHours * 60
                || slotMinutes == null || slotMinutes != 60) {
            throw new IllegalArgumentException(Messages.get("inventory.price_bounds_invalid"));
        }
    }

    public void validateTimeSlotRequest(CreateTimeSlotRequest request) {
        if (!request.getSlotEnd().isAfter(request.getSlotStart())) {
            throw new IllegalArgumentException(Messages.get("inventory.slot_time_invalid"));
        }
    }

    public void validateOperatingHours(List<OperatingHoursWindow> schedule, Integer slotMinutes) {
        OperatingHoursWindow.validateSchedule(schedule, slotMinutes != null && slotMinutes > 0 ? slotMinutes : 60);
    }

    public void validateGroupPublishable(UUID groupId, Instant checkTime) {
        long activeCourts = unitRepository.findByResourceGroupId(groupId).stream()
                .filter(u -> "ACTIVE".equals(u.getStatus()))
                .count();
        if (activeCourts == 0) {
            throw new BusinessConflictException("PUBLISH_NEEDS_ACTIVE_UNITS", Messages.get("inventory.publish_needs_active_units"));
        }
        if (yieldRuleSetRepository.findActiveRuleSetForTime(groupId, checkTime).isEmpty()) {
            throw new BusinessConflictException("PUBLISH_NEEDS_YIELD_RULE", Messages.get("inventory.publish_needs_yield_rule"));
        }
    }

    public void validateScheduleDateWindow(Instant start, Instant end) {
        if (start == null || end == null || !end.isAfter(start)
                || Duration.between(start, end).compareTo(Duration.ofDays(MAX_SCHEDULE_RANGE_DAYS)) > 0) {
            throw new IllegalArgumentException(Messages.get("inventory.date_window_invalid"));
        }
    }

    public void validateGroupUpdate(ResourceGroup group, UpdateCourtGroupRequest request, long min, long base, long max) {
        if (min > base || base > max) {
            throw new IllegalArgumentException(Messages.get("inventory.price_bounds_invalid"));
        }
        if (request.depositPercent() != null && request.depositPercent() > 0 && group.getCancellationPolicy() == null) {
            throw new IllegalArgumentException(Messages.get("inventory.deposit_requires_policy"));
        }
        if (request.addOnServices() != null) {
            long uniqueIds = request.addOnServices().stream().map(CourtAddOn::id).distinct().count();
            if (uniqueIds != request.addOnServices().size()) {
                throw new IllegalArgumentException(Messages.get("inventory.addon_duplicate_id"));
            }
        }
    }

    public List<String> validateAndResolveNewUnitCodes(
            AddCourtUnitsRequest request,
            long currentNonRetiredCount,
            Set<String> takenUpperCodes
    ) {
        List<String> requestedCodes;
        if (request.unitNumbers() != null && !request.unitNumbers().isEmpty()) {
            requestedCodes = new ArrayList<>(request.unitNumbers().size());
            Set<String> seen = new HashSet<>();
            for (String raw : request.unitNumbers()) {
                String code = normalizeAndValidateUnitCode(raw);
                if (!seen.add(code.toUpperCase(Locale.ROOT))) {
                    throw new IllegalArgumentException(Messages.get("inventory.unit_batch_duplicate", code));
                }
                requestedCodes.add(code);
            }
        } else {
            int count = request.count() != null ? request.count() : 1;
            if (count < 1 || count > MAX_UNITS_BATCH_ADD) {
                throw new IllegalArgumentException(Messages.get("inventory.unit_batch_range"));
            }
            String rawPrefix = request.prefix() != null && !request.prefix().isBlank()
                    ? request.prefix().trim().toUpperCase(Locale.ROOT).replaceAll("\\s+", "_")
                    : "SAN_";
            if (!rawPrefix.endsWith("_") && !rawPrefix.endsWith("-")) {
                rawPrefix = rawPrefix + "_";
            }
            if (rawPrefix.length() > 13) {
                throw new IllegalArgumentException(Messages.get("inventory.unit_prefix_too_long"));
            }
            requestedCodes = new ArrayList<>(count);
            int seq = 1;
            while (requestedCodes.size() < count) {
                String candidate = String.format("%s%02d", rawPrefix, seq++);
                String altNoUnderscore = rawPrefix.endsWith("_")
                        ? rawPrefix.substring(0, rawPrefix.length() - 1) + String.format("%02d", seq - 1)
                        : candidate;
                if (!takenUpperCodes.contains(candidate.toUpperCase(Locale.ROOT))
                        && !takenUpperCodes.contains(altNoUnderscore.toUpperCase(Locale.ROOT))) {
                    requestedCodes.add(candidate);
                }
            }
        }

        if (currentNonRetiredCount + requestedCodes.size() > MAX_UNITS_PER_GROUP) {
            throw new IllegalArgumentException(Messages.get("inventory.unit_max_limit", MAX_UNITS_PER_GROUP));
        }
        return requestedCodes;
    }

    public String normalizeAndValidateUnitCode(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException(Messages.get("inventory.unit_code_blank"));
        }
        String normalized = raw.trim().toUpperCase(Locale.ROOT).replaceAll("\\s+", "_");
        if (normalized.length() > 20) {
            throw new IllegalArgumentException(Messages.get("inventory.unit_code_too_long"));
        }
        return normalized;
    }

    public void validateUnitCodeAvailableForAdd(Unit existingMatch, String code) {
        if (existingMatch != null && !"RETIRED".equalsIgnoreCase(existingMatch.getStatus())) {
            throw new BusinessConflictException("UNIT_CODE_EXISTS", Messages.get("inventory.unit_code_exists", code));
        }
    }

    public void validateUnitCodeRenameUnique(UUID unitId, String nextCode, List<Unit> allUnits) {
        boolean collision = allUnits.stream()
                .anyMatch(other -> !other.getId().equals(unitId)
                        && other.getUnitNumber().equalsIgnoreCase(nextCode));
        if (collision) {
            throw new BusinessConflictException("UNIT_CODE_EXISTS", Messages.get("inventory.unit_code_exists", nextCode));
        }
    }

    public void validateHasRemainingActiveUnits(Unit unit, List<Unit> allUnits, boolean published) {
        if (!published) return;
        long remainingActive = allUnits.stream()
                .filter(other -> !other.getId().equals(unit.getId()) && "ACTIVE".equalsIgnoreCase(other.getStatus()))
                .count();
        if (remainingActive < 1) {
            throw new BusinessConflictException("UNIT_LAST_ACTIVE", Messages.get("inventory.unit_last_active_guard"));
        }
    }

    public void validateUnitDeactivationSafe(Unit unit, List<Unit> allUnits, boolean occupied, boolean published) {
        if (occupied) {
            throw new BusinessConflictException(
                    "UNIT_HAS_ACTIVE_ORDERS",
                    Messages.get("inventory.unit_busy_active_orders", unit.getUnitNumber())
            );
        }
        validateHasRemainingActiveUnits(unit, allUnits, published);
    }
}
