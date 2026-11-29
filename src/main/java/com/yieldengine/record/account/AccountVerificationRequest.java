package com.yieldengine.record.account;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/**
 * Request to issue an OTP verification challenge for EMAIL or PHONE.
 */
public record AccountVerificationRequest(
        @NotBlank(message = "Kênh xác thực không được để trống.")
        @Pattern(regexp = "EMAIL|PHONE", message = "Kênh xác thực phải là EMAIL hoặc PHONE.")
        String channel,
        String targetValue
) {
}

