package com.yieldengine.service.worker;

import com.yieldengine.entity.VnPayTransaction;
import com.yieldengine.record.account.NotificationCommand;
import com.yieldengine.record.finance.ReconciliationReportResponse;
import com.yieldengine.repository.PaymentRepository;
import com.yieldengine.repository.UserRoleRepository;
import com.yieldengine.repository.VietQrBankTransferRepository;
import com.yieldengine.repository.VnPayTransactionRepository;
import com.yieldengine.service.AuditLogService;
import com.yieldengine.service.FinanceLedgerService;
import com.yieldengine.service.UserNotificationService;
import com.yieldengine.service.VnPayPaymentService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Automated payment and ledger reconciliation worker:
 * 1. Polls stuck PENDING VNPAY transactions via signed QueryDR API to catch missed IPN callbacks.
 * 2. Verifies double-entry ledger balance and pending REVIEW_REQUIRED items daily, notifying ACCOUNTANT/ADMIN.
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "pricing.reconciliation.enabled", havingValue = "true", matchIfMissing = true)
@RequiredArgsConstructor
public class PaymentAndLedgerReconciliationScheduler {

    private static final int PENDING_BATCH_SIZE = 50;
    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final VnPayTransactionRepository vnPayTransactionRepository;
    private final VnPayPaymentService vnPayPaymentService;
    private final PaymentRepository paymentRepository;
    private final VietQrBankTransferRepository vietQrBankTransferRepository;
    private final FinanceLedgerService financeLedgerService;
    private final UserRoleRepository userRoleRepository;
    private final UserNotificationService userNotificationService;
    private final AuditLogService auditLogService;

    @Value("${pricing.reconciliation.pending-age-minutes:5}")
    private int pendingAgeMinutes = 5;

    @Scheduled(fixedDelayString = "${pricing.reconciliation.pending-poll-ms:180000}", initialDelayString = "90000")
    public int reconcileStuckPendingVnPay() {
        if (!vnPayPaymentService.isMerchantApiConfigured()) {
            return 0;
        }
        Instant now = Instant.now();
        int ageMinutes = Math.max(1, pendingAgeMinutes);
        Instant createdBefore = now.minus(Duration.ofMinutes(ageMinutes));
        Instant retryBefore = now.minus(Duration.ofMinutes(Math.max(2, ageMinutes - 1)));

        List<VnPayTransaction> stuck = vnPayTransactionRepository.findStuckPendingForQueryDr(
                createdBefore, retryBefore, PageRequest.of(0, PENDING_BATCH_SIZE)
        );
        if (stuck.isEmpty()) {
            return 0;
        }

        int resolvedCount = 0;
        for (VnPayTransaction txn : stuck) {
            try {
                String outcome = vnPayPaymentService.reconcilePendingTransaction(txn.getTxnRef());
                if (outcome.startsWith("RECONCILED_")) {
                    resolvedCount++;
                }
            } catch (Exception ex) {
                log.warn("Auto QueryDR reconciliation failed for txnRef={}: {}", txn.getTxnRef(), ex.getMessage());
            }
        }
        if (resolvedCount > 0) {
            log.info("Auto-reconciled {} stuck PENDING VNPAY transactions out of {} checked", resolvedCount, stuck.size());
        }
        return resolvedCount;
    }

    @Scheduled(cron = "${pricing.reconciliation.ledger-cron:0 15 2 * * *}", zone = "Asia/Ho_Chi_Minh")
    public ReconciliationCheckSummary runDailyLedgerReconciliation() {
        Instant now = Instant.now();
        ReconciliationReportResponse report = financeLedgerService.reconcile(null, null, now);
        long pendingReviewPayments = paymentRepository.countByStatus("REVIEW_REQUIRED");
        long pendingReviewVietQr = vietQrBankTransferRepository.countByStatus("REVIEW_REQUIRED");
        boolean balanced = report.doubleEntryBalanced();
        long totalReviewItems = pendingReviewPayments + pendingReviewVietQr;

        if (!balanced || totalReviewItems > 0) {
            notifyFinanceReviewers(balanced, pendingReviewPayments, pendingReviewVietQr, report, now);
        }

        auditLogService.record(
                null,
                "SYSTEM",
                null,
                "AUTO_RECONCILIATION_CHECK",
                "LEDGER",
                LocalDate.now(VN_ZONE).toString(),
                Map.of(
                        "doubleEntryBalanced", balanced,
                        "pendingReviewPayments", pendingReviewPayments,
                        "pendingReviewVietQr", pendingReviewVietQr,
                        "gatewayDebits", report.totalGatewayDebits(),
                        "escrowCredits", report.totalEscrowCredits()
                )
        );
        return new ReconciliationCheckSummary(balanced, pendingReviewPayments, pendingReviewVietQr);
    }

    private void notifyFinanceReviewers(
            boolean balanced,
            long pendingReviewPayments,
            long pendingReviewVietQr,
            ReconciliationReportResponse report,
            Instant now
    ) {
        List<UUID> recipients = userRoleRepository.findActiveUserIdsByRoleCodes(List.of("ACCOUNTANT", "ADMIN"));
        if (recipients.isEmpty()) {
            return;
        }
        LocalDate today = now.atZone(VN_ZONE).toLocalDate();
        String titleVi = balanced
                ? "Có giao dịch cần kế toán đối soát thủ công"
                : "Cảnh báo khẩn: Sổ cái kế toán kép chưa cân bằng";
        String titleEn = balanced
                ? "Transactions pending manual accountant reconciliation"
                : "Urgent alert: Double-entry ledger is unbalanced";
        String bodyVi = String.format(
                "Kết quả đối soát tự động ngày %s: cân bằng sổ cái=%s, thanh toán REVIEW_REQUIRED=%d, VietQR chờ duyệt=%d (tổng thu cổng %dđ).",
                today, balanced ? "ĐẠT" : "LỆCH", pendingReviewPayments, pendingReviewVietQr, report.totalGatewayDebits()
        );
        String bodyEn = String.format(
                "Automated reconciliation on %s: ledger balanced=%s, payments REVIEW_REQUIRED=%d, pending VietQR reviews=%d (total gateway debits %d VND).",
                today, balanced, pendingReviewPayments, pendingReviewVietQr, report.totalGatewayDebits()
        );
        String dedupeKey = "auto-recon:" + today + ":" + balanced + ":" + pendingReviewPayments + ":" + pendingReviewVietQr;

        for (UUID recipientId : recipients) {
            userNotificationService.notify(NotificationCommand.builder()
                    .userId(recipientId)
                    .roleScope("ACCOUNTANT")
                    .category("RECONCILIATION_ALERT")
                    .priority("URGENT")
                    .titleVi(titleVi)
                    .titleEn(titleEn)
                    .bodyVi(bodyVi)
                    .bodyEn(bodyEn)
                    .targetPage("governance")
                    .targetTab("AUDIT_TRAIL")
                    .entityType("LEDGER")
                    .entityId(today.toString())
                    .dedupeKey(dedupeKey)
                    .forceAlways(true)
                    .build());
        }
    }

    public record ReconciliationCheckSummary(
            boolean doubleEntryBalanced,
            long pendingReviewPayments,
            long pendingReviewVietQr
    ) {}
}

