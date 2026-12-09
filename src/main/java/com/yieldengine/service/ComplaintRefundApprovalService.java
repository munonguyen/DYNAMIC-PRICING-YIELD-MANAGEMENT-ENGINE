package com.yieldengine.service;

import com.yieldengine.entity.Payment;
import com.yieldengine.entity.Reservation;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.record.finance.JournalLeg;
import com.yieldengine.repository.CustomerComplaintRepository;
import com.yieldengine.repository.CustomerRefundRepository;
import com.yieldengine.repository.PaymentRepository;
import com.yieldengine.repository.ReservationRepository;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigInteger;
import java.util.ArrayList;
import java.util.UUID;

/** Approves a total refund entitlement; bank reconciliation remains a separate use case. */
@Service
@RequiredArgsConstructor
public class ComplaintRefundApprovalService {
    private final PaymentRepository payments;
    private final CustomerRefundRepository refunds;
    private final ReservationRepository reservations;
    private final FinanceLedgerService ledger;
    private final CustomerComplaintRepository cases;

    @Transactional(propagation = Propagation.MANDATORY)
    public UUID approve(UUID caseId, Reservation rental, long total) {
        long collected = payments.sumSuccessfulEscrowByBookingId(rental.getBookingId());
        long paid = refunds.progress(rental.getReservationId()).paid();
        long existingDue = Math.max(0, rental.getRefundAmount());
        if (total < Math.max(existingDue, paid) || total > collected || total <= 0) {
            throw new BusinessConflictException(
                    "Approved refund must cover existing obligations and cannot exceed verified"
                        + " online collection.");
        }
        var original =
                payments.findFirstByBookingIdAndGatewayVerifiedAtIsNotNullAndPaymentTypeNotAndStatusOrderByGatewayVerifiedAtDesc(
                                rental.getBookingId(), "REFUND", "SUCCESS")
                        .orElseThrow(
                                () ->
                                        new BusinessConflictException(
                                                "Verified collection is missing."));
        Payment obligation =
                payments.findByProviderAndProviderRef(
                                "PLATFORM_REFUND", "REFUND_" + rental.getReservationId())
                        .orElseGet(
                                () ->
                                        Payment.builder()
                                                .booking(original.getBooking())
                                                .tenant(original.getTenant())
                                                .provider("PLATFORM_REFUND")
                                                .providerRef("REFUND_" + rental.getReservationId())
                                                .paymentType("REFUND")
                                                .relatedPaymentId(original.getId())
                                                .currency(original.getCurrency())
                                                .build());
        long delta = total - existingDue;
        if (delta > 0) {
            if (cases.hasPendingPartnerPayout(rental.getTenantId()))
                throw new BusinessConflictException(
                        "Resolve reserved partner payout requests before adjusting this refund.");
            // Reverse actual allocated revenue, including legacy rates; never invent or debit
            // gateway collection again.
            long venue = creditBalance(rental, "VENUE_PAYABLE"),
                    commission = creditBalance(rental, "PLATFORM_COMMISSION_REVENUE");
            long allocated = Math.addExact(venue, commission);
            if (delta > allocated)
                throw new BusinessConflictException(
                        "Refund requires an allocated settlement to reverse; resolve payment"
                            + " reconciliation first.");
            long commissionReversal =
                    BigInteger.valueOf(delta)
                            .multiply(BigInteger.valueOf(commission))
                            .divide(BigInteger.valueOf(allocated))
                            .longValueExact();
            var legs = new ArrayList<JournalLeg>();
            if (commissionReversal > 0)
                legs.add(
                        new JournalLeg(
                                "PLATFORM_COMMISSION_REVENUE",
                                "ADJUSTMENT",
                                "DEBIT",
                                commissionReversal));
            if (delta > commissionReversal)
                legs.add(
                        new JournalLeg(
                                "VENUE_PAYABLE",
                                "ADJUSTMENT",
                                "DEBIT",
                                delta - commissionReversal));
            legs.add(new JournalLeg("CUSTOMER_REFUND_PAYABLE", "REFUND", "CREDIT", delta));
            ledger.postBalancedJournal(
                    "COMPLAINT_APPROVAL:" + caseId,
                    rental.getTenantId(),
                    rental.getReservationId(),
                    null,
                    "MANUAL_ADJUSTMENT",
                    "Approved customer complaint refund adjustment",
                    legs);
            rental.setRefundAmount(total);
            if (!"COMPLETED".equals(rental.getStatus()))
                rental.setForfeitedAmount(Math.max(0, rental.getForfeitedAmount() - delta));
            reservations.saveAndFlush(rental);
        }
        obligation.setAmount(total);
        obligation.setStatus(paid >= total ? "REFUNDED" : "PENDING");
        return payments.saveAndFlush(obligation).getId();
    }

    private long creditBalance(Reservation rental, String account) {
        return cases.settlementCreditBalance(
                rental.getReservationId(), rental.getTenantId(), account);
    }
}
