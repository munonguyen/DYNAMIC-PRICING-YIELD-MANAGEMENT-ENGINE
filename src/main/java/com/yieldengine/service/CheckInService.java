package com.yieldengine.service;

import com.yieldengine.exception.ErrorCode;
import com.yieldengine.builder.TicketAndCheckInBuilder;
import com.yieldengine.record.ops.CheckInHistoryItem;
import com.yieldengine.record.ops.CheckInResponse;
import com.yieldengine.record.ops.QrCodeResponse;
import com.yieldengine.record.ops.QrInspectResponse;
import com.yieldengine.record.ops.TicketPassSnapshot;
import com.yieldengine.entity.CheckIn;
import com.yieldengine.entity.Reservation;
import com.yieldengine.entity.ResourceGroup;
import com.yieldengine.enums.ReservationStatus;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.InvalidTokenSignatureException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.TokenExpiredException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.repository.CheckInRepository;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.repository.ResourceGroupRepository;
import com.yieldengine.repository.custom.DbClockRepositoryCustom;
import com.yieldengine.repository.custom.DbClockRepositoryCustomImpl;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.utils.CryptoHashUtils;
import com.yieldengine.validate.BookingAndOpsValidator;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Handles venue check-in verification: 4-layer QR inspection & scanning (Option
 * 1),
 * single-use 6-digit email PIN verification with brute-force lockout (Option
 * 2),
 * manual manager override, and grace-period No-Show settlement.
 */
@Service
public class CheckInService {

    private static final int MAX_PIN_ATTEMPTS = 5;
    private static final Duration PIN_LOCK_DURATION = Duration.ofMinutes(5);

    private final ReservationRepository reservationRepository;
    private final ResourceGroupRepository resourceGroupRepository;
    private final CheckInRepository checkInRepository;
    private final PriceLockTokenService priceLockTokenService;
    private final TicketPassService ticketPassService;
    private final FinanceLedgerService financeLedgerService;
    private final com.yieldengine.service.payos.PayOsBalanceService balances;
    private final BookingOrchestratorService bookings;
    private final AuditLogService auditLogService;
    private final UserNotificationService userNotificationService;
    private final RbacGuard rbacGuard;
    private final BookingAndOpsValidator bookingValidator;
    private final DbClockRepositoryCustom dbClockRepository;

    @Autowired
    public CheckInService(
            ReservationRepository reservationRepository,
            ResourceGroupRepository resourceGroupRepository,
            CheckInRepository checkInRepository,
            PriceLockTokenService priceLockTokenService,
            TicketPassService ticketPassService,
            FinanceLedgerService financeLedgerService,
            com.yieldengine.service.payos.PayOsBalanceService balances,
            BookingOrchestratorService bookings,
            AuditLogService auditLogService,
            UserNotificationService userNotificationService,
            RbacGuard rbacGuard,
            BookingAndOpsValidator bookingValidator,
            DbClockRepositoryCustom dbClockRepository
    ) {
        this.reservationRepository = reservationRepository;
        this.resourceGroupRepository = resourceGroupRepository;
        this.checkInRepository = checkInRepository;
        this.priceLockTokenService = priceLockTokenService;
        this.ticketPassService = ticketPassService;
        this.financeLedgerService = financeLedgerService;
        this.balances = balances;
        this.bookings = bookings;
        this.auditLogService = auditLogService;
        this.userNotificationService = userNotificationService;
        this.rbacGuard = rbacGuard;
        this.bookingValidator = bookingValidator;
        this.dbClockRepository = dbClockRepository;
    }

