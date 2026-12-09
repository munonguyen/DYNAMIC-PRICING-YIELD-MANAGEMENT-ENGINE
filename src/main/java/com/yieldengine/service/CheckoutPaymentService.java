package com.yieldengine.service;

import com.yieldengine.config.PayOsProperties;
import com.yieldengine.entity.Payment;
import com.yieldengine.entity.Reservation;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ErrorCode;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.record.ops.BookingPaymentStatus;
import com.yieldengine.record.ops.BookingPaymentStatus.*;
import com.yieldengine.repository.*;
import com.yieldengine.service.payos.PayOsBalanceService;
import com.yieldengine.service.payos.PayOsCollectionService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CheckoutPaymentService {
    private final ReservationRepository reservations;
    private final ResourceGroupRepository groups;
    private final TenantRepository tenants;
    private final PaymentRepository payments;
    private final com.yieldengine.repository.CustomerRefundRepository refunds;
    private final PayOsPaymentRepository links;
    private final PayOsBalanceService balances;
    private final PayOsProperties payOs;
    private final LegacyPaymentHistoryRepository legacy;
    private final com.yieldengine.service.saga.PaymentSagaStatusService sagaStatus;

    public List<String> configuredProviders() { return payOs.isConfigured() ? List.of("PAYOS") : List.of(); }

    public void requireCheckoutProvider(String provider) {
        if (!"PAYOS".equals(provider) || !payOs.isConfigured()) {
            throw new BusinessConflictException(ErrorCode.PAYMENT_PROVIDER_NOT_ENABLED, "payOS is not enabled.");
        }
    }

    @Transactional(readOnly = true)
    public List<String> configuredProviders(UUID tenantId, UUID groupId) {
        UUID resolved = tenantId;
        if (resolved == null && groupId != null) resolved = groups.findById(groupId).map(g -> g.getTenant().getId()).orElse(null);
        if (resolved == null) return configuredProviders();
        List<String> accepted = tenants.findById(resolved).map(t -> t.resolveAcceptedPaymentProviders()).orElse(List.of());
        return configuredProviders().stream().filter(accepted::contains).toList();
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public BookingPaymentStatus getStatus(UUID reservationId, UUID owner) {
        Reservation reservation = reservations.findByReservationId(reservationId)
                .orElseThrow(() -> new ResourceNotFoundException("Booking not found."));
        if (!owner.equals(reservation.getUserId())) throw new ForbiddenAccessException("Only the booking owner can view payment status.");
        return buildStatus(reservation).withSettlement(reservation.getLockedPrice(), payments.counterAmount(reservationId))
                .withSaga(sagaStatus.status(reservationId,owner));
    }

    private BookingPaymentStatus buildStatus(Reservation reservation) {
        UUID id = reservation.getReservationId(), booking = reservation.getBookingId();
        String status = reservation.getStatus();
        List<String> providers = configuredProviders(reservation.getTenantId(), reservation.getGroupId());
        long outstanding = reservation.getLockedPrice() - ("COMPLETED".equals(status) ? payments.counterAmount(id) : 0);
        var paid = payments.findFirstByBookingIdAndGatewayVerifiedAtIsNotNullAndPaymentTypeNotAndStatusOrderByGatewayVerifiedAtDesc(booking, "REFUND", "SUCCESS");
        if (paid.isPresent() && List.of("CONFIRMED", "COMPLETED").contains(status)) {
            Payment receipt = paid.get(); long collected = payments.sumSuccessfulPaidByBookingId(booking);
            long remaining = Math.max(0, outstanding - collected);
            return new BookingPaymentStatus(id,status,State.VERIFIED,collected,remaining,null,receipt.getProvider(),
                    receipt.getProviderRef(),receipt.getGatewayVerifiedAt(),null,balances.status(reservation,remaining,providers),null);
        }
        var review = payments.findFirstByBookingIdAndGatewayVerifiedAtIsNotNullAndPaymentTypeNotAndStatusOrderByGatewayVerifiedAtDesc(booking,"REFUND","REVIEW_REQUIRED");
        if (List.of("CANCELLED","NO_SHOW").contains(status) && review.isEmpty()) {
            var refund = payments.findByProviderAndProviderRef("PLATFORM_REFUND", "REFUND_" + id);
            var progress=refunds.progress(id);
            long due=reservation.getRefundAmount()==null?0:reservation.getRefundAmount();
            State state = due>0
                    ? progress.paid()>=due && refunds.outstanding(id)==0 ? State.REFUNDED
                        : refund.isPresent() ? State.REFUND_PENDING : State.REVIEW_REQUIRED
                    : "CANCELLED".equals(status) ? State.CANCELLED : State.REVIEW_REQUIRED;
            return new BookingPaymentStatus(id,status,state,paid.isPresent()?payments.sumSuccessfulPaidByBookingId(booking):0,0,null,
                    paid.map(Payment::getProvider).orElse(null),paid.map(Payment::getProviderRef).orElse(null),
                    progress.confirmedAt(),null);
        }
        if (review.isPresent() || paid.isPresent()) {
            Payment payment = review.orElseGet(paid::orElseThrow);
            return new BookingPaymentStatus(id,status,State.REVIEW_REQUIRED,payment.getAmount(),reservation.getLockedPrice(),null,
                    payment.getProvider(),payment.getProviderRef(),payment.getGatewayVerifiedAt(),null);
        }
        if ("CONFIRMED".equals(status) || "COMPLETED".equals(status)) {
            State state = reservation.getDepositAmount()==0 ? State.NO_DEPOSIT : State.UNVERIFIED;
            return new BookingPaymentStatus(id,status,state,0,outstanding,null,null,null,null,null,
                    state==State.NO_DEPOSIT?balances.status(reservation,outstanding,providers):null,null);
        }
        Instant expiry=reservation.getHoldExpiresAt();
        if (expiry!=null && reservation.getSlotStart().isBefore(expiry)) expiry=reservation.getSlotStart();
        if (!"HELD".equals(status) || expiry==null || !expiry.isAfter(Instant.now())) {
            return new BookingPaymentStatus(id,status,State.EXPIRED,0,outstanding,null,null,null,null,null);
        }
        if (legacy.hasPending(id)) return new BookingPaymentStatus(id,status,State.REVIEW_REQUIRED,0,outstanding,null,null,null,null,null);
        var latest=payments.findFirstByBookingIdOrderByCreatedAtDescIdDesc(booking);
        if (latest.isPresent() && "PAYOS".equals(latest.get().getProvider()) && "PENDING".equals(latest.get().getStatus())) {
            Payment payment=latest.get();
            if (links.hasPendingReview(id,payment.getProviderRef())) return new BookingPaymentStatus(id,status,State.REVIEW_REQUIRED,0,
                    outstanding,payment.getAmount(),"PAYOS",payment.getProviderRef(),null,null);
            if (payment.getCheckoutQrExpiresAt()!=null && payment.getCheckoutQrExpiresAt().isBefore(expiry)) expiry=payment.getCheckoutQrExpiresAt();
            PaymentQr qr=payment.getCheckoutQrPayload()==null?null:new PaymentQr(payment.getCheckoutQrPayload(),expiry,false,
                    PayOsCollectionService.bankTransfer(payment.getRawPayload()));
            return new BookingPaymentStatus(id,status,State.PENDING,0,outstanding,payment.getAmount(),"PAYOS",payment.getProviderRef(),null,
                    qr,null,PayOsCollectionService.field(payment.getRawPayload(),"checkoutUrl"));
        }
        return new BookingPaymentStatus(id,status,latest.isPresent()?State.FAILED:State.NOT_STARTED,0,outstanding,null,null,null,null,null);
    }
}
