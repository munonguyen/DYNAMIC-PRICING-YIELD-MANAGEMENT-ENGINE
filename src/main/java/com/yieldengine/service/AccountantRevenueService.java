package com.yieldengine.service;

import com.yieldengine.id.UuidV7;

import com.yieldengine.exception.ErrorCode;
import com.yieldengine.builder.FinanceAndRevenueBuilder;
import com.yieldengine.builder.RevenueReportAccumulator;
import com.yieldengine.entity.Booking;
import com.yieldengine.entity.LedgerJournal;
import com.yieldengine.entity.Tenant;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.record.finance.*;
import com.yieldengine.record.finance.PlatformRevenueReportResponse.*;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.BookingRepository;
import com.yieldengine.repository.TenantRepository;
import com.yieldengine.repository.custom.AccountantRevenueRepositoryCustom;
import com.yieldengine.repository.custom.AccountantRevenueRepositoryCustom.*;
import com.yieldengine.utils.CommonTextAndPageUtils;
import com.yieldengine.utils.MoneyMathUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
@RequiredArgsConstructor
public class AccountantRevenueService {

    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final Instant MIN_REPORT_INSTANT = Instant.parse("2020-01-01T00:00:00Z");

    private final com.yieldengine.repository.PartnerSettlementRepository settlements;
    private final AccountantRevenueRepositoryCustom accountantRevenueRepository;
    private final FinanceLedgerService financeLedgerService;
    private final TenantRepository tenantRepository;
    private final BookingRepository bookingRepository;
    private final AuditLogService auditLogService;
    private final UserNotificationService userNotificationService;
    private final BankAndIdentityKycService bankAndIdentityKycService;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PlatformRevenueReportResponse buildRevenueReport(UUID tenantId, Instant from, Instant to) {
        long startedNs = System.nanoTime();
        Instant effectiveFrom = from != null ? from : MIN_REPORT_INSTANT;
        Instant effectiveTo = to != null ? to : Instant.now().plusSeconds(365L * 86400L);

        ReconciliationReportResponse recon = financeLedgerService.reconcile(tenantId, from, to);
        RevenueReportAccumulator accumulator = new RevenueReportAccumulator(
                loadTenantDisbursements(tenantId, effectiveFrom, effectiveTo));
        accumulator.seedPartners(accountantRevenueRepository.findPartnerSeeds(tenantId));
        accountantRevenueRepository.findRevenueOrderCalcInputs(tenantId, effectiveFrom, effectiveTo)
                .forEach(accumulator::accept);
        accumulator.acceptCashflows(accountantRevenueRepository.findDailyCashflows(tenantId, effectiveFrom, effectiveTo));

        return accumulator.buildReport(
                tenantId,
                effectiveFrom,
                effectiveTo,
                recon,
                loadGatewayBreakdown(tenantId, effectiveFrom, effectiveTo),
                loadPendingPayoutRequests(tenantId),
                loadPartnerSettlementHistory(tenantId, effectiveFrom, effectiveTo),
                loadVatInvoiceRecords(tenantId, effectiveFrom, effectiveTo),
                startedNs);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public CommissionAuditResponse buildCommissionAudit(UUID tenantId, Instant from, Instant to, int page, int size) {
        if (page < 0 || size < 1 || size > 200) {
            throw new IllegalArgumentException("Audit pagination must use page >= 0 and size between 1 and 200.");
        }
        Instant effectiveFrom = from != null ? from : MIN_REPORT_INSTANT;
        Instant effectiveTo = to != null ? to : Instant.now();
        if (effectiveFrom.isAfter(effectiveTo)) {
            throw new IllegalArgumentException("Audit start time must be earlier than or equal to end time.");
        }
        int offset;
        try {
            offset = Math.multiplyExact(page, size);
        } catch (ArithmeticException overflow) {
            throw new IllegalArgumentException("Audit page is outside the supported range.");
        }

        CommissionAuditTotals totals = accountantRevenueRepository.findCommissionAuditTotals(
                tenantId, effectiveFrom, effectiveTo);
        List<CommissionAuditResponse.Entry> entries = accountantRevenueRepository.findCommissionAuditEntries(
                tenantId, effectiveFrom, effectiveTo, size, offset);
        String note = "Ledger-only commission evidence. VAT, corporate income tax and any seller withholding are not calculated; tax treatment and invoice classification require approval for the legal entity and transaction model.";
        return new CommissionAuditResponse(
                tenantId, effectiveFrom, effectiveTo, totals.entryCount(), totals.journalCount(),
                totals.credits(), totals.debits(), Math.subtractExact(totals.credits(), totals.debits()),
                totals.unbalancedJournals(), page, size,
                (long) offset + entries.size() < totals.entryCount(),
                "NOT_CONFIGURED_REVIEW_REQUIRED", note, entries);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PartnerEscrowWalletResponse getTenantEscrowWallet(UUID tenantId) {
        Tenant tenant = tenantRepository.findById(tenantId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy cơ sở đối tác: " + tenantId));

        PlatformRevenueReportResponse report = buildRevenueReport(tenantId, null, null);
        PartnerSettlementRow snap = report.partnerSettlements().stream()
                .filter(p -> p.tenantId().equals(tenantId))
                .findFirst()
                .orElse(null);
        List<TenantBankKycRequestDto> bankRequests = bankAndIdentityKycService.listTenantBankKycRequests(tenantId);
        String resolvedBankCode = tenant.getBankCode() != null && !tenant.getBankCode().isBlank()
                ? tenant.getBankCode()
                : (snap != null && !snap.bankCode().isBlank() ? snap.bankCode() : "NAPAS");
        String resolvedBankName = tenant.getBankName() != null && !tenant.getBankName().isBlank() ? tenant.getBankName() : resolvedBankCode;
        String rawAcc = Objects.toString(tenant.getBankAccountNumber(), "");
        String resolvedMaskedAcc = !rawAcc.isBlank()
                ? CommonTextAndPageUtils.maskAccount(rawAcc)
                : (snap != null ? snap.bankAccountNumber() : "—");
        String resolvedHolder = tenant.getBankAccountHolder() != null && !tenant.getBankAccountHolder().isBlank()
                ? tenant.getBankAccountHolder()
                : (snap != null && !snap.bankAccountHolder().isBlank() ? snap.bankAccountHolder() : tenant.getName());

        var balance = settlements.balance(tenantId);
        return FinanceAndRevenueBuilder.partnerEscrowWallet(
                tenant,
                report,
                snap,
                resolvedBankCode,
                resolvedBankName,
                resolvedMaskedAcc,
                rawAcc,
                resolvedHolder,
                bankRequests
        ).toBuilder().withdrawableBalance(balance.available()).heldBalance(balance.held())
                .reservedBalance(balance.reserved()).commissionDebt(balance.debt()).build();
    }

    @Transactional
    public PartnerEscrowWalletResponse.PayoutRequestReceipt submitPartnerPayoutRequest(
            UUID tenantId,
            CreatePartnerPayoutRequest request,
            SessionPrincipal actor) {
        settlements.requireVerifiedBankAndLock(tenantId);
        Tenant tenant = tenantRepository.findById(tenantId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy cơ sở đối tác: " + tenantId));

        var wallet = settlements.balance(tenantId);
        if (wallet.available() <= 0) {
            throw new BusinessConflictException("Cơ sở hiện không còn số dư ký quỹ chờ tất toán.");
        }
        if (request.amount() > wallet.available()) {
            throw new BusinessConflictException(
                    "Số tiền yêu cầu giải ngân (" + request.amount() + "₫) vượt quá số dư khả dụng ("
                            + wallet.available() + "₫).");
        }

        UUID requestId = UuidV7.next();
        String requestCode = "REQ-" + LocalDate.now(VN_ZONE).format(DateTimeFormatter.ofPattern("yyyyMMdd"))
                + "-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT);
        String cleanNote = request.note() != null ? request.note().trim() : "";

        accountantRevenueRepository.insertPartnerPayoutRequest(
                requestId, requestCode, tenant.getId(), actor.userId(), request.amount(), cleanNote);

        auditLogService.record(
                actor.userId(),
                actor.primaryRoleCode(),
                tenant.getId(),
                "PARTNER_PAYOUT_REQUESTED",
                "TENANT",
                tenant.getId().toString(),
                Map.of(
                        "requestCode", requestCode,
                        "tenantName", tenant.getName(),
                        "requestedAmount", request.amount(),
                        "note", cleanNote));

        // Notify all Platform Accountants & Admins
        List<UUID> financeUsers = accountantRevenueRepository.findActiveFinanceUserIds();
        for (UUID uid : financeUsers) {
            userNotificationService.recordNotification(
                    uid,
                    "PAYMENT",
                    "Yêu cầu Giải ngân Ký quỹ — " + tenant.getName(),
                    "Chủ sân vừa gửi yêu cầu tất toán " + String.format("%,d₫", request.amount()) + " (Mã: "
                            + requestCode + ").",
                    null,
                    "PAYMENTS",
                    true);
        }

        return new PartnerEscrowWalletResponse.PayoutRequestReceipt(
                requestId, requestCode, tenant.getId(), request.amount(), "PENDING", Instant.now());
    }

    @Transactional
    public void rejectPayout(UUID id, String reason, SessionPrincipal actor) {
        UUID tenant = settlements.rejectPending(id);
        auditLogService.record(actor.userId(), actor.primaryRoleCode(), tenant, "PAYOUT_REQUEST_REJECTED",
                "PAYOUT_REQUEST", id.toString(), Map.of("reason", reason));
    }

    @Transactional
    public PartnerPayoutReceiptResponse recordPartnerPayout(RecordPartnerPayoutRequest request,
            SessionPrincipal actor) {
        // Serialize balance checks and replay lookup before examining mutable bank/balance state.
        settlements.lockTenant(request.tenantId());
        Tenant tenant = tenantRepository.findById(request.tenantId())
                .orElseThrow(
                        () -> new ResourceNotFoundException("Không tìm thấy đối tác chủ sân: " + request.tenantId()));

        String normalizedRef = request.bankTransferRef().trim().toUpperCase(Locale.ROOT);
        String periodLabel = request.settlementPeriodLabel() != null && !request.settlementPeriodLabel().isBlank()
                ? request.settlementPeriodLabel().trim()
                : "Quyết toán kỳ hiện tại";
        String note = request.note() != null ? request.note().trim() : "";
        String idemKey = "PARTNER_PAYOUT:" + tenant.getId() + ":" + normalizedRef;
        var recorded = settlements.findRecordedPayout(tenant.getId(), idemKey);
        if (recorded.isPresent()) {
            var existing = recorded.get();
            if (existing.receipt().disbursedAmount() != request.amount()
                    || !existing.receipt().settlementPeriodLabel().equals(periodLabel)
                    || !Objects.equals(existing.note(), note)
                    || !Objects.equals(existing.requestId(), request.requestId())) {
                throw new BusinessConflictException("Tham chiếu ngân hàng đã được ghi nhận với nội dung khác.");
            }
            return existing.receipt();
        }
        if (settlements.hasPayoutJournal(tenant.getId(), idemKey)) {
            throw new BusinessConflictException("Bút toán chi trả thiếu biên nhận; cần đối soát trước khi tiếp tục.");
        }
        settlements.requireVerifiedBankAndLock(tenant.getId());

        PlatformRevenueReportResponse currentReport = buildRevenueReport(tenant.getId(), null, null);
        PartnerSettlementRow partnerSnap = currentReport.partnerSettlements().stream()
                .filter(p -> p.tenantId().equals(tenant.getId()))
                .findFirst()
                .orElse(null);

        var balance = settlements.balance(tenant.getId());
        long reservedForRequest = settlements.reservedFor(tenant.getId(), request.requestId(), request.amount());
        long maxPayable = Math.max(0, balance.net() - balance.reserved() + reservedForRequest);

        if (maxPayable <= 0) {
            throw new BusinessConflictException("Đối tác này không còn số dư công nợ chờ giải ngân.");
        }
        if (request.amount() > maxPayable) {
            throw new BusinessConflictException(
                    "Số tiền giải ngân (" + request.amount() + "₫) vượt quá số dư công nợ thực tế phải trả đối tác ("
                            + maxPayable + "₫).");
        }

        String desc = "Partner settlement payout [" + normalizedRef + "] - " + periodLabel
                + (note.isBlank() ? "" : " (" + note + ")");

        LedgerJournal journal = financeLedgerService.postBalancedJournal(
                idemKey,
                tenant.getId(),
                null,
                null,
                "MANUAL_ADJUSTMENT",
                desc.length() > 250 ? desc.substring(0, 250) : desc,
                List.of(
                        new JournalLeg("VENUE_PAYABLE", "ADJUSTMENT", "DEBIT", request.amount()),
                        new JournalLeg("GATEWAY_CLEARING", "ADJUSTMENT", "CREDIT", request.amount())));

        long remainingAfter = Math.max(0L, maxPayable - request.amount());
        String settlementCode = "STL-" + LocalDate.now(VN_ZONE).format(DateTimeFormatter.ofPattern("yyyyMMdd"))
                + "-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT);

        String bankCode = tenant.getBankCode() != null && !tenant.getBankCode().isBlank() ? tenant.getBankCode()
                : "NAPAS";
        String bankAcc = tenant.getBankAccountNumber() != null && !tenant.getBankAccountNumber().isBlank()
                ? tenant.getBankAccountNumber()
                : "—";
        String bankHolder = tenant.getBankAccountHolder() != null && !tenant.getBankAccountHolder().isBlank()
                ? tenant.getBankAccountHolder()
                : tenant.getName();

        UUID settlementId = UuidV7.next();
        try {
            accountantRevenueRepository.insertPartnerSettlement(
                    settlementId,
                    settlementCode,
                    tenant.getId(),
                    journal.getId(),
                    periodLabel,
                    partnerSnap != null ? partnerSnap.grossGmv() : currentReport.grossMerchandiseValue(),
                    partnerSnap != null ? partnerSnap.onlineEscrowCollected() : currentReport.onlineEscrowCollected(),
                    partnerSnap != null ? partnerSnap.realizedCommission() : currentReport.realizedPlatformRevenue(),
                    request.amount(),
                    remainingAfter,
                    bankCode,
                    bankAcc,
                    bankHolder,
                    normalizedRef,
                    note,
                    actor.userId());
        } catch (DataIntegrityViolationException ex) {
            throw new BusinessConflictException(
                    "Mã Ủy nhiệm chi / Tham chiếu ngân hàng đã tồn tại trong sổ quyết toán: " + normalizedRef);
        }

        // Resolve any open payout requests from this Lessor
        if (request.requestId() != null) {
            accountantRevenueRepository.resolvePendingPayoutRequest(settlementId, tenant.getId(), request.requestId());
        }

        // Notify Venue Managers of this Tenant
        List<UUID> managerUsers = accountantRevenueRepository.findActiveTenantManagerUserIds(tenant.getId());
        for (UUID mgrId : managerUsers) {
            userNotificationService.recordNotification(
                    mgrId,
                    "PAYMENT",
                    "Đã giải ngân Ký quỹ — " + String.format("%,d₫", request.amount()),
                    "Kế toán Sàn đã lập UNC " + normalizedRef + " chuyển khoản về " + bankCode + " (" + periodLabel
                            + ").",
                    null,
                    "PAYMENTS",
                    true);
        }

        auditLogService.record(
                actor.userId(),
                actor.primaryRoleCode(),
                tenant.getId(),
                "PARTNER_SETTLEMENT_DISBURSED",
                "TENANT",
                tenant.getId().toString(),
                Map.of(
                        "settlementCode", settlementCode,
                        "tenantName", tenant.getName(),
                        "disbursedAmount", request.amount(),
                        "bankTransferRef", normalizedRef,
                        "settlementPeriod", periodLabel,
                        "journalId", journal.getId().toString(),
                        "note", note));

        return settlements.findRecordedPayout(tenant.getId(), idemKey).orElseThrow().receipt();
    }

    @Transactional
    public Map<String, Object> issueVatInvoice(UUID bookingId, IssueVatInvoiceRequest request, SessionPrincipal actor) {
        throw new BusinessConflictException(ErrorCode.TAX_TREATMENT_NOT_CONFIGURED);
    }

    private Map<UUID, TenantDisbursementAggregate> loadTenantDisbursements(UUID tenantId, Instant from, Instant to) {
        return accountantRevenueRepository.findTenantDisbursements(tenantId, from, to);
    }

    private List<PartnerPayoutRequestRow> loadPendingPayoutRequests(UUID tenantId) {
        return accountantRevenueRepository.findPendingPayoutRequests(tenantId).stream()
                .map(FinanceAndRevenueBuilder::partnerPayoutRequestRow)
                .toList();
    }

    private List<PartnerSettlementHistoryRow> loadPartnerSettlementHistory(UUID tenantId, Instant from, Instant to) {
        return accountantRevenueRepository.findPartnerSettlementHistory(tenantId, from, to).stream()
                .map(row -> FinanceAndRevenueBuilder.partnerSettlementHistoryRow(
                        row, CommonTextAndPageUtils.maskAccount(row.bankAccountNumber())))
                .toList();
    }

    private List<VatInvoiceRecordRow> loadVatInvoiceRecords(UUID tenantId, Instant from, Instant to) {
        return accountantRevenueRepository.findVatInvoiceRecords(tenantId, from, to).stream()
                .map(FinanceAndRevenueBuilder::vatInvoiceRecordRow)
                .toList();
    }

    private List<GatewayRevenueRow> loadGatewayBreakdown(UUID tenantId, Instant from, Instant to) {
        List<GatewayAggregateRow> raw = accountantRevenueRepository.findGatewayBreakdown(tenantId, from, to);
        long grandCollected = raw.stream().mapToLong(GatewayAggregateRow::collectedVol).sum();
        return raw.stream()
                .map(r -> FinanceAndRevenueBuilder.gatewayRevenueRow(r, grandCollected))
                .toList();
    }
}
