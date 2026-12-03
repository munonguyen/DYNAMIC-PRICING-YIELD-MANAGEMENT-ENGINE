package com.yieldengine.service.payos;

import com.yieldengine.config.PayOsProperties;
import com.yieldengine.entity.Payment;
import com.yieldengine.entity.Reservation;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.record.ops.BookingPaymentStatus.*;
import com.yieldengine.repository.*;
import com.yieldengine.repository.custom.DbClockRepositoryCustom;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class PayOsBalanceService {
    private final PayOsProperties properties;
    private final ReservationRepository reservations;
    private final BookingRepository bookings;
    private final ResourceGroupRepository groups;
    private final PaymentRepository payments;
    private final PayOsPaymentRepository links;
    private final DbClockRepositoryCustom clock;

    @Transactional
    public Attempt prepare(UUID reservationId, UUID owner, String order) {
        var reservation = reservations.lockByReservationId(reservationId)
                .orElseThrow(() -> new ResourceNotFoundException("Booking not found."));
        if (!owner.equals(reservation.getUserId())) throw new ForbiddenAccessException("Only the booking owner can pay.");
        var group = groups.findById(reservation.getGroupId()).orElseThrow();
        if (!group.getTenant().resolveAcceptedPaymentProviders().contains("PAYOS")) {
            throw new BusinessConflictException("PAYMENT_PROVIDER_NOT_ENABLED", "payOS is not enabled for this venue.");
        }
        Instant now = clock.now();
        long remaining = amountDue(reservation);
        if (!canPay(reservation, remaining) || !deadline(reservation).isAfter(now)) {
            throw new BusinessConflictException("PAYOS_BALANCE_NOT_PAYABLE", "No payable balance remains in this payment window.");
        }
        var current = pendingFor(reservation);
        if (current.isPresent()) {
            Payment payment = current.get();
            if (!"PAYOS".equals(payment.getProvider())) {
                throw new BusinessConflictException("LEGACY_PAYMENT_REVIEW_REQUIRED", "Reconcile the historical pending payment first.");
            }
            if (links.hasPendingReview(reservationId, payment.getProviderRef())
                    || (payment.getCheckoutQrExpiresAt().isAfter(now) && payment.getAmount() == remaining)) {
                return new Attempt(payment.getProviderRef(), payment.getAmount(), false);
            }
            // The collection facade first verifies remote expiry/zero collection before replacing a payOS link.
            throw new BusinessConflictException("PAYOS_PAYMENT_CONFLICT", "Reconcile the existing payOS balance first.");
        }
        var booking = bookings.findById(reservation.getBookingId()).orElseThrow();
        Instant limit = deadline(reservation), expiry = now.plusSeconds(600);
        if (expiry.isAfter(limit)) expiry = limit;
        payments.save(Payment.builder().booking(booking).tenant(booking.getTenant()).provider("PAYOS")
                .providerRef(order).paymentType("BALANCE").amount(remaining).currency(booking.getCurrency())
                .status("PENDING").checkoutQrExpiresAt(expiry).build());
        return new Attempt(order, remaining, true);
    }

    @Transactional(readOnly = true)
    public BalancePayment status(Reservation reservation, long remaining, List<String> availableProviders) {
        if (!"CONFIRMED".equals(reservation.getStatus()) || remaining <= 0) return null;
        var pending = pendingFor(reservation);
        if (pending.isPresent()) {
            var payment = pending.get();
            if (!"PAYOS".equals(payment.getProvider()) || links.hasPendingReview(reservation.getReservationId(), payment.getProviderRef())) {
                return new BalancePayment(BalanceState.REVIEW_REQUIRED, payment.getAmount(), payment.getProviderRef(),
                        null, payment.getProvider(), availableProviders, null);
            }
            if (payment.getCheckoutQrExpiresAt().isAfter(clock.now())) {
                var metadata = payment.getRawPayload();
                PaymentQr qr = payment.getCheckoutQrPayload() == null ? null : new PaymentQr(payment.getCheckoutQrPayload(),
                        payment.getCheckoutQrExpiresAt(), false, PayOsCollectionService.bankTransfer(metadata));
                return new BalancePayment(BalanceState.PENDING, payment.getAmount(), payment.getProviderRef(), qr,
                        "PAYOS", availableProviders, PayOsCollectionService.field(metadata, "checkoutUrl"));
            }
        }
        return canPay(reservation, remaining) && !availableProviders.isEmpty() && deadline(reservation).isAfter(clock.now())
                ? new BalancePayment(BalanceState.AVAILABLE, remaining, null, null, null, availableProviders, null) : null;
    }

    @Transactional(readOnly = true)
    public BalancePayment status(Reservation reservation, long remaining) {
        return status(reservation, remaining, properties.isConfigured() ? List.of("PAYOS") : List.of());
    }

    public long commissionBasis(Reservation reservation, long collected) {
        if (collected <= reservation.getDepositAmount() || reservation.getBookingId() == null) return collected;
        return Math.max(0, collected - payments.sumVerifiedCheckoutBalances(reservation.getBookingId()));
    }

    public void requireNoActiveAttempt(Reservation reservation, Instant now) {
        if (pendingFor(reservation).isPresent()) {
            throw new BusinessConflictException("PAYOS_BALANCE_PENDING", "Resolve the pending online balance before collecting at the venue.");
        }
    }

    private boolean canPay(Reservation reservation, long amount) {
        return "CONFIRMED".equals(reservation.getStatus()) && reservation.getBookingId() != null && amount > 0
                && (reservation.getDepositAmount() == 0 || payments.sumSuccessfulEscrowByBookingId(reservation.getBookingId()) >= reservation.getDepositAmount());
    }

    private long amountDue(Reservation reservation) {
        return reservation.getBookingId() == null ? 0 : Math.max(0, reservation.getLockedPrice()
                - payments.sumSuccessfulPaidByBookingId(reservation.getBookingId()));
    }

    private Instant deadline(Reservation reservation) {
        var group = groups.findById(reservation.getGroupId()).orElseThrow();
        return reservation.getSlotStart().plus(Duration.ofMinutes(group.getNoshowGraceMinutes() == null ? 15 : group.getNoshowGraceMinutes()));
    }

    private Optional<Payment> pendingFor(Reservation reservation) {
        return reservation.getBookingId() == null ? Optional.empty() : payments.findFirstPendingBalance(reservation.getBookingId());
    }

    public record Attempt(String order, long amount, boolean created) {}
}
