package com.yieldengine.record.finance;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Lessor request payload to register or update a bank account subject to
 * MODERATOR/ADMIN KYC verification.
 */
public record SubmitTenantBankKycRequest(
                @NotBlank @Size(max = 20) String bankCode,
                @Size(max = 100) String bankName,
                @NotBlank @Size(min = 6, max = 30) String bankAccountNumber,
                @NotBlank @Size(min = 4, max = 160) String bankAccountHolder,
                @Size(max = 160) String branchName,
                @NotBlank @Size(min = 9, max = 20) String representativeCccd,
                @NotBlank @Size(min = 4, max = 160) String representativeName,
                @Size(max = 30) String taxCode,
                @Size(max = 500) String proofNote) {
}
