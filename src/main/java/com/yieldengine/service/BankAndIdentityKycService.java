package com.yieldengine.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.entity.Tenant;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.finance.ModerationKycOverviewDto;
import com.yieldengine.record.finance.PersonalIdentityKycDto;
import com.yieldengine.record.finance.SubmitPersonalIdentityKycRequest;
import com.yieldengine.record.finance.SubmitTenantBankKycRequest;
import com.yieldengine.record.finance.TenantBankKycRequestDto;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.TenantRepository;
import com.yieldengine.repository.custom.BankAndIdentityKycRepositoryCustom;
import com.yieldengine.validate.BankKycValidator;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * Handles Lessor Bank Setting & Verification (KYC) and Personal Identity CCCD KYC,
 * verified by MODERATOR (Community Moderator & Identity/Bank KYC) or ADMIN.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class BankAndIdentityKycService {

    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final BankAndIdentityKycRepositoryCustom kycRepository;
    private final TenantRepository tenantRepository;
    private final ObjectMapper objectMapper;
    private final BankKycValidator validator;
    private final UserNotificationService userNotificationService;
    private final AuditLogService auditLogService;
    private final RealtimeEventBridge realtimeBridge;

    @Transactional
    public TenantBankKycRequestDto submitTenantBankKycRequest(
            UUID tenantId,
            SubmitTenantBankKycRequest req,
            SessionPrincipal actor
    ) {
        Tenant tenant = tenantRepository.findById(tenantId)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("auth.venue_not_found", tenantId)));

        if (kycRepository.countPendingBankKycForTenant(tenantId) > 0) {
            throw new BusinessConflictException(
                    "BANK_KYC_ALREADY_PENDING",
                    Messages.get("kyc.bank_already_pending")
            );
        }

        BankKycValidator.BankCheckAssessment assessment = validator.validateAndAssessBankRequest(
                req,
                tenant.getLegalEntityName() != null ? tenant.getLegalEntityName() : tenant.getName(),
                tenant.getTaxCode()
        );

        UUID reqId = UUID.randomUUID();
        String code = "BANK-" + LocalDate.now(VN_ZONE).format(DateTimeFormatter.ofPattern("yyyyMMdd"))
                + "-" + reqId.toString().substring(0, 6).toUpperCase(Locale.ROOT);
        String cleanAccount = req.bankAccountNumber().replaceAll("\\s+", "");

        kycRepository.insertBankKycRequest(
                reqId, code, tenantId, actor.userId(),
                assessment.normalizedBankCode(), assessment.resolvedBankName(),
                cleanAccount, assessment.normalizedHolder(), trimOrNull(req.branchName()),
                req.representativeCccd().trim(), req.representativeName().trim(),
                trimOrNull(req.taxCode()), trimOrNull(req.proofNote()),
                assessment.holderMatchScore(), toJson(assessment.flags())
        );

        auditLogService.record(
                actor.userId(), actor.primaryRoleCode(), tenantId,
                "TENANT_BANK_KYC_SUBMITTED", "TENANT_BANK_KYC", reqId.toString(),
                Map.of("requestCode", code, "bankCode", assessment.normalizedBankCode(), "score", assessment.holderMatchScore())
        );

        realtimeBridge.emitAfterCommit(
                "mod:queue_updated",
                List.of("role:MODERATOR"),
                Map.of("type", "BANK_KYC", "requestId", reqId)
        );
        log.info("Submitted tenant bank KYC request {} ({}) for tenant {} with matchScore={}",
                code, reqId, tenantId, assessment.holderMatchScore());
        return kycRepository.findBankKycRequestById(reqId).orElseThrow();
    }

    @Transactional(readOnly = true)
    public List<TenantBankKycRequestDto> listTenantBankKycRequests(UUID tenantId) {
        return kycRepository.findBankKycRequestsByTenant(tenantId, 20);
    }

    @Transactional
    public Map<String, Object> toggleDirectTransferMode(UUID tenantId, boolean enabled, SessionPrincipal actor) {
        Tenant tenant = tenantRepository.findById(tenantId)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("auth.venue_not_found", tenantId)));

        if (enabled) {
            throw new BusinessConflictException(
                    "DIRECT_TRANSFER_DISABLED_ESCROW_ONLY",
                    Messages.get("kyc.direct_transfer_disabled")
            );
        }
        tenant.setDirectTransferEnabled(false);
        tenantRepository.save(tenant);

        auditLogService.record(
                actor.userId(), actor.primaryRoleCode(), tenantId,
                "TENANT_DIRECT_TRANSFER_TOGGLED", "TENANT", tenantId.toString(),
                Map.of("directTransferEnabled", false)
        );
        return Map.of("tenantId", tenantId, "directTransferEnabled", false, "bankVerified", Boolean.TRUE.equals(tenant.getBankVerified()));
    }

    @Transactional
    public PersonalIdentityKycDto submitPersonalIdentityKyc(SubmitPersonalIdentityKycRequest req, SessionPrincipal actor) {
        if (kycRepository.countPendingIdentityKycForUser(actor.userId()) > 0) {
            throw new BusinessConflictException(Messages.get("kyc.identity_already_pending"));
        }

        List<String> flags = validator.validateAndAssessPersonalIdentity(req);
        UUID subId = UUID.randomUUID();
        String code = "KYC-USER-" + LocalDate.now(VN_ZONE).format(DateTimeFormatter.ofPattern("yyyyMMdd"))
                + "-" + subId.toString().substring(0, 6).toUpperCase(Locale.ROOT);

        kycRepository.insertPersonalIdentityKyc(
                subId, code, actor.userId(), req.fullName().trim(), req.cccdNumber().trim(),
                req.dateOfBirth(),
                req.gender() != null ? req.gender().trim().toUpperCase(Locale.ROOT) : "MALE",
                trimOrNull(req.permanentAddress()), trimOrNull(req.verificationNote()),
                toJson(flags)
        );

        realtimeBridge.emitAfterCommit(
                "mod:queue_updated",
                List.of("role:MODERATOR"),
                Map.of("type", "IDENTITY_KYC", "submissionId", subId)
        );
        return kycRepository.findIdentityKycById(subId).orElseThrow();
    }

    @Transactional(readOnly = true)
    public List<PersonalIdentityKycDto> listMyPersonalIdentityKyc(UUID userId) {
        return kycRepository.findPersonalIdentityKycByUser(userId, 10);
    }

    @Transactional(readOnly = true)
    public ModerationKycOverviewDto getModerationKycOverview() {
        return new ModerationKycOverviewDto(
                kycRepository.countPendingBankKycAll(),
                kycRepository.countPendingIdentityKycAll(),
                kycRepository.countPendingLessorApplications(),
                kycRepository.findAllBankKycRequests(60),
                kycRepository.findAllIdentityKycSubmissions(60)
        );
    }

    @Transactional
    public TenantBankKycRequestDto decideBankKycRequest(UUID requestId, String rawDecision, String note, SessionPrincipal modActor) {
        String action = rawDecision != null ? rawDecision.trim().toUpperCase(Locale.ROOT) : "";
        if (!Set.of("APPROVE", "APPROVED", "REJECT", "REJECTED").contains(action)) {
            throw new IllegalArgumentException(Messages.get("kyc.decision_approve_or_reject"));
        }
        boolean approve = action.startsWith("APPROV");

        var target = kycRepository.findBankKycDecisionTarget(requestId)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("kyc.bank_request_not_found")));
        if (!"PENDING_KYC_VERIFY".equals(target.status())) {
            throw new BusinessConflictException(Messages.get("kyc.bank_request_already_processed"));
        }

        UUID tenantId = target.tenantId();
        UUID submittedBy = target.submittedBy();
        String bankCode = target.bankCode();
        String bankName = target.bankName();
        String bankAcc = target.bankAccountNumber();
        String bankHolder = target.bankAccountHolder();
        String reqCode = target.requestCode();
        boolean hasCustomNote = note != null && !note.isBlank();
        String cleanNote = hasCustomNote ? note.trim()
                : Messages.get(approve ? "kyc.bank_default_approve_note" : "kyc.bank_default_reject_note");

        String nextStatus = approve ? "APPROVED" : "REJECTED";
        kycRepository.updateBankKycDecision(requestId, nextStatus, modActor.userId(), cleanNote);

        if (approve) {
            Tenant tenant = tenantRepository.findById(tenantId).orElseThrow();
            tenant.setBankCode(bankCode);
            tenant.setBankName(bankName);
            tenant.setBankAccountNumber(bankAcc);
            tenant.setBankAccountHolder(bankHolder);
            tenant.setBankVerified(true);
            tenant.setBankVerifiedBy(modActor.userId());
            tenant.setBankVerifiedAt(Instant.now());
            tenant.setDirectTransferEnabled(false);
            tenantRepository.saveAndFlush(tenant);
        }

        userNotificationService.recordNotification(
                submittedBy,
                "PAYMENT",
                Messages.vi(approve ? "notif.kyc.bank_approved.title" : "notif.kyc.bank_rejected.title", reqCode),
                Messages.en(approve ? "notif.kyc.bank_approved.title" : "notif.kyc.bank_rejected.title", reqCode),
                hasCustomNote ? cleanNote : Messages.vi(approve ? "kyc.bank_default_approve_note" : "kyc.bank_default_reject_note"),
                hasCustomNote ? cleanNote : Messages.en(approve ? "kyc.bank_default_approve_note" : "kyc.bank_default_reject_note"),
                null,
                "PAYMENTS",
                true
        );

        auditLogService.record(
                modActor.userId(), modActor.primaryRoleCode(), tenantId,
                "TENANT_BANK_KYC_REVIEWED", "TENANT_BANK_KYC", requestId.toString(),
                Map.of("decision", nextStatus, "requestCode", reqCode, "bankCode", bankCode)
        );

        log.info("Bank KYC request {} ({}) for tenant {} {} by moderator {}",
                reqCode, requestId, tenantId, nextStatus, modActor.userId());
        realtimeBridge.emitAfterCommit("mod:queue_updated", List.of("role:MODERATOR", "tenant:" + tenantId), Map.of("type", "BANK_KYC"));
        return kycRepository.findBankKycRequestById(requestId).orElseThrow();
    }

    @Transactional
    public PersonalIdentityKycDto decidePersonalIdentityKyc(UUID submissionId, String rawDecision, String note, SessionPrincipal modActor) {
        String action = rawDecision != null ? rawDecision.trim().toUpperCase(Locale.ROOT) : "";
        boolean approve = "APPROVE".equals(action) || "VERIFIED".equals(action) || "APPROVED".equals(action);
        if (!approve && !"REJECT".equals(action) && !"REJECTED".equals(action)) {
            throw new IllegalArgumentException(Messages.get("kyc.decision_verified_or_reject"));
        }

        var target = kycRepository.findIdentityKycDecisionTarget(submissionId)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("kyc.identity_not_found")));
        if (!"PENDING_KYC_VERIFY".equals(target.status())) {
            throw new BusinessConflictException(Messages.get("kyc.identity_already_processed"));
        }

        UUID userId = target.userId();
        String code = target.submissionCode();
        String nextStatus = approve ? "VERIFIED" : "REJECTED";
        boolean hasCustomNote = note != null && !note.isBlank();
        String cleanNote = hasCustomNote ? note.trim()
                : Messages.get(approve ? "kyc.identity_default_approve_note" : "kyc.identity_default_reject_note");

        kycRepository.updateIdentityKycDecision(submissionId, nextStatus, modActor.userId(), cleanNote);

        userNotificationService.recordNotification(
                userId,
                "ACCOUNT_VERIFY",
                Messages.vi(approve ? "notif.kyc.identity_approved.title" : "notif.kyc.identity_rejected.title", code),
                Messages.en(approve ? "notif.kyc.identity_approved.title" : "notif.kyc.identity_rejected.title", code),
                hasCustomNote ? cleanNote : Messages.vi(approve ? "kyc.identity_default_approve_note" : "kyc.identity_default_reject_note"),
                hasCustomNote ? cleanNote : Messages.en(approve ? "kyc.identity_default_approve_note" : "kyc.identity_default_reject_note"),
                null,
                "PROFILE",
                true
        );

        auditLogService.record(
                modActor.userId(), modActor.primaryRoleCode(), null,
                "USER_IDENTITY_KYC_REVIEWED", "USER_IDENTITY_KYC", submissionId.toString(),
                Map.of("decision", nextStatus, "submissionCode", code)
        );
        return kycRepository.findIdentityKycById(submissionId).orElseThrow();
    }

    private static String trimOrNull(String s) {
        if (s == null) return null;
        String t = s.trim();
        return t.isEmpty() ? null : t;
    }

    private String toJson(List<String> list) {
        try {
            return objectMapper.writeValueAsString(list == null ? List.of() : list);
        } catch (Exception ex) {
            return "[]";
        }
    }
}

