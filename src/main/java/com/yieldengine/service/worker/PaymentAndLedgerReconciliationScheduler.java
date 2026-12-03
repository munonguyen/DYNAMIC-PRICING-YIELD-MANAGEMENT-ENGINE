package com.yieldengine.service.worker;

import com.yieldengine.i18n.Messages;
import com.yieldengine.record.account.NotificationCommand;
import com.yieldengine.record.finance.ReconciliationReportResponse;
import com.yieldengine.repository.PaymentRepository;
import com.yieldengine.repository.PayOsPaymentRepository;
import com.yieldengine.repository.LegacyPaymentHistoryRepository;
import com.yieldengine.repository.UserRoleRepository;
import com.yieldengine.service.AuditLogService;
import com.yieldengine.service.FinanceLedgerService;
import com.yieldengine.service.UserNotificationService;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Automated payment and ledger reconciliation worker:
 * Verifies the ledger and unresolved payOS/historical review items. It never calls a retired gateway.
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "pricing.reconciliation.enabled", havingValue = "true", matchIfMissing = true)
@RequiredArgsConstructor
public class PaymentAndLedgerReconciliationScheduler {

    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final PaymentRepository paymentRepository;
    private final PayOsPaymentRepository payOsPayments;
    private final LegacyPaymentHistoryRepository legacyHistory;
    private final FinanceLedgerService financeLedgerService;
    private final UserRoleRepository userRoleRepository;
    private final UserNotificationService userNotificationService;
    private final AuditLogService auditLogService;

    @Scheduled(cron = "${pricing.reconciliation.ledger-cron:0 15 2 * * *}", zone = "Asia/Ho_Chi_Minh")
    public ReconciliationCheckSummary runDailyLedgerReconciliation() {
        Instant now = Instant.now();
        ReconciliationReportResponse report = financeLedgerService.reconcile(null, null, now);
        long pendingReviewPayments = paymentRepository.countByStatus("REVIEW_REQUIRED");
        long pendingReviewGatewayEvents = payOsPayments.pendingReviewCount() + legacyHistory.pendingBankReviewCount();
        boolean balanced = report.doubleEntryBalanced();
        long totalReviewItems = pendingReviewPayments + pendingReviewGatewayEvents;

        if (!balanced || totalReviewItems > 0) {
            notifyFinanceReviewers(balanced, pendingReviewPayments, pendingReviewGatewayEvents, report, now);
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
                        "pendingReviewGatewayEvents", pendingReviewGatewayEvents,
                        "gatewayDebits", report.totalGatewayDebits(),
                        "escrowCredits", report.totalEscrowCredits()
                )
        );
        return new ReconciliationCheckSummary(balanced, pendingReviewPayments, pendingReviewGatewayEvents);
    }

    private void notifyFinanceReviewers(
            boolean balanced,
            long pendingReviewPayments,
            long pendingReviewGatewayEvents,
            ReconciliationReportResponse report,
            Instant now
    ) {
        List<UUID> recipients = userRoleRepository.findActiveUserIdsByRoleCodes(List.of("ACCOUNTANT", "ADMIN"));
        if (recipients.isEmpty()) {
            return;
        }
        LocalDate today = now.atZone(VN_ZONE).toLocalDate();
        String titleVi = balanced
                ? Messages.vi("recon.alert.title.manual_review")
                : Messages.vi("recon.alert.title.unbalanced");
        String titleEn = balanced
                ? Messages.en("recon.alert.title.manual_review")
                : Messages.en("recon.alert.title.unbalanced");
        String bodyVi = Messages.vi(
                "recon.alert.body",
                today,
                Messages.vi(balanced ? "recon.status.ok" : "recon.status.mismatch"),
                pendingReviewPayments,
                pendingReviewGatewayEvents,
                report.totalGatewayDebits()
        );
        String bodyEn = Messages.en(
                "recon.alert.body",
                today,
                balanced,
                pendingReviewPayments,
                pendingReviewGatewayEvents,
                report.totalGatewayDebits()
        );
        String dedupeKey = "auto-recon:" + today + ":" + balanced + ":" + pendingReviewPayments + ":" + pendingReviewGatewayEvents;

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
            long pendingReviewGatewayEvents
    ) {}
}

