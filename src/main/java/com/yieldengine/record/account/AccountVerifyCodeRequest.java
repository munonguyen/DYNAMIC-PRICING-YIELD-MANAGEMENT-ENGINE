package com.yieldengine.record.account;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.util.UUID;

/**
 * Request to verify a 6-digit OTP against an issued challenge.
 */
public record AccountVerifyCodeRequest(
        @NotNull(message = "Thiếu mã phiên xác thực.")
        UUID challengeId,
        @NotBlank(message = "Vui lòng nhập mã OTP.")
        @Pattern(regexp = "\\d{6}", message = "Mã OTP gồm đúng 6 chữ số.")
        String otpCode
) {
}

