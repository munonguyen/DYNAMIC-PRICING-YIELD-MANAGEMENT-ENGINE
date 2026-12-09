package com.yieldengine.service;

import com.yieldengine.id.UuidV7;

import com.yieldengine.exception.ErrorCode;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.dto.SlotOccupancyChangedEvent;
import com.yieldengine.record.account.AccountActivityNotificationEvent;
import com.yieldengine.record.ops.CancelBookingResponse;
import com.yieldengine.record.ops.ConfirmPayAtVenueRequest;
import com.yieldengine.record.ops.PaymentWebhookRequest;
import com.yieldengine.record.ops.CreateQrPaymentRequest;
import com.yieldengine.dto.request.HoldSlotRequest;
import com.yieldengine.dto.response.HoldSlotResponse;
import com.yieldengine.entity.*;
import com.yieldengine.enums.ReservationStatus;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.SlotUnavailableException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.mapper.BookingMapper;
import com.yieldengine.repository.*;
import com.yieldengine.repository.custom.DbClockRepositoryCustom;
import com.yieldengine.repository.custom.DbClockRepositoryCustomImpl;
import com.yieldengine.security.AuthContext;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.record.marketplace.OperatingHoursWindow;
import com.yieldengine.service.policy.CancellationRefundPolicyEvaluator;
import com.yieldengine.utils.CommonTextAndPageUtils;
import com.yieldengine.utils.CryptoHashUtils;
import com.yieldengine.utils.TimeAndRangeUtils;
import com.yieldengine.validate.BookingAndOpsValidator;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Service
public class BookingOrchestratorService {

    private final ResourceGroupRepository resourceGroupRepository;
    private final TimeSlotRepository timeSlotRepository;
    private final SlotInventoryRepository slotInventoryRepository;
    private final UnitRepository unitRepository;
    private final UnitTimeLockRepository unitTimeLockRepository;
    private final BookingRepository bookingRepository;
    private final ReservationRepository reservationRepository;
    private final PaymentRepository paymentRepository;
    private final LegacyPaymentHistoryRepository legacyHistory;
    private final ConsumedTokenRepository consumedTokenRepository;
    private final IdempotencyKeyRepository idempotencyKeyRepository;
    private final OutboxEventRepository outboxEventRepository;
    private final PriceLockTokenService priceLockTokenService;
    private final TicketPassService ticketPassService;
    private final PricingEngineService pricingEngineService;
    private final CancellationRefundPolicyEvaluator policyEvaluator;
    private final FinanceLedgerService financeLedgerService;
    private final AuditLogService auditLogService;
    private final BookingAndOpsValidator bookingValidator;
    private final BookingMapper bookingMapper;
    private final ApplicationEventPublisher eventPublisher;
    private final DbClockRepositoryCustom dbClockRepository;
    private final ObjectMapper objectMapper;
    private final ContactVerificationService contactVerification;

    @Value("${pricing.hold.regrant-grace-minutes:15}")
    private int regrantGraceMinutes = 15;

    @Autowired
    public BookingOrchestratorService(
            ResourceGroupRepository resourceGroupRepository,
            TimeSlotRepository timeSlotRepository,
            SlotInventoryRepository slotInventoryRepository,
            UnitRepository unitRepository,
            UnitTimeLockRepository unitTimeLockRepository,
            BookingRepository bookingRepository,
            ReservationRepository reservationRepository,
            PaymentRepository paymentRepository,
            LegacyPaymentHistoryRepository legacyHistory,
            ConsumedTokenRepository consumedTokenRepository,
            IdempotencyKeyRepository idempotencyKeyRepository,
            OutboxEventRepository outboxEventRepository,
            PriceLockTokenService priceLockTokenService,
            TicketPassService ticketPassService,
            PricingEngineService pricingEngineService,
            CancellationRefundPolicyEvaluator policyEvaluator,
            FinanceLedgerService financeLedgerService,
            AuditLogService auditLogService,
            BookingAndOpsValidator bookingValidator,
            BookingMapper bookingMapper,
            ApplicationEventPublisher eventPublisher,
            DbClockRepositoryCustom dbClockRepository,
            ObjectMapper objectMapper,
            ContactVerificationService contactVerification
    ) {
        this.resourceGroupRepository = resourceGroupRepository;
        this.timeSlotRepository = timeSlotRepository;
        this.slotInventoryRepository = slotInventoryRepository;
        this.unitRepository = unitRepository;
        this.unitTimeLockRepository = unitTimeLockRepository;
        this.bookingRepository = bookingRepository;
        this.reservationRepository = reservationRepository;
        this.paymentRepository = paymentRepository;
        this.legacyHistory = legacyHistory;
        this.consumedTokenRepository = consumedTokenRepository;
        this.idempotencyKeyRepository = idempotencyKeyRepository;
        this.outboxEventRepository = outboxEventRepository;
        this.priceLockTokenService = priceLockTokenService;
        this.ticketPassService = ticketPassService;
        this.pricingEngineService = pricingEngineService;
        this.policyEvaluator = policyEvaluator;
        this.financeLedgerService = financeLedgerService;
        this.auditLogService = auditLogService;
        this.bookingValidator = bookingValidator;
        this.bookingMapper = bookingMapper;
        this.eventPublisher = eventPublisher;
        this.dbClockRepository = dbClockRepository;
        this.objectMapper = objectMapper;
        this.contactVerification = contactVerification;
    }

    BookingOrchestratorService(
            ResourceGroupRepository resourceGroupRepository,
            TimeSlotRepository timeSlotRepository,
            SlotInventoryRepository slotInventoryRepository,
            UnitRepository unitRepository,
            UnitTimeLockRepository unitTimeLockRepository,
            BookingRepository bookingRepository,
            ReservationRepository reservationRepository,
            PaymentRepository paymentRepository,
            LegacyPaymentHistoryRepository legacyHistory,
            ConsumedTokenRepository consumedTokenRepository,
            IdempotencyKeyRepository idempotencyKeyRepository,
            OutboxEventRepository outboxEventRepository,
            PriceLockTokenService priceLockTokenService,
            TicketPassService ticketPassService,
            PricingEngineService pricingEngineService,
            CancellationRefundPolicyEvaluator policyEvaluator,
            FinanceLedgerService financeLedgerService,
            AuditLogService auditLogService,
            BookingAndOpsValidator bookingValidator,
            BookingMapper bookingMapper,
            ApplicationEventPublisher eventPublisher,
            JdbcTemplate jdbcTemplate,
            ObjectMapper objectMapper,
            ContactVerificationService contactVerification
    ) {
        this(
                resourceGroupRepository, timeSlotRepository, slotInventoryRepository,
                unitRepository, unitTimeLockRepository, bookingRepository,
                reservationRepository, paymentRepository, legacyHistory,
                consumedTokenRepository, idempotencyKeyRepository, outboxEventRepository,
                priceLockTokenService, ticketPassService, pricingEngineService,
                policyEvaluator, financeLedgerService, auditLogService,
                bookingValidator, bookingMapper, eventPublisher,
                new DbClockRepositoryCustomImpl(jdbcTemplate), objectMapper, contactVerification
        );
    }

