package com.yieldengine.record.marketplace;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import lombok.Builder;

@Builder
public record UpdateCourtUnitRequest(
        @Size(min = 1, max = 20) String unitNumber,
        @Pattern(regexp = "ACTIVE|MAINTENANCE|RETIRED", message = "Trạng thái sân phải là ACTIVE, MAINTENANCE hoặc RETIRED.") String status,
        Boolean reassignActiveOrders
) {
    public UpdateCourtUnitRequest(String unitNumber, String status) {
        this(unitNumber, status, null);
    }
}

