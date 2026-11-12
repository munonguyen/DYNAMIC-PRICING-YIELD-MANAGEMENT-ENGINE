package com.yieldengine.validate;

import com.yieldengine.dto.request.HoldSlotRequest;
import com.yieldengine.entity.Conversation;
import com.yieldengine.entity.Reservation;
import com.yieldengine.entity.Tenant;
import com.yieldengine.enums.ReservationStatus;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.IdempotencyConflictException;
import com.yieldengine.exception.TokenAlreadyConsumedException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.repository.CheckInRepository;
import com.yieldengine.repository.ConsumedTokenRepository;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.service.PriceLockTokenService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * Validator for Booking Hold, Idempotency, Cancellation, QR Check-in, No-Show, and Chat rules (UC-12..18).
 */
@Component
@RequiredArgsConstructor
public class BookingAndOpsValidator {

    private final ConsumedTokenRepository consumedTokenRepository;
    private final CheckInRepository checkInRepository;

    public void validateIdempotencyPayloadMatch(String storedHash, String incomingHash) {
        if (!storedHash.equals(incomingHash)) {
            throw new IdempotencyConflictException(Messages.get("booking.idempotency_conflict"));
        }
    }

    public void validateTokenTargetAndReplay(PriceLockTokenService.TokenPayload payload, HoldSlotRequest request) {
        if (!payload.getGroupId().equals(request.getGroupId())
                || !payload.getSlotStart().equals(request.getSlotStart())
                || payload.resolvedDurationSlots() != request.resolvedDurationSlots()) {
            throw new IllegalArgumentException(Messages.get("booking.token_target_mismatch"));
        }
        if (consumedTokenRepository.existsById(payload.getTokenJti())) {
            throw new TokenAlreadyConsumedException(Messages.get("booking.token_consumed"));
        }
    }

    public void validateCancellationPermission(Reservation reservation, SessionPrincipal actor) {
        if (actor == null) {
            return;
        }
        if (actor.hasPlatformRole("ADMIN") || actor.hasTenantRole(reservation.getTenantId(), "MANAGER")) {
            return;
        }
        if (reservation.getUserId() != null && !reservation.getUserId().equals(actor.userId())) {
            throw new ForbiddenAccessException("BOOKING_CANCEL_FORBIDDEN", Messages.get("booking.cancel_forbidden"));
        }
    }

    public void validateQrIssuance(Reservation reservation, SessionPrincipal actor) {
        if (reservation.getUserId() != null
                && !reservation.getUserId().equals(actor.userId())
                && !actor.hasPlatformRole("ADMIN")) {
            throw new ForbiddenAccessException("BOOKING_QR_FORBIDDEN", Messages.get("booking.qr_issue_forbidden"));
        }
        if (!ReservationStatus.CONFIRMED.name().equals(reservation.getStatus())) {
            throw new BusinessConflictException("BOOKING_QR_NOT_CONFIRMED", Messages.get("booking.qr_issue_requires_confirmed"));
        }
    }

    public void validateQrScan(PriceLockTokenService.QrTokenPayload payload, SessionPrincipal scanner) {
        if (!scanner.hasTenantRole(payload.getTenantId(), "STAFF", "MANAGER")) {
            throw new ForbiddenAccessException("BOOKING_QR_TENANT_MISMATCH", Messages.get("booking.qr_scan_forbidden"));
        }
        if (checkInRepository.existsByReservationId(payload.getReservationId())
                || checkInRepository.existsByQrJti(payload.getQrJti())) {
            throw new BusinessConflictException("BOOKING_QR_ALREADY_USED", Messages.get("booking.qr_already_used"));
        }
    }

    public void validateManualCheckIn(Reservation reservation, SessionPrincipal actor) {
        if (!actor.hasTenantRole(reservation.getTenantId(), "MANAGER") && !actor.hasPlatformRole("ADMIN")) {
            throw new ForbiddenAccessException("BOOKING_MANUAL_CHECKIN_FORBIDDEN", Messages.get("booking.manual_checkin_forbidden"));
        }
        if (checkInRepository.existsByReservationId(reservation.getReservationId())) {
            throw new BusinessConflictException("BOOKING_ALREADY_CHECKED_IN", Messages.get("booking.manual_checkin_duplicate"));
        }
    }

    public void validateNoShowEligibility(Reservation reservation, SessionPrincipal actor, int graceMinutes, Instant dbNow) {
        if (!actor.hasTenantRole(reservation.getTenantId(), "MANAGER", "STAFF") && !actor.hasPlatformRole("ADMIN")) {
            throw new ForbiddenAccessException("BOOKING_VENUE_FORBIDDEN", Messages.get("booking.venue_ops_forbidden"));
        }
        ReservationStatus.valueOf(reservation.getStatus()).assertCanTransitionTo(ReservationStatus.NO_SHOW);

        Instant graceCutoff = reservation.getSlotStart().plus(Duration.ofMinutes(graceMinutes));
        if (dbNow.isBefore(graceCutoff)) {
            throw new BusinessConflictException("BOOKING_NOSHOW_TOO_EARLY", Messages.get("booking.noshow_grace_not_elapsed", graceMinutes));
        }
    }

    public String validateAndResolveChatSenderRole(SessionPrincipal actor, Conversation conv, Tenant tenant) {
        if (actor.hasTenantRole(conv.getTenantId(), "MANAGER")) {
            return "MANAGER";
        }
        if (actor.hasTenantRole(conv.getTenantId(), "STAFF")) {
            if (!Boolean.TRUE.equals(tenant.getIsStaffChatEnabled())) {
                throw new ForbiddenAccessException("CHAT_STAFF_DISABLED", Messages.get("booking.chat_staff_disabled"));
            }
            return "STAFF";
        }
        if (conv.getUserId().equals(actor.userId())) {
            return "USER";
        }
        throw new ForbiddenAccessException("CHAT_FORBIDDEN", Messages.get("booking.chat_forbidden_user"));
    }

    public void validateVenueConversationListAccess(SessionPrincipal actor, UUID venueTenantId) {
        if (!actor.hasTenantRole(venueTenantId, "MANAGER", "STAFF") && !actor.hasPlatformRole("ADMIN")) {
            throw new ForbiddenAccessException("CHAT_LIST_FORBIDDEN", Messages.get("booking.chat_list_forbidden"));
        }
    }
}
