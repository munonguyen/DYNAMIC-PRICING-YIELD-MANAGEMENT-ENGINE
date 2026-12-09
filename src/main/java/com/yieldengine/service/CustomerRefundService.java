package com.yieldengine.service;

import com.yieldengine.id.UuidV7;

import com.yieldengine.entity.Payment;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.record.pagination.PageResponse;
import com.yieldengine.record.pagination.PageWindow;
import com.yieldengine.record.refund.RefundRecords.*;
import com.yieldengine.repository.CustomerRefundRepository;
import com.yieldengine.repository.PaymentRepository;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.security.RbacGuard;

import jakarta.persistence.EntityManager;
import jakarta.persistence.LockModeType;

import lombok.RequiredArgsConstructor;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Records completed bank transfers attested by finance; never sends money or fabricates gateway
 * proof.
 */
@Service
@RequiredArgsConstructor
public class CustomerRefundService {
    private final CustomerRefundRepository refunds;
    private final ReservationRepository reservations;
    private final PaymentRepository payments;
    private final EntityManager entities;
    private final FinanceLedgerService ledger;
    private final AuditLogService audit;
    private final RbacGuard rbac;

    @Transactional(readOnly = true)
    public List<RefundObligation> list(UUID tenantId, boolean pendingOnly, int page, int size) {
        requireFinance();
        if (page < 0 || size < 1 || size > 200)
            throw new IllegalArgumentException("Invalid refund pagination.");
        try {
            return refunds.list(tenantId, pendingOnly, size, Math.multiplyExact(page, size));
        } catch (ArithmeticException overflow) {
            throw new IllegalArgumentException("Refund page is outside the supported range.");
        }
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<RefundObligation> page(
            UUID tenantId, boolean pendingOnly, String q, PageWindow window) {
        requireFinance();
        return refunds.page(tenantId, pendingOnly, q, window);
    }

    @Transactional(readOnly = true)
    public List<BankRefundReceipt> receipts(UUID obligationId) {
        requireFinance();
        refunds.reservationFor(obligationId)
                .orElseThrow(() -> new ResourceNotFoundException("Refund obligation not found."));
        return refunds.receipts(obligationId);
    }

    @Transactional
    public BankRefundReceipt record(UUID obligationId, RecordBankRefund submitted) {
        var actor = rbac.requirePlatformRole("ADMIN", "ACCOUNTANT");
        var request = normalized(submitted);
        UUID reservationId =
                refunds.reservationFor(obligationId)
                        .orElseThrow(
                                () ->
                                        new ResourceNotFoundException(
                                                "Refund obligation not found."));
        // Match booking/cancellation lock order; serialize partial refunds against one obligation.
        var reservation =
                reservations
                        .lockByReservationId(reservationId)
                        .orElseThrow(() -> new ResourceNotFoundException("Reservation not found."));
        Payment obligation =
                entities.find(Payment.class, obligationId, LockModeType.PESSIMISTIC_WRITE);
        entities.refresh(obligation, LockModeType.PESSIMISTIC_WRITE);
        var existing = refunds.byBankReference(request.bankCode(), request.transferReference());
        if (existing.isPresent()) {
            if (!sameReceipt(existing.get(), obligationId, request)) {
                throw new BusinessConflictException(
                        "Bank transfer reference already belongs to a different refund receipt.");
            }
            return existing.get();
        }
        var sagaCollection=refunds.sagaCollection(obligationId);
        if ((!List.of("CANCELLED", "NO_SHOW").contains(reservation.getStatus()) && sagaCollection.isEmpty()
                        && !refunds.hasApprovedComplaint(obligationId))
                || !"PENDING".equals(obligation.getStatus())) {
            throw new BusinessConflictException("Refund obligation is not pending.");
        }
        if (!refunds.matchesApprovedRecipient(
                obligationId,
                request.bankCode(),
                request.recipientAccount(),
                request.recipientName())) {
            throw new BusinessConflictException(
                    "Bank recipient differs from the approved complaint; reconcile the recipient"
                            + " before recording.");
        }
        long remaining = Math.min(obligation.getAmount()-refunds.paidForObligation(obligationId), refunds.outstanding(reservationId));
        if (request.amountVnd() <= 0 || request.amountVnd() > remaining) {
            throw new BusinessConflictException(
                    "Refund exceeds the outstanding customer obligation.");
        }
        Instant eligibleAt = sagaCollection.isPresent()?((java.sql.Timestamp)sagaCollection.get().get("verified_at")).toInstant():
                reservation.getCancelledAt() != null
                        ? reservation.getCancelledAt()
                        : reservation.getNoShowMarkedAt() != null
                                ? reservation.getNoShowMarkedAt()
                                : reservation.getCheckedInAt();
        if (eligibleAt == null
                || request.transferredAt().isBefore(eligibleAt)
                || request.transferredAt().isAfter(Instant.now())) {
            throw new IllegalArgumentException(
                    "Transfer time must follow the refund obligation and cannot be in the future.");
        }
        if (obligation.getRelatedPaymentId() == null) {
            throw new BusinessConflictException("Original verified collection is missing.");
        }
        var original =
                payments.findById(obligation.getRelatedPaymentId())
                        .orElseThrow(
                                () ->
                                        new BusinessConflictException(
                                                "Original verified collection is missing."));
        if ((!"SUCCESS".equals(original.getStatus()) && sagaCollection.isEmpty())
                || original.getGatewayVerifiedAt() == null
                || !original.getBooking().getId().equals(reservation.getBookingId())
                || !original.getTenant().getId().equals(reservation.getTenantId())
                || !List.of("DEPOSIT", "BALANCE", "FULL_SETTLEMENT")
                        .contains(original.getPaymentType())) {
            throw new BusinessConflictException(
                    "Refund is not bound to a verified collection for this booking.");
        }
        UUID receiptId = UuidV7.next();
        Payment refund =
                payments.saveAndFlush(
                        Payment.builder()
                                .booking(obligation.getBooking())
                                .tenant(obligation.getTenant())
                                .provider("MANUAL_BANK_REFUND")
                                .providerRef("RF_" + receiptId)
                                .paymentType("REFUND")
                                .relatedPaymentId(original.getId())
                                .amount(request.amountVnd())
                                .currency(obligation.getCurrency())
                                .status("SUCCESS")
                                .build());
        BankRefundReceipt receipt;
        try {
            receipt =
                    refunds.insert(
                            receiptId,
                            obligationId,
                            refund.getId(),
                            reservationId,
                            reservation.getSlotStart(),
                            reservation.getTenantId(),
                            actor.userId(),
                            request);
        } catch (DataIntegrityViolationException duplicate) {
            throw new BusinessConflictException(
                    "Bank transfer reference already recorded; reload the refund receipt.");
        }
        ledger.recordRefundPaid(reservation, refund);
        refunds.noteComplaintReceipt(obligationId, actor.userId(), request.amountVnd());
        if (sagaCollection.isPresent()?refunds.paidForObligation(obligationId) >= obligation.getAmount():refunds.outstanding(reservationId)==0) {
            obligation.setStatus("REFUNDED");
            payments.saveAndFlush(obligation);
        }
        sagaCollection.ifPresent(row->refunds.refreshSagaRefund(((Number)row.get("order_code")).longValue()));
        audit.record(
                actor.userId(),
                actor.primaryRoleCode(),
                reservation.getTenantId(),
                "CUSTOMER_REFUND_RECONCILED",
                "PAYMENT",
                refund.getId().toString(),
                Map.of(
                        "obligationId",
                        obligationId.toString(),
                        "receiptId",
                        receiptId.toString(),
                        "amount",
                        request.amountVnd(),
                        "confirmationSource",
                        receipt.confirmationSource()));
        return receipt;
    }

    private void requireFinance() {
        rbac.requirePlatformRole("ADMIN", "ACCOUNTANT");
    }

    private static RecordBankRefund normalized(RecordBankRefund r) {
        return new RecordBankRefund(
                r.amount(),
                r.bankCode().strip().toUpperCase(Locale.ROOT),
                r.transferReference().strip().toUpperCase(Locale.ROOT),
                r.recipientAccount().strip(),
                r.recipientName().strip(),
                r.evidenceReference().strip(),
                r.evidenceSha256().toLowerCase(Locale.ROOT),
                r.transferredAt().truncatedTo(ChronoUnit.MICROS),
                r.reconciliationNote().strip());
    }

    private static boolean sameReceipt(BankRefundReceipt e, UUID obligationId, RecordBankRefund r) {
        return e.obligationId().equals(obligationId)
                && e.amount() == r.amountVnd()
                && e.recipientAccount().equals(r.recipientAccount())
                && e.recipientName().equals(r.recipientName())
                && e.evidenceReference().equals(r.evidenceReference())
                && e.evidenceSha256().equals(r.evidenceSha256())
                && e.transferredAt().equals(r.transferredAt())
                && e.reconciliationNote().equals(r.reconciliationNote());
    }
}
