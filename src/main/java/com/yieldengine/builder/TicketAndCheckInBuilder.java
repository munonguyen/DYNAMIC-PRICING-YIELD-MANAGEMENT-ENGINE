package com.yieldengine.builder;

import com.yieldengine.entity.Reservation;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.ops.CheckInHistoryItem;
import com.yieldengine.record.ops.MyTicketResponse;
import com.yieldengine.record.ops.QrInspectResponse;
import com.yieldengine.record.ops.TicketPassSnapshot;
import com.yieldengine.repository.custom.ReservationRepositoryCustom.CustomerTicketRow;
import com.yieldengine.utils.CommonTextAndPageUtils;

import lombok.AccessLevel;
import lombok.NoArgsConstructor;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;

/**
 * Centralized builders for Ticketing, Pass Snapshot, and Check-in DTOs.
 */
@NoArgsConstructor(access = AccessLevel.PRIVATE)
public final class TicketAndCheckInBuilder {

    public static QrInspectResponse acceptedInspect(
            boolean valid,
            String verdictCode,
            String verdictMessage,
            boolean venueMatched,
            boolean unused,
            TicketPassSnapshot pass,
            UUID qrJti,
            String status,
            Instant previousScannedAt
    ) {
        return QrInspectResponse.builder()
                .valid(valid)
                .verdictCode(verdictCode)
                .verdictMessage(verdictMessage)
                .signatureValid(true)
                .notExpired(true)
                .venueMatched(venueMatched)
                .unusedAntiReplay(unused)
                .reservationId(pass.reservationId())
                .qrJti(qrJti)
                .unitNumber(pass.unitNumber())
                .groupName(pass.groupName())
                .slotStart(pass.slotStart())
                .slotEnd(pass.slotEnd())
                .customerName(pass.customerName())
                .customerPhoneMasked(pass.customerPhoneMasked())
                .customerEmail(pass.customerEmail())
                .totalPrice(pass.lockedPrice())
                .paidAmount(pass.paidAmount())
                .remainingAtVenue(pass.remainingAtVenue())
                .status(status)
                .previousScannedAt(previousScannedAt)
                .build();
    }

    public static QrInspectResponse rejectedInspect(
            String verdictCode,
            String message,
            boolean sigValid,
            boolean notExpired,
            boolean venueMatched,
            boolean unused,
            String status
    ) {
        return QrInspectResponse.builder()
                .valid(false)
                .verdictCode(verdictCode)
                .verdictMessage(message)
                .signatureValid(sigValid)
                .notExpired(notExpired)
                .venueMatched(venueMatched)
                .unusedAntiReplay(unused)
                .status(status)
                .build();
    }

    public static TicketPassSnapshot ticketPassSnapshot(
            Reservation reservation,
            UUID qrJti,
            String qrToken,
            String pinCode,
            String effectiveMode,
            String venueName,
            String venueAddress,
            String groupName,
            String unitNumber,
            Instant slotEnd,
            Instant qrExpiresAt,
            long paidAmount,
            long remainingAtVenue,
            String customerName,
            String customerPhoneMasked,
            String customerPhoneLast4,
            String customerEmail
    ) {
        return TicketPassSnapshot.builder()
                .reservationId(reservation.getReservationId())
                .qrJti(qrJti)
                .qrToken(qrToken)
                .checkinPinCode(pinCode)
                .checkinMode(effectiveMode)
                .venueName(venueName)
                .venueAddress(venueAddress)
                .groupName(groupName)
                .unitNumber(unitNumber)
                .slotStart(reservation.getSlotStart())
                .slotEnd(slotEnd)
                .qrExpiresAt(qrExpiresAt)
                .lockedPrice(reservation.getLockedPrice())
                .paidAmount(paidAmount)
                .remainingAtVenue(remainingAtVenue)
                .customerName(customerName)
                .customerPhoneMasked(customerPhoneMasked)
                .customerPhoneLast4(customerPhoneLast4)
                .customerEmail(customerEmail)
                .build();
    }

    public static MyTicketResponse myTicket(
            CustomerTicketRow row,
            Instant start,
            Instant end,
            Instant expires,
            String token,
            String pin
    ) {
        return MyTicketResponse.builder()
                .reservationId(row.id())
                .venueName(CommonTextAndPageUtils.resolveFirstNonBlank(row.venueName(), "ArenaPulse Sports Complex"))
                .venueAddress(row.venueAddress() == null ? "" : row.venueAddress())
                .groupName(CommonTextAndPageUtils.resolveFirstNonBlank(row.groupName(), Messages.get("ticket.default_group_name")))
                .unitNumber(CommonTextAndPageUtils.resolveFirstNonBlank(row.unitNumber(), "SAN_01"))
                .slotStart(start)
                .slotEnd(end)
                .status(row.status())
                .lockedPrice(row.lockedPrice())
                .depositAmount(row.depositAmount())
                .paidOnlineAmount(row.escrowAmount())
                .remainingAtVenue(Math.max(0, row.lockedPrice() - row.paidAmount()))
                .contactEmail(row.contactEmail())
                .qrJti(row.qrJti())
                .qrToken(token)
                .qrExpiresAt(expires)
                .checkinMode(row.checkinMode())
                .checkinPinCode(pin)
                .paymentProvider(row.paymentProvider())
                .providerReference(row.providerRef())
                .paidAt(row.paidAt())
                .needVatInvoice(row.needVatInvoice())
                .vatInvoiceNumber(row.vatInvoiceNumber() == null ? "" : row.vatInvoiceNumber())
                .build();
    }

    public static CheckInHistoryItem checkInHistoryFromResultSet(ResultSet rs) throws SQLException {
        UUID resId = UUID.fromString(rs.getString("reservation_id"));
        String qrJtiStr = rs.getString("qr_jti");
        Timestamp slotTs = rs.getTimestamp("slot_start");
        Timestamp scannedTs = rs.getTimestamp("scanned_at");
        return CheckInHistoryItem.builder()
                .checkInId(UUID.fromString(rs.getString("checkin_id")))
                .reservationId(resId)
                .orderId("ORD-" + resId.toString().substring(0, 8).toUpperCase(Locale.ROOT))
                .groupId(UUID.fromString(rs.getString("group_id")))
                .groupName(rs.getString("group_name"))
                .groupCheckinMode(rs.getString("group_checkin_mode"))
                .unitNumber(rs.getString("unit_number"))
                .customerName(rs.getString("customer_name"))
                .customerPhoneLast4(CommonTextAndPageUtils.extractPhoneLast4(rs.getString("customer_phone")))
                .method(rs.getString("method"))
                .qrJti(qrJtiStr != null ? UUID.fromString(qrJtiStr) : null)
                .scannedByName(rs.getString("scanned_by_name"))
                .slotStart(slotTs != null ? slotTs.toInstant() : null)
                .scannedAt(scannedTs != null ? scannedTs.toInstant() : null)
                .build();
    }
}