    @Transactional
    public HoldSlotResponse holdSlot(HoldSlotRequest request, String headerIdempotencyKey) {
        ResourceGroup group = resourceGroupRepository.findById(request.getGroupId())
                .orElseThrow(() -> new ResourceNotFoundException("ResourceGroup not found: " + request.getGroupId()));
        Tenant tenant = group.getTenant();
        UUID tenantId = tenant.getId();

        String idemKey = CommonTextAndPageUtils.resolveFirstNonBlank(headerIdempotencyKey, request.getIdempotencyKey());
        UUID requestedUnit = request.getUnitId();
        int durationSlots;
        if (group.getRentalMode() == com.yieldengine.enums.RentalMode.METERED) {
            if (group.getSlotMinutes() == null || group.getSlotMinutes() != 60) {
                throw new BusinessConflictException(ErrorCode.METERED_POLICY_INVALID);
            }
            durationSlots = group.resolvedMaxDurationHours();
            // METERED reserves this whole interval for capacity protection; billing is based on START/STOP.
            request.setDurationSlots(durationSlots);
        } else {
            durationSlots = request.resolvedDurationSlots();
        }
        String requestHash = CryptoHashUtils.sha256Hex(
                group.getId() + "|" + request.getSlotStart() + "|" + request.getUserId() + "|" + request.getPriceLockToken()
                + (requestedUnit == null ? "" : "|" + requestedUnit)
                + (durationSlots > 1 ? "|dur=" + durationSlots : "")
        );

        if (idemKey != null) {
            // Serialize retries for this key before either request can allocate a unit or consume the quote.
            reservationRepository.acquireIdempotencyAdvisoryLock(tenantId, idemKey);
            Optional<IdempotencyKey> existingIdem = idempotencyKeyRepository.findById(new IdempotencyKeyId(tenantId, idemKey));
            if (existingIdem.isPresent()) {
                bookingValidator.validateIdempotencyPayloadMatch(existingIdem.get().getRequestHash(), requestHash);
                return objectMapper.convertValue(existingIdem.get().getResponseBody(), HoldSlotResponse.class);
            }
        }

        PriceLockTokenService.TokenPayload payload = priceLockTokenService.verifyAndExtract(request.getPriceLockToken());
        bookingValidator.validateTokenTargetAndReplay(payload, request);

        Instant now = dbClockRepository.now();
        TimeSlotSequenceHelper.validateAdvanceHorizon(group, request.getSlotStart(), now);
        List<TimeSlot> consecutiveSlots = TimeSlotSequenceHelper.resolveConsecutiveSlots(
                timeSlotRepository, group, request.getSlotStart(), durationSlots, true
        );
        TimeSlot firstSlot = consecutiveSlots.get(0);
        Instant blockEnd = consecutiveSlots.get(consecutiveSlots.size() - 1).getSlotEnd();

        if (!OperatingHoursWindow.scheduleCovers(group.getOperatingHours(), request.getSlotStart(), blockEnd,
                TimeAndRangeUtils.resolveZoneId(group.getTimezone()))) {
            throw new BusinessConflictException(ErrorCode.VENUE_CLOSED);
        }

        InventoryService.requireOpenForBooking(group, firstSlot, now);
        Unit unit = requestedUnit == null
                ? unitRepository.findAndLockFirstAvailableUnit(group.getId(), request.getSlotStart(), blockEnd)
                    .orElseThrow(() -> new SlotUnavailableException(Messages.get("booking.no_unit_for_duration", durationSlots)))
                : unitRepository.findAndLockAvailableUnit(group.getId(), requestedUnit, request.getSlotStart(), blockEnd)
                    .orElseThrow(() -> new SlotUnavailableException(Messages.get("booking.selected_unit_unavailable", durationSlots)));

        unitTimeLockRepository.deleteExpiredHoldLocksForUnit(unit.getId());

        UUID reservationId = UuidV7.next();
        int ttlSeconds = group.getHoldTtlSeconds() != null ? group.getHoldTtlSeconds() : 600;
        boolean meteredRental = group.getRentalMode() == com.yieldengine.enums.RentalMode.METERED;
        short depositPercent = meteredRental ? (short) 100
                : group.getDepositPercent() != null ? group.getDepositPercent() : 0;
        long depositAmount = policyEvaluator.calculateDepositAmount(payload.getLockedPrice(), depositPercent);
        Map<String, Object> policySnapshot = policyEvaluator.createPolicySnapshot(group.getCancellationPolicy(), depositPercent);
        Map<String, Object> pricingAudit = bookingMapper.buildPricingAudit(payload, now);

        UUID resolvedUserUuid = AuthContext.current()
                .map(SessionPrincipal::userId)
                .orElseGet(() -> CommonTextAndPageUtils.parseUuidOrNull(request.getUserId()));
        Short sport = group.getSportType() == null ? null : group.getSportType().getId();
        BigDecimal rate = financeLedgerService.resolveCommissionRate(tenantId, sport, now, false);
        policySnapshot.put("rentalCommissionPct", rate);
        policySnapshot.put("forfeitCommissionPct", financeLedgerService.resolveCommissionRate(tenantId, sport, now, true));
        policySnapshot.put("balancePaymentMode", meteredRental ? "FULL_PREPAY" : group.getBalancePaymentMode());
        policySnapshot.put("rentalMode", group.getRentalMode() != null ? group.getRentalMode().name() : "FIXED_SLOT");
        if (group.getRentalMode() == com.yieldengine.enums.RentalMode.METERED) {
            policySnapshot.put("meteredHourlyRateVnd", group.getMeteredHourlyRateVnd());
            policySnapshot.put("meteredBillingIncrementMinutes", group.getMeteredBillingIncrementMinutes());
            policySnapshot.put("meteredMinimumBillableMinutes", group.getMeteredMinimumBillableMinutes());
            policySnapshot.put("meteredMaximumDurationHours", group.resolvedMaxDurationHours());
        }
        policySnapshot.put("locale", Messages.currentLocale().toLanguageTag());
        String initialStatus = ReservationStatus.HELD.name();
        String lockKind = "HOLD";
        Instant holdExpiresAt = now.plusSeconds(ttlSeconds);
        Instant confirmedAt = null;
        UUID qrJti = null;

        Booking booking = Booking.builder()
                .tenant(tenant)
                .userId(CommonTextAndPageUtils.uuidOrDeterministicFromText(resolvedUserUuid, request.getUserId()))
                .status("PENDING")
                .currency(group.getCurrency())
                .totalAmount(payload.getLockedPrice())
                .depositTotal(depositAmount)
                .idempotencyKey(idemKey)
                .expiresAt(holdExpiresAt)
                .build();
        booking = bookingRepository.save(booking);

        String periodRange = TimeAndRangeUtils.toHalfOpenTstzRange(request.getSlotStart(), blockEnd);
        UnitTimeLock lock = bookingMapper.toUnitTimeLock(
                tenantId, unit, request.getSlotStart(), periodRange, lockKind, reservationId, holdExpiresAt
        );
        unitTimeLockRepository.save(lock);

        Reservation reservation = bookingMapper.toReservation(
                request,
                tenantId,
                resolvedUserUuid,
                booking.getId(),
                payload,
                unit,
                reservationId,
                initialStatus,
                depositAmount,
                holdExpiresAt,
                confirmedAt,
                qrJti,
                blockEnd,
                pricingAudit,
                policySnapshot
        );
        reservationRepository.save(reservation);

        ConsumedToken consumedToken = bookingMapper.toConsumedToken(payload, tenantId, resolvedUserUuid, reservationId);
        consumedTokenRepository.save(consumedToken);

        for (TimeSlot coveredSlot : consecutiveSlots) {
            int updated = slotInventoryRepository.incrementHeldCountIfAvailable(request.getGroupId(), coveredSlot.getSlotStart());
            if (updated == 0) {
                throw new SlotUnavailableException(Messages.get("booking.slot_sold_out"));
            }
            emitOccupancyOutboxAndEvent(tenantId, request.getGroupId(), coveredSlot.getSlotStart(), reservationId, now);
        }

        String qrToken = null;

        HoldSlotResponse response = bookingMapper.toHoldSlotResponse(reservation, request.getUserId(), qrToken);

        eventPublisher.publishEvent(new AccountActivityNotificationEvent(
                resolvedUserUuid,
                "HOLD_TIMER",
                Messages.vi("notif.booking.hold_timer.title", unit.getUnitNumber(), group.getName()),
                Messages.en("notif.booking.hold_timer.title", unit.getUnitNumber(), group.getName()),
                Messages.vi("notif.booking.hold_timer.body"),
                Messages.en("notif.booking.hold_timer.body"),
                reservationId,
                "PAYMENTS"));

        if (idemKey != null) {
            Map<String, Object> responseMap = objectMapper.convertValue(response, new TypeReference<>() {});
            idempotencyKeyRepository.save(IdempotencyKey.builder()
                    .id(new IdempotencyKeyId(tenantId, idemKey))
                    .requestHash(requestHash)
                    .responseCode((short) 201)
                    .responseBody(responseMap)
                    .build());
        }

        log.info("Reserved unit {} for user {} (status={}, lockedPrice={}, deposit={})",
                unit.getUnitNumber(), request.getUserId(), initialStatus, payload.getLockedPrice(), depositAmount);
        return response;
    }

