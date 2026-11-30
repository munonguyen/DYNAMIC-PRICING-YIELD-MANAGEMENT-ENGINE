package com.yieldengine.record.finance;

import lombok.Builder;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Masked personal identity KYC record viewed by owner or MODERATOR/ADMIN reviewers.
 */
@Builder
public record PersonalIdentityKycDto(
        UUID id,
        String submissionCode,
        UUID userId,
        String username,
        String fullName,
        String maskedCccdNumber,
        LocalDate dateOfBirth,
        String gender,
        String permanentAddress,
        String verificationNote,
        List<String> riskFlags,
        String status,
        String reviewNote,
        Instant verifiedAt,
        Instant createdAt
) {}

