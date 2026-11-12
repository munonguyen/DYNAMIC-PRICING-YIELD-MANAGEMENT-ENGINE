package com.yieldengine.record.finance;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

/**
 * Request payload for personal CCCD identity KYC submission.
 */
public record SubmitPersonalIdentityKycRequest(
        @NotBlank @Size(min = 4, max = 160) String fullName,
        @NotBlank @Size(min = 9, max = 20) String cccdNumber,
        @NotNull LocalDate dateOfBirth,
        @Size(max = 20) String gender,
        @NotBlank @Size(min = 4, max = 300) String permanentAddress,
        @Size(max = 500) String verificationNote
) {}

