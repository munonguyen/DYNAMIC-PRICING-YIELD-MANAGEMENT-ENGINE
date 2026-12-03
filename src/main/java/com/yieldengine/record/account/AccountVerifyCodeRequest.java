package com.yieldengine.record.account;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;

import java.util.UUID;

/**
 * Request to verify a 6-digit OTP against an issued challenge.
 */
public record AccountVerifyCodeRequest(
        @NotNull(message = "{validation.account.challenge_id_required}")
        UUID challengeId,
        @NotBlank(message = "{validation.account.otp_required}")
        @Pattern(regexp = "\\d{6}", message = "{validation.account.otp_format}")
        String otpCode
) {
}

