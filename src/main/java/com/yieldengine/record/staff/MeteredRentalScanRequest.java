package com.yieldengine.record.staff;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record MeteredRentalScanRequest(
        @NotBlank @Size(max = 8192) String qrToken,
        @NotBlank @Size(max = 120) String idempotencyKey
) {
}