    @Transactional
    public HoldSlotResponse holdSlot(HoldSlotRequest request) {
        return holdSlot(request, request.getIdempotencyKey());
    }

    @Transactional
    public Reservation prepareGatewayPayment(UUID reservationId, UUID userId) {
        Reservation reservation = lockReservation(reservationId);
        requireOwner(reservation, userId);
        Instant now = dbClockRepository.now();
        if (!ReservationStatus.HELD.name().equals(reservation.getStatus())
                || reservation.getHoldExpiresAt() == null || !reservation.getHoldExpiresAt().isAfter(now)
                || !reservation.getSlotStart().isAfter(now)) {
            throw new BusinessConflictException(Messages.get("booking.payment_only_active_hold"));
        }
        if (legacyHistory.hasPending(reservationId)
                || paymentRepository.existsByBookingIdAndProviderInAndStatus(
                        reservation.getBookingId(), List.of("PAYOS"), "PENDING")) {
            throw new BusinessConflictException(Messages.get("booking.pending_payment_exists"));
        }
        return reservation;
    }

    @Transactional
    public void beginQrPayment(CreateQrPaymentRequest request, UUID userId, String provider, String orderId) {
        Reservation reservation = prepareGatewayPayment(request.reservationId(), userId);
        validateGatewayAmount(reservation, request.amount());
        validateTenantPaymentPolicy(reservation, provider, request.amount());
        updateBookingContactDetails(request.reservationId(), userId, request.customerName(), request.customerPhone(),
                request.customerEmail(), request.needVatInvoice(), request.vatCompanyName(), request.vatTaxCode(),
                request.bookingNote());
        Booking booking = bookingRepository.findById(reservation.getBookingId()).orElseThrow();
        paymentRepository.save(Payment.builder().tenant(booking.getTenant()).booking(booking)
                .provider(provider).providerRef(orderId).amount(request.amount()).currency(booking.getCurrency())
                .paymentType(resolvePaymentTypeForAmount(reservation, request.amount())).status("PENDING").build());
    }

    public void validateTenantPaymentPolicy(Reservation reservation, String provider, Long requestedAmount) {
        if (reservation == null || reservation.getGroupId() == null) {
            return;
        }
        ResourceGroup group = resourceGroupRepository.findById(reservation.getGroupId())
                .orElseThrow(() -> new ResourceNotFoundException("ResourceGroup not found"));
        List<String> accepted = group.getTenant().resolveAcceptedPaymentProviders();
        if (!accepted.contains(provider)) {
            throw new BusinessConflictException(ErrorCode.PAYMENT_PROVIDER_NOT_ENABLED, Messages.get("booking.payment_provider_not_enabled", provider));
        }
        if ("FULL_PREPAY".equals(reservation.balanceMode(group))
                && reservation.getLockedPrice() != null
                && reservation.getLockedPrice() > 0
                && requestedAmount != null
                && requestedAmount < reservation.getLockedPrice()) {
            throw new IllegalArgumentException(
                    Messages.get("booking.full_prepay_required", reservation.getLockedPrice())
            );
        }
    }

    public Instant resolveBalanceDeadline(Reservation reservation) {
        ResourceGroup group = resourceGroupRepository.findById(reservation.getGroupId())
                .orElseThrow(() -> new ResourceNotFoundException("ResourceGroup not found"));
        int grace = group.getNoshowGraceMinutes() == null ? 15 : group.getNoshowGraceMinutes();
        return reservation.getSlotStart().plus(java.time.Duration.ofMinutes(grace));
    }

