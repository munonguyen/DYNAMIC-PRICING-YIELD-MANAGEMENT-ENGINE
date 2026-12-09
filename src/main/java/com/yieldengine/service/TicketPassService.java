package com.yieldengine.service;

import com.yieldengine.builder.TicketAndCheckInBuilder;
import com.yieldengine.record.ops.TicketPassSnapshot;
import com.yieldengine.entity.Booking;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.entity.Reservation;
import com.yieldengine.entity.ResourceGroup;
import com.yieldengine.entity.Tenant;
import com.yieldengine.i18n.Messages;
import com.yieldengine.repository.BookingRepository;
import com.yieldengine.repository.PaymentRepository;
import com.yieldengine.repository.ResourceGroupRepository;
import com.yieldengine.utils.CommonTextAndPageUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * Centralized domain service for assembling customer pass snapshots (QR token, single-use PIN,
 * Spring Data JPA payment aggregates) and attaching security credentials cleanly across workflows.
 */
@Service
@RequiredArgsConstructor
public class TicketPassService {

    private final ResourceGroupRepository resourceGroupRepository;
    private final BookingRepository bookingRepository;
    private final PaymentRepository paymentRepository;
    private final PriceLockTokenService priceLockTokenService;
    private final PricingEngineService pricingEngineService;

    /**
     * Attaches single-use qrJti and salted SHA-256 PIN credentials when confirming a reservation.
     */
    public void attachSecurityCredentials(Reservation reservation) {
        if (reservation.getQrJti() == null) {
            reservation.setQrJti(UUID.randomUUID());
        }
        String derivedPin = priceLockTokenService.deriveCheckInPin(
                reservation.getReservationId(), reservation.getQrJti()
        );
        reservation.setCheckinPinHash(
                priceLockTokenService.hashCheckInPin(reservation.getReservationId(), derivedPin)
        );
        reservation.setCheckinPinHint(priceLockTokenService.maskPinHint(derivedPin));
    }

    @Transactional(readOnly = true)
    public TicketPassSnapshot buildPassSnapshot(Reservation reservation) {
        ResourceGroup group = resourceGroupRepository.findById(reservation.getGroupId()).orElse(null);
        Booking booking = reservation.getBookingId() != null
                ? bookingRepository.findById(reservation.getBookingId()).orElse(null)
                : null;

        Tenant tenant = group != null ? group.getTenant() : null;
        String venueName = tenant != null ? tenant.getName() : "ArenaPulse Sports Complex";
        String venueAddress = tenant != null ? tenant.getAddress() : "";
        String groupName = group != null ? group.getName() : Messages.get("ticket.default_group_name");
        String unitNumber = reservation.getUnit() != null ? reservation.getUnit().getUnitNumber() : "SAN_01";
        String effectiveMode = group != null ? group.resolveEffectiveCheckinMode() : "QR_STAFF";

        int slotMinutes = group != null && group.getSlotMinutes() != null ? group.getSlotMinutes() : 60;
        int graceMinutes = group != null && group.getNoshowGraceMinutes() != null ? group.getNoshowGraceMinutes() : 15;
        Instant slotEnd = TimeSlotSequenceHelper.effectiveSlotEnd(
                reservation.getSlotStart(), reservation.getSlotEnd(), slotMinutes, reservation.resolvedDurationSlots()
        );
        Instant qrExpiresAt = slotEnd.plus(Duration.ofMinutes(graceMinutes));

        UUID qrJti = reservation.getQrJti();
        if (qrJti == null) {
            throw new BusinessConflictException(Messages.get("booking.qr_not_issued"));
        }
        var mode = com.yieldengine.enums.CheckinMode.resolve(effectiveMode);
        String qrToken = !mode.allowsQr() ? null : signQrToken(qrJti, reservation.getTenantId(),
                reservation.getReservationId(), reservation.getSlotStart(), qrExpiresAt);
        String pinCode = mode.allowsPin() && reservation.getPinConsumedAt() == null
                ? priceLockTokenService.deriveCheckInPin(reservation.getReservationId(), qrJti) : null;

        long paidAmount = resolveTotalPaidAmount(reservation);
        long remainingAtVenue = Math.max(0L, reservation.getLockedPrice() - paidAmount
                - ("COMPLETED".equals(reservation.getStatus()) ? paymentRepository.counterAmount(reservation.getReservationId()) : 0));

        String customerName = booking != null && StringUtils.hasText(booking.getContactName())
                ? booking.getContactName().trim()
                : Messages.get("ticket.default_verified_customer");
        String rawPhone = booking != null && booking.getContactPhone() != null
                ? booking.getContactPhone().trim()
                : "";
        String customerEmail = booking != null ? booking.getContactEmail() : null;

        return TicketAndCheckInBuilder.ticketPassSnapshot(
                reservation, qrJti, qrToken, pinCode, effectiveMode, venueName, venueAddress,
                groupName, unitNumber, slotEnd, qrExpiresAt, paidAmount, remainingAtVenue,
                customerName, CommonTextAndPageUtils.maskPhone(rawPhone),
                CommonTextAndPageUtils.extractPhoneDigitsLast4(rawPhone), customerEmail
        );
    }

    String signQrToken(UUID qrJti, UUID tenantId, UUID reservationId, Instant slotStart, Instant expiresAt) {
        return priceLockTokenService.generateQrToken(pricingEngineService.getActiveQrKeyId(),
                qrJti, tenantId, reservationId, slotStart, expiresAt);
    }

    @Transactional(readOnly = true)
    public String resolveCustomerPhoneLast4(Reservation reservation) {
        if (reservation.getBookingId() == null) {
            return "";
        }
        return bookingRepository.findById(reservation.getBookingId())
                .map(b -> CommonTextAndPageUtils.extractPhoneDigitsLast4(b.getContactPhone()))
                .orElse("");
    }

    public boolean hasPaymentForPass(Reservation reservation) {
        return reservation.getDepositAmount() == 0 || resolveEscrowSettlementAmount(reservation) > 0;
    }

    public void requirePaymentForPass(Reservation reservation) {
        if (!hasPaymentForPass(reservation)) {
            throw new BusinessConflictException(Messages.get("ticket.payment_unconfirmed"));
        }
    }

    @Transactional(readOnly = true)
    public long resolveTotalPaidAmount(Reservation reservation) {
        return reservation.getBookingId() == null ? 0L
                : paymentRepository.sumSuccessfulPaidByBookingId(reservation.getBookingId());
    }

    @Transactional(readOnly = true)
    public long resolveEscrowSettlementAmount(Reservation reservation) {
        return reservation.getBookingId() == null ? 0L
                : paymentRepository.sumSuccessfulEscrowByBookingId(reservation.getBookingId());
    }
}
