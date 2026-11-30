package com.yieldengine.repository.custom;

import com.yieldengine.record.finance.PersonalIdentityKycDto;
import com.yieldengine.record.finance.TenantBankKycRequestDto;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BankAndIdentityKycRepositoryCustom {

    long countPendingBankKycForTenant(UUID tenantId);

    void insertBankKycRequest(
            UUID id,
            String requestCode,
            UUID tenantId,
            UUID submittedBy,
            String bankCode,
            String bankName,
            String bankAccountNumber,
            String bankAccountHolder,
            String branchName,
            String representativeCccd,
            String representativeName,
            String taxCode,
            String proofNote,
            int holderMatchScore,
            String autoCheckFlagsJson
    );

    List<TenantBankKycRequestDto> findBankKycRequestsByTenant(UUID tenantId, int limit);

    Optional<BankDecisionTarget> findBankKycDecisionTarget(UUID requestId);

    void updateBankKycDecision(UUID requestId, String status, UUID reviewedBy, String reviewNote);

    Optional<TenantBankKycRequestDto> findBankKycRequestById(UUID id);

    long countPendingIdentityKycForUser(UUID userId);

    void insertPersonalIdentityKyc(
            UUID id,
            String submissionCode,
            UUID userId,
            String fullName,
            String cccdNumber,
            LocalDate dateOfBirth,
            String gender,
            String permanentAddress,
            String verificationNote,
            String riskFlagsJson
    );

    List<PersonalIdentityKycDto> findPersonalIdentityKycByUser(UUID userId, int limit);

    Optional<IdentityDecisionTarget> findIdentityKycDecisionTarget(UUID submissionId);

    void updateIdentityKycDecision(UUID submissionId, String status, UUID verifiedBy, String reviewNote);

    Optional<PersonalIdentityKycDto> findIdentityKycById(UUID id);

    long countPendingBankKycAll();

    long countPendingIdentityKycAll();

    long countPendingLessorApplications();

    List<TenantBankKycRequestDto> findAllBankKycRequests(int limit);

    List<PersonalIdentityKycDto> findAllIdentityKycSubmissions(int limit);

    record BankDecisionTarget(
            UUID id,
            UUID tenantId,
            UUID submittedBy,
            String bankCode,
            String bankName,
            String bankAccountNumber,
            String bankAccountHolder,
            String status,
            String requestCode
    ) {}

    record IdentityDecisionTarget(
            UUID id,
            UUID userId,
            String submissionCode,
            String status
    ) {}
}