    @Transactional
    public void savePaymentQr(UUID reservationId, String provider, String orderId, String qrPayload,
                              boolean sandbox, Map<String, Object> metadata) {
        Reservation reservation = lockReservation(reservationId);
        paymentRepository.findByProviderAndProviderRef(provider, orderId)
                .filter(payment -> reservation.getBookingId().equals(payment.getBooking().getId()))
                .filter(payment -> "PENDING".equals(payment.getStatus()))
                .ifPresent(payment -> {
                    payment.setCheckoutQrPayload(qrPayload);
                    payment.setCheckoutQrSandbox(sandbox);
                    payment.setRawPayload(metadata);
                });
    }

    @Transactional
    public void markQrCreateRejected(UUID reservationId, String provider, String orderId) {
        Reservation reservation = lockReservation(reservationId);
        paymentRepository.findByProviderAndProviderRef(provider, orderId)
                .filter(payment -> reservation.getBookingId().equals(payment.getBooking().getId()))
                .filter(payment -> "PENDING".equals(payment.getStatus()))
                .ifPresent(payment -> payment.setStatus("FAILED"));
    }

    @Transactional
    public Reservation processPaymentWebhook(PaymentWebhookRequest webhook) {
        if (!List.of("PAYOS").contains(webhook.provider())) {
            throw new IllegalArgumentException(Messages.get("booking.provider_not_supported"));
        }
        Reservation reservation = lockReservation(webhook.reservationId());
        if (webhook.slotStart() != null && !webhook.slotStart().equals(reservation.getSlotStart())) {
            throw new IllegalArgumentException(Messages.get("booking.slot_mismatch"));
        }
        var existing = paymentRepository.findByProviderAndProviderRef(webhook.provider(), webhook.providerRef());
        if (existing.isEmpty()) {
            throw new BusinessConflictException(Messages.get("booking.payment_session_not_found"));
        }
        if (existing.isPresent()) {
            Payment payment = existing.get();
            if (reservation.getBookingId() == null || !reservation.getBookingId().equals(payment.getBooking().getId())
                    || !java.util.Objects.equals(payment.getAmount(), webhook.amount())) {
                throw new BusinessConflictException(Messages.get("booking.payment_mismatch"));
            }
            if (!"PENDING".equals(payment.getStatus())) {
                return reservation;
            }
        }

        ResourceGroup group = resourceGroupRepository.findById(reservation.getGroupId())
                .orElseThrow(() -> new ResourceNotFoundException("ResourceGroup not found"));
        Booking booking = ensureBookingLinked(reservation, group);
        Instant now = dbClockRepository.now();
        boolean isBalancePayment = existing.isPresent() && "BALANCE".equals(existing.get().getPaymentType());
        if (!isBalancePayment) {
            validateGatewayAmount(reservation, webhook.amount());
        }
        String paymentType = isBalancePayment ? "BALANCE" : resolvePaymentTypeForAmount(reservation, webhook.amount());
        Payment payment = existing.orElseGet(() -> Payment.builder().tenant(group.getTenant()).booking(booking)
                .provider(webhook.provider()).providerRef(webhook.providerRef()).amount(webhook.amount())
                .currency(booking.getCurrency()).paymentType(paymentType).build());
        payment.setGatewayVerifiedAt(now);
        payment.setCheckoutQrPayload(null);
        payment.setCheckoutQrSandbox(null);

        if (!"SUCCESS".equalsIgnoreCase(webhook.status())) {
            payment.setStatus("FAILED");
            paymentRepository.save(payment);
            eventPublisher.publishEvent(new AccountActivityNotificationEvent(
                    reservation.getUserId(),
                    "PAYMENT",
                    Messages.vi("notif.booking.payment_failed.title"),
                    Messages.en("notif.booking.payment_failed.title"),
                    Messages.vi("notif.booking.payment_failed.body", webhook.provider(), webhook.providerRef()),
                    Messages.en("notif.booking.payment_failed.body", webhook.provider(), webhook.providerRef()),
                    reservation.getReservationId(),
                    "PAYMENTS"
            ));
            return reservation;
        }

        if (isBalancePayment) {
            int grace = group.getNoshowGraceMinutes() == null ? 15 : group.getNoshowGraceMinutes();
            Instant balanceDeadline = reservation.getSlotStart().plus(java.time.Duration.ofMinutes(grace));
            long remainingDue = Math.max(0L, reservation.getLockedPrice()
                    - paymentRepository.sumSuccessfulPaidByBookingId(booking.getId()));
            boolean balanceValid = ReservationStatus.CONFIRMED.name().equals(reservation.getStatus())
                    && (payment.getCheckoutQrExpiresAt() == null || !now.isAfter(payment.getCheckoutQrExpiresAt()))
                    && now.isBefore(balanceDeadline)
                    && remainingDue == payment.getAmount();
            payment.setStatus(balanceValid ? "SUCCESS" : "REVIEW_REQUIRED");
            Payment savedBalance = paymentRepository.save(payment);
            if (balanceValid) {
                financeLedgerService.recordBalanceCollected(reservation, savedBalance);
                eventPublisher.publishEvent(new AccountActivityNotificationEvent(
                        reservation.getUserId(),
                        "PAYMENT",
                        Messages.vi("notif.booking.balance_paid.title"),
                        Messages.en("notif.booking.balance_paid.title"),
                        Messages.vi("notif.booking.balance_paid.body", savedBalance.getAmount(), savedBalance.getProvider(), savedBalance.getProviderRef(), group.getName()),
                        Messages.en("notif.booking.balance_paid.body", savedBalance.getAmount(), savedBalance.getProvider(), savedBalance.getProviderRef(), group.getName()),
                        reservation.getReservationId(),
                        "BOOKINGS"
                ));
            } else {
                eventPublisher.publishEvent(new AccountActivityNotificationEvent(
                        reservation.getUserId(),
                        "PAYMENT",
                        Messages.vi("notif.booking.balance_review.title"),
                        Messages.en("notif.booking.balance_review.title"),
                        Messages.vi("notif.booking.payment_review.body", savedBalance.getProviderRef(), savedBalance.getAmount()),
                        Messages.en("notif.booking.payment_review.body", savedBalance.getProviderRef(), savedBalance.getAmount()),
                        reservation.getReservationId(),
                        "PAYMENTS"
                ));
            }
            return reservation;
        }

        ReservationStatus state = ReservationStatus.valueOf(reservation.getStatus());
        if (state == ReservationStatus.HELD && !reservation.getHoldExpiresAt().isAfter(now)) {
            reservation.setStatus(ReservationStatus.EXPIRED.name());
            reservationRepository.save(reservation);
            unitTimeLockRepository.findByReservationId(reservation.getReservationId())
                    .filter(lock -> "HOLD".equals(lock.getKind())).ifPresent(unitTimeLockRepository::delete);
            unitTimeLockRepository.flush();
            for (Instant slotStart : resolveCoveredSlotStarts(reservation, group)) {
                slotInventoryRepository.releaseHold(reservation.getGroupId(), slotStart);
                emitOccupancyOutboxAndEvent(reservation.getTenantId(), reservation.getGroupId(),
                        slotStart, reservation.getReservationId(), now);
            }
            state = ReservationStatus.EXPIRED;
        }

        boolean confirmed = false;
        if (state == ReservationStatus.HELD && reservation.getSlotStart().isAfter(now)) {
            confirmActiveHold(reservation, booking, group, now);
            confirmed = true;
        } else if (state == ReservationStatus.EXPIRED
                && reservation.getSlotStart().isAfter(now)
                && isWithinRegrantGrace(reservation, now)) {
            if (tryRegrantExpiredHold(reservation, group, now)) {
                booking.setStatus("CONFIRMED");
                bookingRepository.save(booking);
                for (Instant slotStart : resolveCoveredSlotStarts(reservation, group)) {
                    emitOccupancyOutboxAndEvent(reservation.getTenantId(), reservation.getGroupId(),
                            slotStart, reservation.getReservationId(), now);
                }
                confirmed = true;
            }
        }
        payment.setStatus(confirmed ? "SUCCESS" : "REVIEW_REQUIRED");
        Payment saved = paymentRepository.save(payment);
        if (confirmed) {
            financeLedgerService.recordDepositCollected(reservation, saved);
            queueQrTicketEmailIfAddressPresent(reservation, booking);
            eventPublisher.publishEvent(new AccountActivityNotificationEvent(
                    reservation.getUserId(),
                    "TICKET_QR",
                    Messages.vi("notif.booking.deposit_paid.title"),
                    Messages.en("notif.booking.deposit_paid.title"),
                    Messages.vi("notif.booking.deposit_paid.body", saved.getAmount(), saved.getProvider(), saved.getProviderRef(), group.getName()),
                    Messages.en("notif.booking.deposit_paid.body", saved.getAmount(), saved.getProvider(), saved.getProviderRef(), group.getName()),
                    reservation.getReservationId(),
                    "BOOKINGS"
            ));
        } else {
            log.warn("Provider confirmed a payment requiring reconciliation provider={} ref={} reservation={}",
                    payment.getProvider(), payment.getProviderRef(), reservation.getReservationId());
            eventPublisher.publishEvent(new AccountActivityNotificationEvent(
                    reservation.getUserId(),
                    "PAYMENT",
                    Messages.vi("notif.booking.payment_review.title"),
                    Messages.en("notif.booking.payment_review.title"),
                    Messages.vi("notif.booking.payment_review.body", payment.getProviderRef(), saved.getAmount()),
                    Messages.en("notif.booking.payment_review.body", payment.getProviderRef(), saved.getAmount()),
                    reservation.getReservationId(),
                    "PAYMENTS"
            ));
        }
        return reservation;
    }