    CheckInService(
            ReservationRepository reservationRepository,
            ResourceGroupRepository resourceGroupRepository,
            CheckInRepository checkInRepository,
            PriceLockTokenService priceLockTokenService,
            TicketPassService ticketPassService,
            FinanceLedgerService financeLedgerService,
            com.yieldengine.service.payos.PayOsBalanceService balances,
            BookingOrchestratorService bookings,
            AuditLogService auditLogService,
            UserNotificationService userNotificationService,
            RbacGuard rbacGuard,
            BookingAndOpsValidator bookingValidator,
            JdbcTemplate jdbcTemplate
    ) {
        this(
                reservationRepository, resourceGroupRepository, checkInRepository,
                priceLockTokenService, ticketPassService, financeLedgerService,
                balances, bookings, auditLogService, userNotificationService,
                rbacGuard, bookingValidator, new DbClockRepositoryCustomImpl(jdbcTemplate)
        );
    }

    @Transactional
    public QrCodeResponse issueOrGetQrCode(UUID reservationId) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        Reservation reservation = reservationRepository.findByReservationId(reservationId)
                .orElseThrow(() -> new ResourceNotFoundException("Reservation not found: " + reservationId));

        bookingValidator.validateQrIssuance(reservation, actor);
        ticketPassService.requirePaymentForPass(reservation);
        ticketPassService.attachSecurityCredentials(reservation);
        reservationRepository.save(reservation);

