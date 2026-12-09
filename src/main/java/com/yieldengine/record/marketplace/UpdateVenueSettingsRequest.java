package com.yieldengine.record.marketplace;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Pattern;

import java.math.BigDecimal;
import java.util.List;

public record UpdateVenueSettingsRequest(
        String name,
        String address,
        String phone,
        @DecimalMin("-90.0") @DecimalMax("90.0") BigDecimal latitude,
        @DecimalMin("-180.0") @DecimalMax("180.0") BigDecimal longitude,
        @Pattern(regexp = "QR_STAFF|PIN_COUNTER|QR_AND_PIN|MANUAL") String checkinMode,
        Boolean isStaffChatEnabled,
        List<String> acceptedPaymentProviders
) {
    public UpdateVenueSettingsRequest(
            String name,
            String address,
            String phone,
            BigDecimal latitude,
            BigDecimal longitude,
            String checkinMode,
            Boolean isStaffChatEnabled
    ) {
        this(name, address, phone, latitude, longitude, checkinMode, isStaffChatEnabled, null);
    }
}