    private void validateGatewayAmount(Reservation reservation, Long amount) {
        if (amount == null || amount <= 0 || (!amount.equals(reservation.getDepositAmount())
                && !amount.equals(reservation.getLockedPrice()))) {
            throw new IllegalArgumentException(Messages.get("booking.amount_mismatch"));
        }
    }

    private Reservation lockReservation(UUID reservationId) {
        return reservationRepository.lockByReservationId(reservationId)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("booking.not_found")));
    }

    static void requireOwner(Reservation reservation, UUID userId) {
        if (!userId.equals(reservation.getUserId())) {
            throw new ForbiddenAccessException(Messages.get("booking.payment_owner_only"));
        }
    }

    @Transactional
    public CancelBookingResponse cancelReservationWithPolicy(UUID reservationId, Instant slotStartHint, String reason) {
        Reservation reservation = lockReservation(reservationId);
        if (slotStartHint != null && !slotStartHint.equals(reservation.getSlotStart())) {
            throw new IllegalArgumentException(Messages.get("booking.slot_mismatch"));
        }
        ReservationStatus currentStatus = ReservationStatus.valueOf(reservation.getStatus());
        SessionPrincipal actor = AuthContext.current().orElse(null);
        bookingValidator.validateCancellationPermission(reservation, actor);

        if (currentStatus == ReservationStatus.CANCELLED) {
            return new CancelBookingResponse(
                    reservationId,
                    reservation.getStatus(),
                    reservation.getDepositAmount(),
                    reservation.getRefundAmount(),
                    reservation.getForfeitedAmount(),
                    0,
                    false,
                    reservation.getCancelledAt()
            );
        }

        currentStatus.assertCanTransitionTo(ReservationStatus.CANCELLED);
        if(reservationRepository.hasActivePaymentSaga(reservationId))
            throw new BusinessConflictException("Reconcile or cancel the active payment attempt before releasing this reservation.");

        boolean venueInitiated = actor != null
                && (actor.hasPlatformRole("ADMIN") || actor.hasTenantRole(reservation.getTenantId(), "MANAGER"));
        String actorRole = actor == null ? "USER" : (actor.hasPlatformRole("ADMIN") ? "ADMIN"
                : (actor.hasTenantRole(reservation.getTenantId(), "MANAGER") ? "MANAGER" : "USER"));
        UUID actorId = actor != null ? actor.userId() : null;

        ResourceGroup group = resourceGroupRepository.findById(reservation.getGroupId())
                .orElseThrow(() -> new ResourceNotFoundException("ResourceGroup not found"));

        Instant dbNow = dbClockRepository.now();
        long refundAmount = 0L;
        long forfeitedAmount = 0L;
        int appliedPercent = 0;

        long collectedOnlineAmount = resolveCollectedOnlineAmount(reservation);
        if (currentStatus == ReservationStatus.CONFIRMED && collectedOnlineAmount > 0) {
            long prePaidBalance = Math.max(0L, collectedOnlineAmount - reservation.getDepositAmount());
            if (reservation.getDepositAmount() > 0) {
                var eval = policyEvaluator.evaluate(
                        reservation.getDepositAmount(),
                        reservation.getPolicySnapshot(),
                        reservation.getSlotStart(),
                        dbNow,
                        venueInitiated
                );
                refundAmount = eval.refundAmount() + prePaidBalance;
                forfeitedAmount = eval.forfeitedAmount();
                appliedPercent = eval.appliedRefundPercent();
            } else {
                refundAmount = prePaidBalance;
                forfeitedAmount = 0L;
                appliedPercent = 100;
            }
        }

        reservation.setStatus(ReservationStatus.CANCELLED.name());
        reservation.setRefundAmount(refundAmount);
        reservation.setForfeitedAmount(forfeitedAmount);
        reservation.setCancelledAt(dbNow);
        reservation.setCancelledBy(actorId);
        reservation.setCancelledByRole(actorRole);
        reservation.setCancelReason(reason != null ? reason : (venueInitiated ? "VENUE_CANCELLED" : "USER_CANCELLED"));
        reservationRepository.save(reservation);

        if (reservation.getBookingId() != null) {
            bookingRepository.findById(reservation.getBookingId()).ifPresent(b -> {
                b.setStatus("CANCELLED");
                bookingRepository.save(b);
            });
        }

        unitTimeLockRepository.findByReservationId(reservationId).ifPresent(unitTimeLockRepository::delete);

        for (Instant slotStart : resolveCoveredSlotStarts(reservation, group)) {
            if (currentStatus == ReservationStatus.HELD) {
                slotInventoryRepository.releaseHold(reservation.getGroupId(), slotStart);
            } else if (currentStatus == ReservationStatus.CONFIRMED) {
                slotInventoryRepository.releaseConfirmed(reservation.getGroupId(), slotStart);
            }
            emitOccupancyOutboxAndEvent(
                    reservation.getTenantId(), reservation.getGroupId(), slotStart, reservationId, dbNow
            );
        }

        if (currentStatus == ReservationStatus.CONFIRMED && collectedOnlineAmount > 0) {
            Payment refundPayment = createRefundPaymentIfApplicable(reservation, group, refundAmount);
            financeLedgerService.recordCancellationSettlement(
                    reservation,
                    refundPayment,
                    group.getSportType() != null ? group.getSportType().getId() : null,
                    collectedOnlineAmount
            );
        }

        auditLogService.record(
                actorId,
                actorRole,
                reservation.getTenantId(),
                "BOOKING_CANCELLED",
                "RESERVATION",
                reservationId.toString(),
                Map.of(
                        "refundAmount", refundAmount,
                        "forfeitedAmount", forfeitedAmount,
                        "venueInitiated", venueInitiated
                )
        );

        eventPublisher.publishEvent(new AccountActivityNotificationEvent(
                reservation.getUserId(),
                "BOOKING_CANCEL",
                Messages.vi("notif.booking.cancelled.title", group.getName()),
                Messages.en("notif.booking.cancelled.title", group.getName()),
                refundAmount > 0
                        ? Messages.vi("notif.booking.cancelled.refund_body", refundAmount)
                        : Messages.vi("notif.booking.cancelled.no_refund_body"),
                refundAmount > 0
                        ? Messages.en("notif.booking.cancelled.refund_body", refundAmount)
                        : Messages.en("notif.booking.cancelled.no_refund_body"),
                reservationId,
                "BOOKINGS"
        ));

        return new CancelBookingResponse(
                reservationId,
                reservation.getStatus(),
                reservation.getDepositAmount(),
                refundAmount,
                forfeitedAmount,
                appliedPercent,
                venueInitiated,
                dbNow
        );
    }

    @Transactional
    public void cancelReservation(UUID reservationId) {
        cancelReservationWithPolicy(reservationId, null, "CANCELLED");
    }

    private Booking ensureBookingLinked(Reservation reservation, ResourceGroup group) {
        if (reservation.getBookingId() != null) {
            Optional<Booking> existing = bookingRepository.findById(reservation.getBookingId());
            if (existing.isPresent()) {
                return existing.get();
            }
        }
        Booking created = bookingRepository.save(Booking.builder()
                .tenant(group.getTenant())
                .userId(reservation.getUserId() != null ? reservation.getUserId() : UUID.randomUUID())
                .status("PENDING")
                .totalAmount(reservation.getLockedPrice())
                .depositTotal(reservation.getDepositAmount())
                .build());
        reservation.setBookingId(created.getId());
        return created;
    }

    void settleNoShowBalance(Reservation reservation, ResourceGroup group, long collectedEscrow) {
        long refundableBalance = Math.max(0, collectedEscrow - reservation.getForfeitedAmount());
        reservation.setRefundAmount(refundableBalance);
        Payment refund = createRefundPaymentIfApplicable(reservation, group, refundableBalance);
        financeLedgerService.recordCancellationSettlement(reservation, refund,
                group.getSportType() != null ? group.getSportType().getId() : null, collectedEscrow);
    }

    private Payment createRefundPaymentIfApplicable(Reservation reservation, ResourceGroup group, long refundAmount) {
        if (refundAmount <= 0 || reservation.getBookingId() == null) {
            return null;
        }
        Booking booking = bookingRepository.findById(reservation.getBookingId()).orElse(null);
        if (booking == null) {
            return null;
        }
        Optional<Payment> originalPayment = paymentRepository
                .findFirstByBookingIdAndGatewayVerifiedAtIsNotNullAndPaymentTypeNotAndStatusOrderByGatewayVerifiedAtDesc(
                        booking.getId(), "REFUND", "SUCCESS");
        return paymentRepository.save(Payment.builder()
                .tenant(group.getTenant())
                .booking(booking)
                .provider("PLATFORM_REFUND")
                .providerRef("REFUND_" + reservation.getReservationId())
                .paymentType("REFUND")
                .relatedPaymentId(originalPayment.map(Payment::getId).orElse(null))
                .amount(refundAmount)
                .currency(group.getCurrency())
                .status("PENDING")
                .build());
    }

    @Transactional
    public void confirmPayAtVenue(UUID id, UUID owner) {
        confirmPayAtVenue(id, owner, null);
    }

    @Transactional
    public void confirmPayAtVenue(UUID id, UUID owner, ConfirmPayAtVenueRequest contact) {
        Reservation reservation = lockReservation(id);
        requireOwner(reservation, owner);
        if (reservation.getPolicySnapshot() != null
                && "METERED".equals(reservation.getPolicySnapshot().get("rentalMode"))) {
            throw new BusinessConflictException(ErrorCode.METERED_PREPAYMENT_REQUIRED);
        }
        if ("CONFIRMED".equals(reservation.getStatus()) && reservation.getPolicySnapshot() != null
                && Boolean.TRUE.equals(reservation.getPolicySnapshot().get("payAtVenue"))) return;
        ResourceGroup group = resourceGroupRepository.findById(reservation.getGroupId()).orElseThrow();
        Instant now = dbClockRepository.now();
        String mode = reservation.getPolicySnapshot() == null ? null : (String) reservation.getPolicySnapshot().get("balancePaymentMode");
        boolean permitsCounterConfirmation = "DIRECT_OPTIONAL".equals(mode)
                || (List.of("AT_VENUE", "ONLINE_OPTIONAL").contains(mode == null ? "" : mode)
                    && Long.valueOf(0L).equals(reservation.getDepositAmount()));
        if (reservation.getPolicySnapshot() == null
                || !permitsCounterConfirmation
                || !"HELD".equals(reservation.getStatus())
                || reservation.getHoldExpiresAt() == null
                || !reservation.getHoldExpiresAt().isAfter(now)
                || !reservation.getSlotStart().isAfter(now)) {
            throw new BusinessConflictException(Messages.get("booking.direct_pay_ineligible"));
        }
        Booking booking = bookingRepository.findById(reservation.getBookingId()).orElseThrow();
        if (paymentRepository.findFirstByBookingIdOrderByCreatedAtDescIdDesc(booking.getId()).isPresent()
                || legacyHistory.hasAnyAttempt(id)) {
            throw new BusinessConflictException(Messages.get("booking.online_attempt_already_started"));
        }
        BigDecimal rate = new BigDecimal(reservation.getPolicySnapshot().get("rentalCommissionPct").toString());
        financeLedgerService.requireNoOtherDirectBooking(owner);
        financeLedgerService.reserveDirectCommission(reservation.getTenantId(), reservation.getLockedPrice(), rate);
        var verifiedContact = contactVerification.requireVerifiedContact(reservation, owner,
                contact == null ? booking.getContactName() : contact.customerName(),
                contact == null ? booking.getContactPhone() : contact.customerPhone(),
                contact == null ? booking.getContactEmail() : contact.customerEmail());
        booking.setContactEmail(verifiedContact.email());
        applyBookingContactFromWebhook(booking, new PaymentWebhookRequest(
                "CONTACT_UPDATE", "CONTACT_" + id, id, reservation.getSlotStart(), 1L, "PENDING",
                verifiedContact.fullName(), verifiedContact.phone(), verifiedContact.email(),
                contact == null ? null : contact.needVatInvoice(), contact == null ? null : contact.vatCompanyName(),
                contact == null ? null : contact.vatTaxCode(), contact == null ? null : contact.bookingNote()));
        reservation.setDepositAmount(0L);
        booking.setDepositTotal(0L);
        reservation.getPolicySnapshot().put("payAtVenue", true);
        reservation.getPolicySnapshot().put("depositPercent", 0);
        confirmActiveHold(reservation, booking, group, now);
        queueQrTicketEmailIfAddressPresent(reservation, booking);
        eventPublisher.publishEvent(new AccountActivityNotificationEvent(
                owner,
                "TICKET_QR",
                Messages.vi("notif.booking.direct_confirmed.title"),
                Messages.en("notif.booking.direct_confirmed.title"),
                Messages.vi("notif.booking.direct_confirmed.body"),
                Messages.en("notif.booking.direct_confirmed.body"),
                id,
                "BOOKINGS"));
    }

    private void confirmActiveHold(Reservation reservation, Booking booking, ResourceGroup group, Instant now) {
        List<Instant> covered=strictCoveredSlots(reservation,group);
        Instant end=TimeSlotSequenceHelper.effectiveSlotEnd(reservation.getSlotStart(),reservation.getSlotEnd(),
                group.getSlotMinutes()==null?60:group.getSlotMinutes(),reservation.resolvedDurationSlots());
        if(reservation.getUnit()==null || unitTimeLockRepository.confirmCompleteHold(reservation.getReservationId(),
                reservation.getTenantId(),reservation.getUnit().getId(),reservation.getSlotStart(),end)!=1)
            throw new com.yieldengine.service.saga.InventoryInvariantException();
        for(Instant at:covered) {
            if(slotInventoryRepository.confirmHold(reservation.getGroupId(),at)!=1)
                throw new com.yieldengine.service.saga.InventoryInvariantException();
        }
        ReservationStatus.valueOf(reservation.getStatus()).assertCanTransitionTo(ReservationStatus.CONFIRMED);
        reservation.setStatus(ReservationStatus.CONFIRMED.name());
        reservation.setConfirmedAt(now);
        reservation.setHoldExpiresAt(null);
        ticketPassService.attachSecurityCredentials(reservation);
        reservationRepository.save(reservation);

        booking.setStatus("CONFIRMED");
        bookingRepository.save(booking);

    }

    private List<Instant> strictCoveredSlots(Reservation reservation,ResourceGroup group) {
        var found=resolveCoveredSlotStarts(reservation,group);
        if(found.size()!=reservation.resolvedDurationSlots()) throw new com.yieldengine.service.saga.InventoryInvariantException();
        int minutes=group.getSlotMinutes()==null?60:group.getSlotMinutes();
        for(int i=0;i<found.size();i++) if(!found.get(i).equals(reservation.getSlotStart().plusSeconds((long)i*minutes*60)))
            throw new com.yieldengine.service.saga.InventoryInvariantException();
        return found;
    }

    private boolean isWithinRegrantGrace(Reservation reservation, Instant now) {
        if (reservation.getHoldExpiresAt() == null) {
            return true;
        }
        int grace = Math.max(1, regrantGraceMinutes);
        return !now.isAfter(reservation.getHoldExpiresAt().plus(Duration.ofMinutes(grace)));
    }

    private boolean tryRegrantExpiredHold(Reservation reservation, ResourceGroup group, Instant now) {
        UUID unitId = reservation.getUnit().getId();
        unitTimeLockRepository.deleteExpiredHoldLocksForUnit(unitId);
        List<Instant> covered = strictCoveredSlots(reservation, group);
        int mins = group.getSlotMinutes() != null ? group.getSlotMinutes() : 60;
        Instant blockEnd = TimeSlotSequenceHelper.effectiveSlotEnd(
                reservation.getSlotStart(), reservation.getSlotEnd(), mins, reservation.resolvedDurationSlots()
        );
        String period = TimeAndRangeUtils.toHalfOpenTstzRange(reservation.getSlotStart(), blockEnd);
        UUID lockId = UuidV7.next();
        if (unitTimeLockRepository.insertBookingIfAvailable(lockId, reservation.getTenantId(), unitId,
                reservation.getSlotStart(), period, reservation.getReservationId()) == 0) {
            return false;
        }
        List<Instant> incrementedSlots = new java.util.ArrayList<>(covered.size());
        for (Instant slotStart : covered) {
            if (slotInventoryRepository.incrementConfirmedCountIfAvailable(reservation.getGroupId(), slotStart) == 0) {
                for (Instant rollbackSlot : incrementedSlots) {
                    slotInventoryRepository.releaseConfirmed(reservation.getGroupId(), rollbackSlot);
                }
                unitTimeLockRepository.findByReservationId(reservation.getReservationId())
                        .ifPresent(unitTimeLockRepository::delete);
                unitTimeLockRepository.flush();
                return false;
            }
            incrementedSlots.add(slotStart);
        }
        reservation.setStatus(ReservationStatus.CONFIRMED.name());
        reservation.setConfirmedAt(now);
        reservation.setHoldExpiresAt(null);
        ticketPassService.attachSecurityCredentials(reservation);
        reservationRepository.save(reservation);
        return true;
    }

    private List<Instant> resolveCoveredSlotStarts(Reservation reservation, ResourceGroup group) {
        if (reservation.resolvedDurationSlots() <= 1 && reservation.getSlotEnd() == null) {
            return List.of(reservation.getSlotStart());
        }
        int mins = group != null && group.getSlotMinutes() != null ? group.getSlotMinutes() : 60;
        Instant blockEnd = TimeSlotSequenceHelper.effectiveSlotEnd(
                reservation.getSlotStart(), reservation.getSlotEnd(), mins, reservation.resolvedDurationSlots()
        );
        List<Instant> found = timeSlotRepository
                .findSlotsInRange(reservation.getGroupId(), reservation.getSlotStart(), blockEnd)
                .stream()
                .map(TimeSlot::getSlotStart)
                .toList();
        return found.isEmpty() ? List.of(reservation.getSlotStart()) : found;
    }

    private void applyBookingContactFromWebhook(Booking booking, PaymentWebhookRequest webhook) {
        boolean changed = false;
        if (webhook.customerName() != null && !webhook.customerName().isBlank()) {
            booking.setContactName(webhook.customerName().trim());
            changed = true;
        }
        if (webhook.customerPhone() != null && !webhook.customerPhone().isBlank()) {
            booking.setContactPhone(webhook.customerPhone().trim());
            changed = true;
        }
        if (webhook.customerEmail() != null && !webhook.customerEmail().isBlank()) {
            booking.setContactEmail(webhook.customerEmail().trim());
            changed = true;
        }
        if (webhook.needVatInvoice() != null) {
            booking.setNeedVatInvoice(webhook.needVatInvoice());
            changed = true;
        }
        if (webhook.vatCompanyName() != null && !webhook.vatCompanyName().isBlank()) {
            booking.setVatCompanyName(webhook.vatCompanyName().trim());
            changed = true;
        }
        if (webhook.vatTaxCode() != null && !webhook.vatTaxCode().isBlank()) {
            booking.setVatTaxCode(webhook.vatTaxCode().trim());
            changed = true;
        }
        if (webhook.bookingNote() != null && !webhook.bookingNote().isBlank()) {
            booking.setBookingNote(webhook.bookingNote().trim());
            changed = true;
        }
        if (changed) {
            bookingRepository.save(booking);
        }
    }

    private void queueQrTicketEmailIfAddressPresent(Reservation reservation, Booking booking) {
        if (booking.getContactEmail() != null && !booking.getContactEmail().isBlank()) {
            String localeTag = org.springframework.context.i18n.LocaleContextHolder.getLocaleContext() != null
                    ? Messages.currentLocale().toLanguageTag()
                    : (reservation.getPolicySnapshot() != null
                            && reservation.getPolicySnapshot().get("locale") instanceof String tag
                            && !tag.isBlank()
                            ? tag
                            : Messages.currentLocale().toLanguageTag());
            outboxEventRepository.save(OutboxEvent.ofBookingQrEmailRequested(
                    reservation.getTenantId(),
                    reservation.getReservationId(),
                    booking.getContactEmail(),
                    booking.getContactName(),
                    localeTag
            ));
        }
    }

    @Transactional
    public void updateBookingContactDetails(
            UUID reservationId,
            UUID owner,
            String customerName,
            String customerPhone,
            String customerEmail,
            Boolean needVatInvoice,
            String vatCompanyName,
            String vatTaxCode,
            String bookingNote
    ) {
        Reservation reservation = lockReservation(reservationId);
        var verifiedContact = contactVerification.requireVerifiedContact(reservation, owner, customerName, customerPhone, customerEmail);
        ResourceGroup group = resourceGroupRepository.findById(reservation.getGroupId())
                .orElseThrow(() -> new ResourceNotFoundException("ResourceGroup not found"));
        Booking booking = ensureBookingLinked(reservation, group);
        booking.setContactEmail(verifiedContact.email());
        applyBookingContactFromWebhook(booking, new PaymentWebhookRequest(
                "CONTACT_UPDATE",
                "CONTACT_" + reservationId,
                reservationId,
                reservation.getSlotStart(),
                reservation.getDepositAmount() > 0 ? reservation.getDepositAmount() : 1L,
                "PENDING",
                verifiedContact.fullName(),
                verifiedContact.phone(),
                verifiedContact.email(),
                needVatInvoice,
                vatCompanyName,
                vatTaxCode,
                bookingNote
        ));
    }

    private String resolvePaymentTypeForAmount(Reservation reservation, Long amount) {
        if (amount != null
                && reservation.getLockedPrice() != null
                && amount >= reservation.getLockedPrice()
                && reservation.getLockedPrice() > reservation.getDepositAmount()) {
            return "FULL_SETTLEMENT";
        }
        return "DEPOSIT";
    }

    private long resolveCollectedOnlineAmount(Reservation reservation) {
        return ticketPassService.resolveEscrowSettlementAmount(reservation);
    }

    private void emitOccupancyOutboxAndEvent(
            UUID tenantId, UUID groupId, Instant slotStart, UUID reservationId, Instant now
    ) {
        outboxEventRepository.save(OutboxEvent.ofSlotOccupancyChanged(tenantId, groupId, slotStart, reservationId));
        eventPublisher.publishEvent(new SlotOccupancyChangedEvent(groupId, slotStart, now));
    }

    private Reservation loadReservation(UUID reservationId, Instant slotStartHint) {
        if (slotStartHint != null) {
            return reservationRepository.findByIdAndSlotStart(reservationId, slotStartHint)
                    .orElseThrow(() -> new ResourceNotFoundException("Reservation not found: " + reservationId));
        }
        return reservationRepository.findByReservationId(reservationId)
                .orElseThrow(() -> new ResourceNotFoundException("Reservation not found: " + reservationId));
    }
}