        TicketPassSnapshot pass = ticketPassService.buildPassSnapshot(reservation);
        return new QrCodeResponse(reservationId, pass.qrJti(), pass.qrToken(), pass.qrExpiresAt());
    }

    @Transactional(readOnly = true)
    public List<CheckInHistoryItem> loadCheckInHistory(UUID tenantId, String method, int limit) {
        return checkInRepository.findCheckInHistory(tenantId, method, limit);
    }

    @Transactional(readOnly = true)
    public QrInspectResponse inspectQrTicket(String qrToken) {
        SessionPrincipal scanner = rbacGuard.requireAuthenticated();

        PriceLockTokenService.QrTokenPayload payload;
        try {
            payload = priceLockTokenService.verifyAndExtractQrToken(qrToken);
        } catch (TokenExpiredException ex) {
            return rejectedInspect("EXPIRED", Messages.get("checkin.qr_expired"),
                    true, false, false, false, "EXPIRED");
        } catch (InvalidTokenSignatureException | IllegalArgumentException ex) {
            return rejectedInspect("INVALID_SIGNATURE",
                    Messages.get("checkin.qr_invalid_signature"),
                    false, false, false, false, "TAMPERED");
        }

        boolean venueMatched = scanner.hasTenantRole(payload.getTenantId(), "STAFF", "MANAGER")
                || scanner.hasPlatformRole("ADMIN");
        Reservation reservation = reservationRepository
                .findByIdAndSlotStart(payload.getReservationId(), payload.getSlotStart())
                .orElse(null);

        if (reservation == null) {
            return rejectedInspect("NOT_FOUND", Messages.get("checkin.qr_not_found"),
                    true, true, venueMatched, false, "NOT_FOUND");
        }

        if (!reservation.getTenantId().equals(payload.getTenantId())
                || reservation.getQrJti() == null || !reservation.getQrJti().equals(payload.getQrJti())) {
            return rejectedInspect("REVOKED_OR_MISMATCHED", Messages.get("checkin.qr_revoked_or_mismatched"),
                    true, true, false, false, reservation.getStatus());
        }

        if (venueMatched && !ticketPassService.hasPaymentForPass(reservation)) {
            return rejectedInspect("CANCELLED_OR_NO_SHOW", Messages.get("checkin.payment_unconfirmed"),
                    true, true, true, false, reservation.getStatus());
        }
        if (venueMatched && !checkinMode(reservation).allowsQr()) {
            return rejectedInspect("MODE_NOT_ALLOWED", Messages.get("checkin.mode_qr_disabled"),
                    true, true, true, false, reservation.getStatus());
        }
        return evaluateReservationInspect(reservation, payload.getQrJti(), venueMatched);
    }

    @Transactional
    public CheckInResponse scanQrCheckIn(String qrToken) {
        return scanQrCheckIn(qrToken, null);
    }

    @Transactional
    public CheckInResponse scanQrCheckIn(String qrToken, String phoneLast4) {
        return scanQrCheckIn(qrToken, phoneLast4, null);
    }

    @Transactional
    public CheckInResponse scanQrCheckIn(String qrToken, String phoneLast4, Long counterAmount) {
        PriceLockTokenService.QrTokenPayload payload = priceLockTokenService.verifyAndExtractQrToken(qrToken);
        SessionPrincipal scanner = rbacGuard.requireAuthenticated();

        bookingValidator.validateQrScan(payload, scanner);
        Reservation reservation = lockReservation(payload.getReservationId());
        if (!reservation.getSlotStart().equals(payload.getSlotStart())) {
            throw new ResourceNotFoundException("Reservation not found");
        }

        if (!reservation.getTenantId().equals(payload.getTenantId())
                || reservation.getQrJti() == null || !reservation.getQrJti().equals(payload.getQrJti())) {
            throw new BusinessConflictException(ErrorCode.BOOKING_QR_REVOKED_OR_MISMATCHED);
        }

        if (!checkinMode(reservation).allowsQr()) {
            throw new BusinessConflictException(Messages.get("checkin.mode_qr_disabled"));
        }
        if (phoneLast4 != null && !phoneLast4.isBlank()) {
            String expectedLast4 = ticketPassService.resolveCustomerPhoneLast4(reservation);
            if (!expectedLast4.isBlank() && !expectedLast4.equals(phoneLast4.trim())) {
                throw new BusinessConflictException(Messages.get("checkin.phone_last4_mismatch"));
            }
        }

        return completeCheckInInternal(reservation, scanner, "QR_SCAN", payload.getQrJti(), counterAmount);
    }

    @Transactional(noRollbackFor = { BusinessConflictException.class })
    public CheckInResponse verifyPinCheckIn(UUID reservationId, String rawPin, String phoneLast4) {
        return verifyPinCheckIn(reservationId, rawPin, phoneLast4, null);
    }

    @Transactional(noRollbackFor = { BusinessConflictException.class })
    public CheckInResponse verifyPinCheckIn(UUID reservationId, String rawPin, String phoneLast4, Long counterAmount) {
        SessionPrincipal staff = rbacGuard.requireAuthenticated();
        Reservation reservation = lockReservation(reservationId);

        validatePinCheckInEligibility(reservation, staff);
        if (!checkinMode(reservation).allowsPin()) {
            throw new BusinessConflictException(Messages.get("checkin.mode_pin_disabled"));
        }
        ticketPassService.requirePaymentForPass(reservation);

        Instant dbNow = dbClockRepository.now();
        if (reservation.getPinLockedUntil() != null && dbNow.isBefore(reservation.getPinLockedUntil())) {
            throw new BusinessConflictException(
                    Messages.get("checkin.pin_locked_5m"));
        }

        ticketPassService.attachSecurityCredentials(reservation);
        String candidateHash = priceLockTokenService.hashCheckInPin(reservationId, rawPin);
        if (!CryptoHashUtils.constantTimeEquals(reservation.getCheckinPinHash(), candidateHash)) {
            recordFailedPinAttempt(reservation, dbNow);
        }

        if (phoneLast4 != null && !phoneLast4.isBlank()) {
            String expectedLast4 = ticketPassService.resolveCustomerPhoneLast4(reservation);
            if (!expectedLast4.isBlank() && !expectedLast4.equals(phoneLast4.trim())) {
                throw new BusinessConflictException(Messages.get("checkin.phone_last4_mismatch"));
            }
        }

        return completeCheckInInternal(reservation, staff, "PIN_COUNTER", null, counterAmount);
    }

    @Transactional
    public CheckInResponse manualCheckIn(UUID reservationId) {
        return manualCheckIn(reservationId, null);
    }

    @Transactional
    public CheckInResponse manualCheckIn(UUID reservationId, Long counterAmount) {
        Reservation reservation = lockReservation(reservationId);

        SessionPrincipal manager = rbacGuard.requireAuthenticated();
        bookingValidator.validateManualCheckIn(reservation, manager);

        return completeCheckInInternal(reservation, manager, "MANUAL", null, counterAmount);
    }

    @Transactional
    public Reservation markNoShow(UUID reservationId) {
        Reservation reservation = lockReservation(reservationId);

        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        ResourceGroup group = resourceGroupRepository.findById(reservation.getGroupId())
                .orElseThrow(() -> new ResourceNotFoundException("ResourceGroup not found"));

        Instant dbNow = dbClockRepository.now();
        int graceMinutes = group.getNoshowGraceMinutes() != null ? group.getNoshowGraceMinutes() : 15;
        bookingValidator.validateNoShowEligibility(reservation, actor, graceMinutes, dbNow);
        ticketPassService.requirePaymentForPass(reservation);

        reservation.setStatus(ReservationStatus.NO_SHOW.name());
        reservation.setNoShowMarkedAt(dbNow);
        if (reservation.getUserId() != null) {
            userNotificationService.recordNotification(
                    reservation.getUserId(),
                    "PAYMENT",
                    Messages.vi("notif.checkin.noshow.title"),
                    Messages.en("notif.checkin.noshow.title"),
                    Messages.vi("notif.checkin.noshow.body"),
                    Messages.en("notif.checkin.noshow.body"),
                    reservationId,
                    "BOOKINGS",
                    true);
        }
        reservation.setRefundAmount(0L);
        reservation.setForfeitedAmount(reservation.getDepositAmount());
        long collectedEscrow = ticketPassService.resolveEscrowSettlementAmount(reservation);
        if (collectedEscrow > reservation.getForfeitedAmount()) {
            bookings.settleNoShowBalance(reservation, group, collectedEscrow);
        } else {
            financeLedgerService.recordNoShowForfeit(
                    reservation, group.getSportType() != null ? group.getSportType().getId() : null);
        }
        reservation = reservationRepository.save(reservation);

        auditLogService.record(
                actor.userId(),
                actor.primaryRoleCode(),
                reservation.getTenantId(),
                "RESERVATION_MARKED_NO_SHOW",
                "RESERVATION",
                reservationId.toString(),
                Map.of("forfeitedDeposit", reservation.getForfeitedAmount()));
        return reservation;
    }

    private Reservation lockReservation(UUID reservationId) {
        return reservationRepository.lockByReservationId(reservationId)
                .orElseThrow(() -> new ResourceNotFoundException("Reservation not found: " + reservationId));
    }

    private void validatePinCheckInEligibility(Reservation reservation, SessionPrincipal staff) {
        if (!staff.hasTenantRole(reservation.getTenantId(), "STAFF", "MANAGER") && !staff.hasPlatformRole("ADMIN")) {
            throw new ForbiddenAccessException(Messages.get("checkin.staff_tenant_forbidden"));
        }
        if (checkInRepository.existsByReservationId(reservation.getReservationId())
                || reservation.getPinConsumedAt() != null
                || ReservationStatus.COMPLETED.name().equals(reservation.getStatus())) {
            throw new BusinessConflictException(Messages.get("checkin.pin_already_used"));
        }
        if (!ReservationStatus.CONFIRMED.name().equals(reservation.getStatus())) {
            throw new BusinessConflictException(
                    Messages.get("checkin.status_not_confirmed", reservation.getStatus()));
        }
    }

    private void recordFailedPinAttempt(Reservation reservation, Instant now) {
        int nextAttempts = (reservation.getPinFailedAttempts() != null ? reservation.getPinFailedAttempts() : 0) + 1;
        reservation.setPinFailedAttempts(nextAttempts);
        if (nextAttempts >= MAX_PIN_ATTEMPTS) {
            reservation.setPinLockedUntil(now.plus(PIN_LOCK_DURATION));
        }
        reservationRepository.save(reservation);
        int remaining = Math.max(0, MAX_PIN_ATTEMPTS - nextAttempts);
        throw new BusinessConflictException(remaining > 0
                ? Messages.get("checkin.pin_wrong_attempts_left", remaining)
                : Messages.get("checkin.pin_locked_now"));
    }

    private QrInspectResponse evaluateReservationInspect(Reservation reservation, UUID qrJti, boolean venueMatched) {
        CheckIn existingCheckIn = checkInRepository.findByReservationId(reservation.getReservationId()).orElse(null);
        boolean alreadyUsed = existingCheckIn != null || checkInRepository.existsByQrJti(qrJti);
        boolean unused = !alreadyUsed && !ReservationStatus.COMPLETED.name().equals(reservation.getStatus());

        TicketPassSnapshot pass = ticketPassService.buildPassSnapshot(reservation);
        Instant previousScannedAt = existingCheckIn != null
                ? existingCheckIn.getScannedAt()
                : reservation.getCheckedInAt();

        if (!venueMatched) {
            return inspectFromSnapshot(pass, qrJti, false, "WRONG_VENUE",
                    Messages.get("checkin.qr_wrong_venue"),
                    false, unused, reservation.getStatus(), previousScannedAt);
        }
        if (alreadyUsed || ReservationStatus.COMPLETED.name().equals(reservation.getStatus())) {
            return inspectFromSnapshot(pass, qrJti, false, "ALREADY_USED",
                    Messages.get("checkin.qr_already_used"),
                    true, false, reservation.getStatus(), previousScannedAt);
        }
        if (!ReservationStatus.CONFIRMED.name().equals(reservation.getStatus())) {
            return inspectFromSnapshot(pass, qrJti, false, "CANCELLED_OR_NO_SHOW",
                    Messages.get("checkin.qr_inactive_status", reservation.getStatus()),
                    true, false, reservation.getStatus(), null);
        }
        ResourceGroup group = resourceGroupRepository.findById(reservation.getGroupId()).orElse(null);
        long onlineDue = group != null && reservation.requiresOnlineBalance(group)
                ? reservation.getLockedPrice() - ticketPassService.resolveEscrowSettlementAmount(reservation) : 0;
        if (onlineDue > 0) {
            return inspectFromSnapshot(pass, qrJti, false, "BALANCE_UNPAID",
                    Messages.get("checkin.qr_balance_unpaid", onlineDue),
                    true, true, reservation.getStatus(), null);
        }

        return inspectFromSnapshot(pass, qrJti, true, "VALID_READY",
                Messages.get("checkin.qr_valid_ready"),
                true, true, reservation.getStatus(), null);
    }

    private QrInspectResponse inspectFromSnapshot(
            TicketPassSnapshot pass,
            UUID qrJti,
            boolean valid,
            String verdictCode,
            String verdictMessage,
            boolean venueMatched,
            boolean unused,
            String status,
            Instant previousScannedAt) {
        return TicketAndCheckInBuilder.acceptedInspect(
                valid, verdictCode, verdictMessage, venueMatched, unused, pass, qrJti, status, previousScannedAt);
    }

    private QrInspectResponse rejectedInspect(
            String verdictCode,
            String message,
            boolean sigValid,
            boolean notExpired,
            boolean venueMatched,
            boolean unused,
            String status) {
        return TicketAndCheckInBuilder.rejectedInspect(
                verdictCode, message, sigValid, notExpired, venueMatched, unused, status);
    }

    private CheckInResponse completeCheckInInternal(
            Reservation reservation,
            SessionPrincipal actor,
            String method,
            UUID qrJti, Long counterAmount) {
        if (reservation.getPolicySnapshot() != null
                && "METERED".equals(reservation.getPolicySnapshot().get("rentalMode"))) {
            throw new BusinessConflictException(ErrorCode.METERED_REQUIRES_START_STOP);
        }
        ticketPassService.requirePaymentForPass(reservation);
        ReservationStatus.valueOf(reservation.getStatus()).assertCanTransitionTo(ReservationStatus.COMPLETED);
        ResourceGroup group = resourceGroupRepository.findById(reservation.getGroupId())
                .orElseThrow(() -> new ResourceNotFoundException("ResourceGroup not found"));

        Instant now = dbClockRepository.now();
        balances.requireNoActiveAttempt(reservation, now);
        if (reservation.requiresOnlineBalance(group)) {
            long paid = ticketPassService.resolveEscrowSettlementAmount(reservation);
            long remaining = Math.max(0L, reservation.getLockedPrice() - paid);
            if (remaining > 0) {
                throw new BusinessConflictException(ErrorCode.BALANCE_ONLINE_REQUIRED, Messages.get("checkin.balance_online_required", remaining));
            }
        }
        long dueAtCounter = Math.max(0, reservation.getLockedPrice() - ticketPassService.resolveTotalPaidAmount(reservation));
        boolean needsReceipt = dueAtCounter > 0;
        if ((needsReceipt && counterAmount == null) || (counterAmount != null && counterAmount != dueAtCounter)) {
            throw new BusinessConflictException(Messages.get("checkin.counter_amount_mismatch", dueAtCounter));
        }
        if (counterAmount != null && counterAmount > 0) {
            financeLedgerService.recordCounterReceipt(reservation, counterAmount, actor.userId());
        }
        if ("PIN_COUNTER".equals(method) || "QR_SCAN".equals(method)) {
            reservation.setPinFailedAttempts(0);
            reservation.setPinLockedUntil(null);
            reservation.setPinConsumedAt(now);
        }
        CheckIn checkIn = checkInRepository.save(CheckIn.builder()
                .tenantId(reservation.getTenantId())
                .reservationId(reservation.getReservationId())
                .slotStart(reservation.getSlotStart())
                .qrJti(qrJti)
                .scannedBy(actor.userId())
                .method(method)
                .build());

        reservation.setStatus(ReservationStatus.COMPLETED.name());
        reservation.setCheckedInAt(now);
        reservationRepository.save(reservation);

        long collectedEscrow = ticketPassService.resolveEscrowSettlementAmount(reservation);
        financeLedgerService.recordRentalCompleted(
                reservation,
                group.getSportType() != null ? group.getSportType().getId() : null,
                collectedEscrow,
                balances.commissionBasis(reservation, collectedEscrow));

        auditLogService.record(
                actor.userId(),
                actor.primaryRoleCode(),
                reservation.getTenantId(),
                "RESERVATION_CHECKED_IN",
                "CHECK_IN",
                checkIn.getId().toString(),
                Map.of("reservationId", reservation.getReservationId().toString(), "method", method));

        if (reservation.getUserId() != null) {
            long counterCollected = counterAmount == null ? 0 : counterAmount;
            userNotificationService.recordNotification(
                    reservation.getUserId(),
                    "TICKET_QR",
                    Messages.vi("notif.checkin.completed.title", group.getName()),
                    Messages.en("notif.checkin.completed.title", group.getName()),
                    Messages.vi("notif.checkin.completed.body", counterCollected),
                    Messages.en("notif.checkin.completed.body", counterCollected),
                    reservation.getReservationId(),
                    "BOOKINGS",
                    false);
        }

        return new CheckInResponse(
                checkIn.getId(),
                reservation.getReservationId(),
                reservation.getTenantId(),
                method,
                reservation.getStatus(),
                checkIn.getScannedAt() != null ? checkIn.getScannedAt() : now);
    }

    private com.yieldengine.enums.CheckinMode checkinMode(Reservation reservation) {
        ResourceGroup group = resourceGroupRepository.findById(reservation.getGroupId())
                .orElseThrow(() -> new ResourceNotFoundException("ResourceGroup not found"));
        return com.yieldengine.enums.CheckinMode.resolve(group.resolveEffectiveCheckinMode());
    }
}
