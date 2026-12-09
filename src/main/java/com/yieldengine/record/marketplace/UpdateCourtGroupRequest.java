package com.yieldengine.record.marketplace;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Builder;

import java.util.List;

@Builder
public record UpdateCourtGroupRequest(
        @Min(1) Long basePrice,
        @Min(1) Long minPrice,
        @Min(1) Long maxPrice,
        @Min(0) @Max(100) Short depositPercent,
        @Pattern(regexp = "QR_STAFF|PIN_COUNTER|QR_AND_PIN|MANUAL") String checkinMode,
        @Size(max = 100) List<@Valid CourtAddOn> addOnServices,
        @Min(1) @Max(62) Integer maxAdvanceDays,
        Boolean allowNextMonthBooking,
        @Min(1) @Max(8) Integer maxDurationHours,
        @Size(max = 4000) String description,
        @Valid CourtSpecsDto specs,
        @Pattern(regexp = "AT_VENUE|ONLINE_OPTIONAL|ONLINE_REQUIRED|FULL_PREPAY|DIRECT_OPTIONAL") String balancePaymentMode,
        @Size(max = 14) List<@Valid OperatingHoursWindow> operatingHours,
        @Pattern(regexp = "FIXED_SLOT|METERED") String rentalMode,
        @Min(1) Long meteredHourlyRateVnd,
        Integer meteredBillingIncrementMinutes,
        @Min(1) Integer meteredMinimumBillableMinutes
) {
    public UpdateCourtGroupRequest(
            Long basePrice,
            Long minPrice,
            Long maxPrice,
            Short depositPercent,
            String checkinMode,
            List<CourtAddOn> addOnServices
    ) {
        this(basePrice, minPrice, maxPrice, depositPercent, checkinMode, addOnServices, null, null, null, null, null, null, null, null, null, null, null);
    }

    public UpdateCourtGroupRequest(
            Long basePrice,
            Long minPrice,
            Long maxPrice,
            Short depositPercent,
            String checkinMode,
            List<CourtAddOn> addOnServices,
            Integer maxAdvanceDays,
            Boolean allowNextMonthBooking,
            Integer maxDurationHours
    ) {
        this(basePrice, minPrice, maxPrice, depositPercent, checkinMode, addOnServices, maxAdvanceDays, allowNextMonthBooking, maxDurationHours, null, null, null, null, null, null, null, null);
    }

    public UpdateCourtGroupRequest(
            Long basePrice,
            Long minPrice,
            Long maxPrice,
            Short depositPercent,
            String checkinMode,
            List<CourtAddOn> addOnServices,
            Integer maxAdvanceDays,
            Boolean allowNextMonthBooking,
            Integer maxDurationHours,
            String description,
            CourtSpecsDto specs
    ) {
        this(basePrice, minPrice, maxPrice, depositPercent, checkinMode, addOnServices, maxAdvanceDays, allowNextMonthBooking, maxDurationHours, description, specs, null, null, null, null, null, null);
    }
}
