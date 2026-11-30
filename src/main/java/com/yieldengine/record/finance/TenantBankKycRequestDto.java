package com.yieldengine.record.finance;

import lombok.Builder;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Bank KYC submission snapshot reviewed by MODERATOR/ADMIN with automated name-match flags.
 */
@Builder
public record TenantBankKycRequestDto(
        UUID id,
        String requestCode,
        UUID tenantId,
        String tenantName,
        UUID submittedBy,
        String submittedByName,
        String bankCode,
        String bankName,
        String bankAccountNumber,
        String maskedBankAccountNumber,
        String bankAccountHolder,
        String branchName,
        String maskedRepresentativeCccd,
        String representativeName,
        String taxCode,
        String proofNote,
        int holderMatchScore,
        List<String> autoCheckFlags,
        String status,
        String reviewNote,
        Instant reviewedAt,
        Instant createdAt
) {}

