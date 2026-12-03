package com.yieldengine.service;

import com.yieldengine.entity.MeteredRentalSession;
import com.yieldengine.entity.MeteredRentalSessionEvent;
import com.yieldengine.entity.CheckIn;
import com.yieldengine.entity.Reservation;
import com.yieldengine.entity.ResourceGroup;
import com.yieldengine.enums.MeteredRentalStatus;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.customer.MeteredRentalStateResponse;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.CheckInRepository;
import com.yieldengine.repository.MeteredRentalSessionRepository;
import com.yieldengine.repository.MeteredRentalSessionEventRepository;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.repository.ResourceGroupRepository;
import com.yieldengine.repository.SlotInventoryRepository;
import com.yieldengine.repository.UnitTimeLockRepository;
import com.yieldengine.repository.custom.DbClockRepositoryCustom;
import com.yieldengine.security.RbacGuard;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class MeteredRentalService {

    private final RbacGuard rbacGuard;
    private final PriceLockTokenService priceLockTokenService;
    private final ReservationRepository reservationRepository;
    private final ResourceGroupRepository resourceGroupRepository;
    private final MeteredRentalSessionRepository sessionRepository;
    private final MeteredRentalSessionEventRepository eventRepository;
    private final CheckInRepository checkInRepository;
    private final TicketPassService ticketPassService;
    private final UnitTimeLockRepository unitTimeLockRepository;
    private final SlotInventoryRepository slotInventoryRepository;
    private final DbClockRepositoryCustom dbClockRepository;

    @Transactional
    public MeteredRentalStateResponse start(String qrToken, String idempotencyKey) {
        String requestKey = requireIdempotencyKey(idempotencyKey);
        var payload = priceLockTokenService.verifyAndExtractQrToken(qrToken);
        SessionPrincipal actor = rbacGuard.requireTenantRoleOrAdmin(payload.getTenantId(), "STAFF", "MANAGER");
        Reservation reservation = reservationRepository.lockByReservationId(payload.getReservationId())
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("checkin.qr_not_found")));
        validatePassBinding(reservation, payload.getTenantId(), payload.getReservationId(),
                payload.getSlotStart(), payload.getQrJti());
        requireMeteredReservation(reservation);
        if (!"CONFIRMED".equals(reservation.getStatus())) {
            throw new BusinessConflictException("METERED_RESERVATION_NOT_CONFIRMED",
                    Messages.get("booking.qr_issue_requires_confirmed"));
        }

        Instant now = dbClockRepository.now();
        var existing = sessionRepository.lockByReservation(reservation.getReservationId(), reservation.getSlotStart());
        MeteredRentalSession session = existing.orElse(null);

        if (existing.isPresent()) {
            MeteredRentalSessionEvent priorStart = findEvent(session, "STARTED");
            if (priorStart != null) {
                requireMatchingReplay(priorStart, requestKey, actor.userId(), "START");
                return toResponse(session, now);
            }
        }
        requireMeteredPrepayment(reservation);
        if (session == null) {
            session = createReadySession(reservation);
        }
        if (session.getStatus() != MeteredRentalStatus.READY) {
            throw new BusinessConflictException("METERED_SESSION_NOT_STARTABLE",
                    Messages.get("checkin.metered_session_not_startable"));
        }
        if (checkInRepository.existsByReservationId(reservation.getReservationId())) {
            throw new BusinessConflictException("BOOKING_QR_ALREADY_USED", Messages.get("booking.qr_already_used"));
        }
        if (now.isBefore(session.getStartedAt() == null ? reservation.getSlotStart() : session.getStartedAt())
                || !now.isBefore(session.getHardEndAt())) {
            throw new BusinessConflictException("METERED_START_OUTSIDE_WINDOW",
                    Messages.get("checkin.metered_start_outside_window"));
        }
        long remainingMinutes = Duration.between(now, session.getHardEndAt()).toMinutes();
        if (remainingMinutes < session.getMinimumBillableMinutes()) {
            throw new BusinessConflictException("METERED_MINIMUM_EXCEEDS_REMAINING_WINDOW",
                    Messages.get("checkin.metered_minimum_exceeds_window"));
        }

        session.setStatus(MeteredRentalStatus.ACTIVE);
        session.setStartedAt(now);
        session.setStartedBy(actor.userId());
        session = sessionRepository.saveAndFlush(session);
        checkInRepository.save(CheckIn.builder()
                .tenantId(reservation.getTenantId())
                .reservationId(reservation.getReservationId())
                .slotStart(reservation.getSlotStart())
                .qrJti(payload.getQrJti())
                .scannedBy(actor.userId())
                .method("METERED_START")
                .build());
        reservation.setCheckedInAt(now);
        reservationRepository.save(reservation);
        recordEvent(session, "STARTED", requestKey, actor.userId(), now);
        return toResponse(session, now);
    }

    @Transactional
    public MeteredRentalStateResponse stop(String qrToken, String idempotencyKey) {
        String requestKey = requireIdempotencyKey(idempotencyKey);
        var payload = priceLockTokenService.verifyAndExtractQrToken(qrToken);
        SessionPrincipal actor = rbacGuard.requireTenantRoleOrAdmin(payload.getTenantId(), "STAFF", "MANAGER");
        Reservation reservation = reservationRepository.lockByReservationId(payload.getReservationId())
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("checkin.qr_not_found")));
        validatePassBinding(reservation, payload.getTenantId(), payload.getReservationId(),
                payload.getSlotStart(), payload.getQrJti());
        requireMeteredReservation(reservation);

        MeteredRentalSession session = sessionRepository
                .lockByReservation(reservation.getReservationId(), reservation.getSlotStart())
                .orElseThrow(() -> new BusinessConflictException("METERED_SESSION_NOT_STARTED",
                        Messages.get("checkin.metered_session_not_started")));
        Instant now = dbClockRepository.now();
        MeteredRentalSessionEvent priorStop = findEvent(session, "STOPPED");
        if (priorStop != null) {
            requireMatchingReplay(priorStop, requestKey, actor.userId(), "STOP");
            return toResponse(session, now);
        }
        if (session.getStatus() != MeteredRentalStatus.ACTIVE || session.getStartedAt() == null) {
            throw new BusinessConflictException("METERED_SESSION_NOT_ACTIVE",
                    Messages.get("checkin.metered_session_not_active"));
        }

        Instant stoppedAt = now.isAfter(session.getHardEndAt()) ? session.getHardEndAt() : now;
        long elapsedSeconds = Math.max(0L, Duration.between(session.getStartedAt(), stoppedAt).getSeconds());
        int billableMinutes = billableMinutes(elapsedSeconds, session.getBillingIncrementMinutes(),
                session.getMinimumBillableMinutes(), session.getHardEndAt(), session.getStartedAt());
        long grossAmount = BigDecimal.valueOf(session.getHourlyRateVnd())
                .multiply(BigDecimal.valueOf(billableMinutes))
                .divide(BigDecimal.valueOf(60), 0, RoundingMode.HALF_UP)
                .longValueExact();
        long paidAmount = ticketPassService.resolveEscrowSettlementAmount(reservation);

        session.setStatus(MeteredRentalStatus.STOPPED);
        session.setStoppedAt(stoppedAt);
        session.setStoppedBy(actor.userId());
        session.setBillableMinutes(billableMinutes);
        session.setGrossRentalAmountVnd(grossAmount);
        session.setPaidAmountAtStopVnd(paidAmount);
        session.setAmountDueVnd(Math.max(0L, grossAmount - paidAmount));
        session.setRefundDueVnd(Math.max(0L, paidAmount - grossAmount));
        session.setSettlementStatus("PENDING");
        session = sessionRepository.saveAndFlush(session);
        recordEvent(session, "STOPPED", requestKey, actor.userId(), stoppedAt);

        // Drop whole future blocks first, then shorten the one block that contains STOP.
        // The delete also handles an exact slot boundary, where no lock range contains stoppedAt.
        unitTimeLockRepository.deleteBookingLocksAtOrAfter(reservation.getReservationId(), stoppedAt);
        unitTimeLockRepository.truncateBookingLockAt(reservation.getReservationId(), stoppedAt);
        if (groupSlotMinutes(session.getGroupId()) == 60) {
            Instant slotStart = reservation.getSlotStart();
            for (int i = 0; i < reservation.resolvedDurationSlots(); i++) {
                Instant coveredStart = slotStart.plus(Duration.ofHours(i));
                if (!coveredStart.isBefore(stoppedAt)) {
                    slotInventoryRepository.releaseConfirmed(reservation.getGroupId(), coveredStart);
                }
            }
        }
        return toResponse(session, now);
    }

    @Transactional(readOnly = true)
    public MeteredRentalStateResponse loadForCustomer(UUID reservationId) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        Reservation reservation = reservationRepository.findByReservationId(reservationId)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("checkin.qr_not_found")));
        if (reservation.getUserId() == null || !reservation.getUserId().equals(actor.userId())) {
            throw new ForbiddenAccessException("METERED_SESSION_FORBIDDEN", Messages.get("auth.forbidden_resource"));
        }
        requireMeteredReservation(reservation);
        Instant now = dbClockRepository.now();
        MeteredRentalSession session = sessionRepository
                .findByReservationIdAndReservationSlotStart(reservationId, reservation.getSlotStart()).orElse(null);
        if (session != null) {
            return toResponse(session, now);
        }
        Map<String, Object> snapshot = reservation.getPolicySnapshot();
        long rate = snapshotLong(snapshot, "meteredHourlyRateVnd");
        Instant hardEnd = resolvedHardEnd(reservation);
        return new MeteredRentalStateResponse(null, reservationId, reservation.getGroupId(), null,
                MeteredRentalStatus.READY.name(), reservation.getSlotStart(), hardEnd,
                null, null, now, 0L, null, rate, null, null, null, null, "NOT_STARTED", 0L);
    }

    private MeteredRentalSession createReadySession(Reservation reservation) {
        if (!"CONFIRMED".equals(reservation.getStatus())) {
            throw new BusinessConflictException("METERED_RESERVATION_NOT_CONFIRMED",
                    Messages.get("booking.qr_issue_requires_confirmed"));
        }
        Map<String, Object> snapshot = reservation.getPolicySnapshot();
        long rate = snapshotLong(snapshot, "meteredHourlyRateVnd");
        int increment = Math.toIntExact(snapshotLong(snapshot, "meteredBillingIncrementMinutes"));
        int minimum = Math.toIntExact(snapshotLong(snapshot, "meteredMinimumBillableMinutes"));
        Instant hardEnd = resolvedHardEnd(reservation);
        if (rate <= 0 || increment <= 0 || minimum <= 0 || !hardEnd.isAfter(reservation.getSlotStart())) {
            throw new BusinessConflictException("METERED_POLICY_SNAPSHOT_INVALID",
                    Messages.get("inventory.metered_config_invalid"));
        }
        MeteredRentalSession session = MeteredRentalSession.builder()
                .id(UUID.randomUUID())
                .tenantId(reservation.getTenantId())
                .groupId(reservation.getGroupId())
                .reservationId(reservation.getReservationId())
                .reservationSlotStart(reservation.getSlotStart())
                .unitId(reservation.getUnit().getId())
                .customerId(reservation.getUserId())
                .status(MeteredRentalStatus.READY)
                .hourlyRateVnd(rate)
                .billingIncrementMinutes(increment)
                .minimumBillableMinutes(minimum)
                .hardEndAt(hardEnd)
                .settlementStatus("PENDING")
                .build();
        return sessionRepository.saveAndFlush(session);
    }

    private void validatePassBinding(Reservation reservation, UUID tenantId, UUID reservationId,
            Instant slotStart, UUID qrJti) {
        if (!reservation.getTenantId().equals(tenantId)
                || !reservation.getReservationId().equals(reservationId)
                || !reservation.getSlotStart().equals(slotStart)
                || reservation.getQrJti() == null || !reservation.getQrJti().equals(qrJti)) {
            throw new BusinessConflictException("BOOKING_QR_REVOKED_OR_MISMATCHED",
                    Messages.get("checkin.qr_revoked_or_mismatched"));
        }
    }

    private void requireMeteredReservation(Reservation reservation) {
        Map<String, Object> snapshot = reservation.getPolicySnapshot();
        if (snapshot == null || !"METERED".equals(snapshot.get("rentalMode"))) {
            throw new BusinessConflictException("METERED_MODE_REQUIRED",
                    Messages.get("checkin.metered_mode_required"));
        }
    }

    private void requireMeteredPrepayment(Reservation reservation) {
        long capAmount = reservation.getLockedPrice() != null ? reservation.getLockedPrice() : 0L;
        long verifiedAmount = ticketPassService.resolveEscrowSettlementAmount(reservation);
        if (capAmount <= 0 || reservation.getDepositAmount() == null
                || reservation.getDepositAmount() < capAmount || verifiedAmount < capAmount) {
            throw new BusinessConflictException("METERED_PREPAYMENT_REQUIRED",
                    Messages.get("checkin.metered_prepayment_required", capAmount));
        }
    }

    private Instant resolvedHardEnd(Reservation reservation) {
        if (reservation.getSlotEnd() != null) {
            return reservation.getSlotEnd();
        }
        ResourceGroup group = resourceGroupRepository.findById(reservation.getGroupId())
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("pricing.group_not_found")));
        int slotMinutes = group.getSlotMinutes() != null ? group.getSlotMinutes() : 60;
        return reservation.getSlotStart().plus(Duration.ofMinutes((long) slotMinutes * reservation.resolvedDurationSlots()));
    }

    private int groupSlotMinutes(UUID groupId) {
        return resourceGroupRepository.findById(groupId)
                .map(group -> group.getSlotMinutes() != null ? group.getSlotMinutes() : 60)
                .orElse(60);
    }

    private int billableMinutes(long elapsedSeconds, int increment, int minimum, Instant hardEnd, Instant startedAt) {
        long incrementSeconds = Math.multiplyExact(increment, 60L);
        long roundedBlocks = elapsedSeconds == 0 ? 0 : Math.floorDiv(elapsedSeconds + incrementSeconds - 1, incrementSeconds);
        long roundedMinimum = Math.floorDiv(minimum + (long) increment - 1L, increment) * increment;
        long roundedMinutes = Math.max(roundedMinimum, roundedBlocks * increment);
        long capMinutes = Math.max(0L, Duration.between(startedAt, hardEnd).toMinutes());
        return Math.toIntExact(Math.min(roundedMinutes, capMinutes));
    }

    private long snapshotLong(Map<String, Object> snapshot, String key) {
        Object value = snapshot != null ? snapshot.get(key) : null;
        if (value instanceof Number number) return number.longValue();
        if (value instanceof String text) {
            try { return Long.parseLong(text); } catch (NumberFormatException ignored) { }
        }
        throw new BusinessConflictException("METERED_POLICY_SNAPSHOT_INVALID",
                Messages.get("inventory.metered_config_invalid"));
    }

    private MeteredRentalSessionEvent findEvent(MeteredRentalSession session, String type) {
        return eventRepository.findBySessionIdAndEventType(session.getId(), type).orElse(null);
    }

    private void requireMatchingReplay(MeteredRentalSessionEvent event, String requestKey,
            UUID actorId, String phase) {
        if (!requestKey.equals(event.getIdempotencyKey()) || !actorId.equals(event.getActorId())) {
            throw new BusinessConflictException("METERED_IDEMPOTENCY_KEY_MISMATCH",
                    Messages.get("checkin.metered_idempotency_mismatch", phase));
        }
    }

    private String requireIdempotencyKey(String key) {
        if (!StringUtils.hasText(key) || key.trim().length() > 120) {
            throw new BusinessConflictException("METERED_IDEMPOTENCY_KEY_REQUIRED",
                    Messages.get("checkin.metered_idempotency_key_required"));
        }
        return key.trim();
    }

    private void recordEvent(MeteredRentalSession session, String type, String key,
            UUID actorId, Instant occurredAt) {
        eventRepository.saveAndFlush(MeteredRentalSessionEvent.builder()
                .id(UUID.randomUUID())
                .sessionId(session.getId())
                .eventType(type)
                .idempotencyKey(key)
                .actorId(actorId)
                .occurredAt(occurredAt)
                .build());
    }

    private MeteredRentalStateResponse toResponse(MeteredRentalSession session, Instant now) {
        Instant elapsedEnd = session.getStatus() == MeteredRentalStatus.ACTIVE
                ? (now.isAfter(session.getHardEndAt()) ? session.getHardEndAt() : now)
                : session.getStoppedAt();
        long elapsed = session.getStartedAt() == null || elapsedEnd == null
                ? 0L : Math.max(0L, Duration.between(session.getStartedAt(), elapsedEnd).getSeconds());
        return new MeteredRentalStateResponse(
                session.getId(), session.getReservationId(), session.getGroupId(), session.getUnitId(),
                session.getStatus().name(), session.getReservationSlotStart(), session.getHardEndAt(),
                session.getStartedAt(), session.getStoppedAt(), now, elapsed,
                session.getBillableMinutes(), session.getHourlyRateVnd(), session.getGrossRentalAmountVnd(),
                session.getPaidAmountAtStopVnd(), session.getAmountDueVnd(), session.getRefundDueVnd(),
                session.getSettlementStatus(), session.getVersion() != null ? session.getVersion() : 0L);
    }
}
