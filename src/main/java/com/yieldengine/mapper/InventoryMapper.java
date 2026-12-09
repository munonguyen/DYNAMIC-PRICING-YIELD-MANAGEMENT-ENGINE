package com.yieldengine.mapper;

import com.yieldengine.dto.request.CreateTimeSlotRequest;
import com.yieldengine.dto.request.ResourceGroupRequest;
import com.yieldengine.entity.*;
import com.yieldengine.record.marketplace.CourtSpecsDto;
import org.mapstruct.Builder;
import org.mapstruct.Mapper;
import org.mapstruct.Mapping;
import org.mapstruct.Named;

import java.time.Instant;
import java.util.UUID;

@Mapper(componentModel = "spring", builder = @Builder(disableBuilder = true))
public interface InventoryMapper {

    default SlotId toSlotId(UUID groupId, Instant slotStart) {
        return new SlotId(groupId, slotStart);
    }

    @Named("checkinMode")
    default String normalizeCheckinMode(String mode) {
        if ("QR_AND_PIN".equalsIgnoreCase(mode)) return "QR_AND_PIN";
        if ("PIN_COUNTER".equalsIgnoreCase(mode) || "MANUAL".equalsIgnoreCase(mode)) {
            return "PIN_COUNTER";
        }
        return "QR_STAFF";
    }

    @Named("normalizeSpecs")
    default CourtSpecsDto normalizeSpecs(CourtSpecsDto specs) {
        return specs != null
                ? specs.normalized()
                : new CourtSpecsDto(null, null, null, null, java.util.List.of(), java.util.List.of(), null);
    }

    @Mapping(target = "tenant", source = "tenant")
    @Mapping(target = "sportType", source = "sportType")
    @Mapping(target = "cancellationPolicy", source = "policy")
    @Mapping(target = "code", source = "request.code")
    @Mapping(target = "name", source = "request.name")
    @Mapping(target = "slotMinutes", expression = "java(request.getSlotMinutes() != null ? request.getSlotMinutes() : 60)")
    @Mapping(target = "rentalMode", expression = "java(com.yieldengine.enums.RentalMode.valueOf(request.getRentalMode() != null ? request.getRentalMode() : \"FIXED_SLOT\"))")
    @Mapping(target = "meteredHourlyRateVnd", source = "request.meteredHourlyRateVnd")
    @Mapping(target = "meteredBillingIncrementMinutes", source = "request.meteredBillingIncrementMinutes")
    @Mapping(target = "meteredMinimumBillableMinutes", source = "request.meteredMinimumBillableMinutes")
    @Mapping(target = "operatingHours", expression = "java(request.getOperatingHours() != null ? request.getOperatingHours() : com.yieldengine.record.marketplace.OperatingHoursWindow.standardWeeklySchedule(request.getSlotMinutes() != null ? request.getSlotMinutes() : 60))")
    @Mapping(target = "holdTtlSeconds", expression = "java(request.getHoldTtlSeconds() != null ? request.getHoldTtlSeconds() : 600)")
    @Mapping(target = "basePrice", source = "request.basePrice")
    @Mapping(target = "minPrice", source = "request.minPrice")
    @Mapping(target = "maxPrice", source = "request.maxPrice")
    @Mapping(target = "timezone", expression = "java(request.getTimezone() != null ? request.getTimezone() : \"Asia/Ho_Chi_Minh\")")
    @Mapping(target = "currency", constant = "VND")
    @Mapping(target = "publishStatus", constant = "DRAFT")
    @Mapping(target = "depositPercent", expression = "java(request.getDepositPercent() != null ? request.getDepositPercent() : (short) 0)")
    @Mapping(target = "noshowGraceMinutes", expression = "java(request.getNoshowGraceMinutes() != null ? request.getNoshowGraceMinutes() : 15)")
    @Mapping(target = "balancePaymentMode", expression = "java(request.getBalancePaymentMode() != null && !request.getBalancePaymentMode().isBlank() ? request.getBalancePaymentMode() : \"AT_VENUE\")")
    @Mapping(target = "checkinMode", source = "request.checkinMode", qualifiedByName = "checkinMode", defaultValue = "QR_STAFF")
    @Mapping(target = "allowNextMonthBooking", expression = "java(Boolean.TRUE.equals(request.getAllowNextMonthBooking()))")
    @Mapping(target = "maxAdvanceDays", expression = "java(Boolean.TRUE.equals(request.getAllowNextMonthBooking()) ? Math.max(request.getMaxAdvanceDays() != null ? request.getMaxAdvanceDays() : 45, 30) : (request.getMaxAdvanceDays() != null ? Math.min(30, Math.max(1, request.getMaxAdvanceDays())) : 3))")
    @Mapping(target = "maxDurationHours", expression = "java(request.getMaxDurationHours() != null ? (short) Math.min(8, Math.max(1, request.getMaxDurationHours())) : (short) 5)")
    @Mapping(target = "description", expression = "java(request.getDescription() != null && !request.getDescription().isBlank() ? request.getDescription().trim() : null)")
    @Mapping(target = "courtSpecs", source = "request.specs", qualifiedByName = "normalizeSpecs")
    @Mapping(target = "status", constant = "ACTIVE")
    @Mapping(target = "id", ignore = true)
    @Mapping(target = "addOnServices", ignore = true)
    @Mapping(target = "translations", ignore = true)
    @Mapping(target = "version", ignore = true)
    @Mapping(target = "createdAt", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    @Mapping(target = "deletedAt", ignore = true)
    ResourceGroup toResourceGroup(ResourceGroupRequest request, Tenant tenant, SportType sportType, CancellationPolicy policy);

    @Mapping(target = "id", expression = "java(toSlotId(group.getId(), request.getSlotStart()))")
    @Mapping(target = "tenantId", source = "group.tenant.id")
    @Mapping(target = "slotEnd", source = "request.slotEnd")
    @Mapping(target = "totalCapacity", source = "capacity")
    @Mapping(target = "contextMultiplier", source = "request.contextMultiplier")
    @Mapping(target = "status", constant = "OPEN")
    @Mapping(target = "createdAt", ignore = true)
    TimeSlot toTimeSlot(CreateTimeSlotRequest request, ResourceGroup group, int capacity);

    @Mapping(target = "id", expression = "java(toSlotId(group.getId(), request.getSlotStart()))")
    @Mapping(target = "tenantId", source = "group.tenant.id")
    @Mapping(target = "heldCount", constant = "0")
    @Mapping(target = "confirmedCount", constant = "0")
    @Mapping(target = "totalCapacity", source = "capacity")
    @Mapping(target = "version", ignore = true)
    @Mapping(target = "updatedAt", ignore = true)
    SlotInventory toSlotInventory(CreateTimeSlotRequest request, ResourceGroup group, int capacity);
}
