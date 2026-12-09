package com.yieldengine.dto.request;

import com.yieldengine.record.marketplace.CourtSpecsDto;
import com.yieldengine.record.marketplace.OperatingHoursWindow;
import com.yieldengine.validate.annotation.ValidPriceBounds;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;

import java.util.UUID;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@ValidPriceBounds
public class ResourceGroupRequest {

    private UUID tenantId;

    @Builder.Default
    private String sportCode = "PICKLEBALL";

    @NotBlank(message = "code is required")
    private String code;

    @NotBlank(message = "name is required")
    private String name;

    @NotNull(message = "totalUnits is required")
    @Min(value = 1, message = "totalUnits must be at least 1")
    private Integer totalUnits;

    @NotNull(message = "basePrice is required")
    @Min(value = 1, message = "basePrice must be positive")
    private Long basePrice;

    @NotNull(message = "minPrice is required")
    @Min(value = 1, message = "minPrice must be positive")
    private Long minPrice;

    @NotNull(message = "maxPrice is required")
    @Min(value = 1, message = "maxPrice must be positive")
    private Long maxPrice;

    @Builder.Default
    private Integer slotMinutes = 60;

    @Pattern(regexp = "FIXED_SLOT|METERED")
    @Builder.Default
    private String rentalMode = "FIXED_SLOT";

    @Min(1)
    private Long meteredHourlyRateVnd;

    private Integer meteredBillingIncrementMinutes;

    @Min(1)
    private Integer meteredMinimumBillableMinutes;

    @Valid
    private List<OperatingHoursWindow> operatingHours;

    @Builder.Default
    private Integer holdTtlSeconds = 600;

    @Min(0)
    @Max(100)
    @Builder.Default
    private Short depositPercent = 0;

    private UUID cancellationPolicyId;

    @Min(5)
    @Max(120)
    @Builder.Default
    private Integer noshowGraceMinutes = 15;

    @Builder.Default
    private String timezone = "Asia/Ho_Chi_Minh";

    @Builder.Default
    @Pattern(regexp = "QR_STAFF|PIN_COUNTER|QR_AND_PIN|MANUAL")
    private String checkinMode = "QR_STAFF";

    @Pattern(regexp = "AT_VENUE|ONLINE_OPTIONAL|ONLINE_REQUIRED|FULL_PREPAY|DIRECT_OPTIONAL")
    @Builder.Default
    private String balancePaymentMode = "AT_VENUE";

    @Min(1)
    @Max(62)
    @Builder.Default
    private Integer maxAdvanceDays = 3;

    @Builder.Default
    private Boolean allowNextMonthBooking = false;

    @Min(1)
    @Max(8)
    @Builder.Default
    private Integer maxDurationHours = 5;

    @Size(max = 4000)
    private String description;

    @Valid
    private CourtSpecsDto specs;
}
