package com.yieldengine.service;

import com.yieldengine.entity.CheckIn;
import com.yieldengine.entity.MeteredRentalSession;
import com.yieldengine.entity.MeteredRentalSessionEvent;
import com.yieldengine.entity.Reservation;
import com.yieldengine.entity.ReservationId;
import com.yieldengine.entity.ResourceGroup;
import com.yieldengine.entity.Unit;
import com.yieldengine.enums.MeteredRentalStatus;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.CheckInRepository;
import com.yieldengine.repository.MeteredRentalSessionEventRepository;
import com.yieldengine.repository.MeteredRentalSessionRepository;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.repository.ResourceGroupRepository;
import com.yieldengine.repository.SlotInventoryRepository;
import com.yieldengine.repository.UnitTimeLockRepository;
import com.yieldengine.repository.custom.DbClockRepositoryCustom;
import com.yieldengine.security.RbacGuard;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.InjectMocks;
import org.mockito.InOrder;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.mockito.stubbing.Answer;

import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class MeteredRentalServiceTest {

    private static final Instant SLOT_START = Instant.parse("2026-12-02T03:00:00Z");
    private static final Instant HARD_END = SLOT_START.plusSeconds(4 * 60 * 60);
    private static final Instant NOW = SLOT_START.plusSeconds(3 * 60 * 60 + 30 * 60);
    private static final long CAP_VND = 400_000L;

    @Mock private RbacGuard rbacGuard;
    @Mock private PriceLockTokenService priceLockTokenService;
    @Mock private ReservationRepository reservationRepository;
    @Mock private ResourceGroupRepository resourceGroupRepository;
    @Mock private MeteredRentalSessionRepository sessionRepository;
    @Mock private MeteredRentalSessionEventRepository eventRepository;
    @Mock private CheckInRepository checkInRepository;
    @Mock private TicketPassService ticketPassService;
    @Mock private UnitTimeLockRepository unitTimeLockRepository;
    @Mock private SlotInventoryRepository slotInventoryRepository;
    @Mock private DbClockRepositoryCustom dbClockRepository;

    @InjectMocks private MeteredRentalService service;

    private UUID reservationId;
    private UUID tenantId;
    private UUID groupId;
    private UUID unitId;
    private UUID qrJti;
    private UUID actorId;
    private Reservation reservation;
    private ResourceGroup group;
    private SessionPrincipal actor;

    @BeforeEach
    void setUp() {
        reservationId = UUID.randomUUID();
        tenantId = UUID.randomUUID();
        groupId = UUID.randomUUID();
        unitId = UUID.randomUUID();
        qrJti = UUID.randomUUID();
        actorId = UUID.randomUUID();
        actor = new SessionPrincipal(actorId, "staff", List.of(), SLOT_START, HARD_END);
        group = ResourceGroup.builder().slotMinutes(60).build();
        group.setId(groupId);
        reservation = Reservation.builder()
                .id(new ReservationId(reservationId, SLOT_START))
                .tenantId(tenantId)
                .userId(UUID.randomUUID())
                .bookingId(UUID.randomUUID())
                .groupId(groupId)
                .unit(Unit.builder().id(unitId).build())
                .status("CONFIRMED")
                .lockedPrice(CAP_VND)
                .depositAmount(CAP_VND)
                .durationSlots((short) 4)
                .slotEnd(HARD_END)
                .qrJti(qrJti)
                .policySnapshot(new HashMap<>(Map.of(
                        "rentalMode", "METERED",
                        "meteredHourlyRateVnd", 100_000L,
                        "meteredBillingIncrementMinutes", 15L,
                        "meteredMinimumBillableMinutes", 15L
                )))
                .build();

        when(priceLockTokenService.verifyAndExtractQrToken("signed-qr")).thenReturn(
                PriceLockTokenService.QrTokenPayload.builder()
                        .tenantId(tenantId)
                        .reservationId(reservationId)
                        .slotStart(SLOT_START)
                        .qrJti(qrJti)
                        .build());
        when(rbacGuard.requireTenantRoleOrAdmin(eq(tenantId), any(String[].class))).thenReturn(actor);
        when(reservationRepository.lockByReservationId(reservationId)).thenReturn(Optional.of(reservation));
    }

    @Test
    void startRequiresTheFullVerifiedCapBeforeCreatingASession() {
        when(ticketPassService.resolveEscrowSettlementAmount(reservation)).thenReturn(CAP_VND - 1);

        BusinessConflictException error = assertThrows(BusinessConflictException.class,
                () -> service.start("signed-qr", "start-1"));

        assertEquals("METERED_PREPAYMENT_REQUIRED", error.getErrorCode());
        verify(sessionRepository, never()).saveAndFlush(any());
        verify(checkInRepository, never()).save(any(CheckIn.class));
    }

    @Test
    void startPersistsOneCheckInAndSameKeyReplayReturnsTheOriginalSession() {
        when(ticketPassService.resolveEscrowSettlementAmount(reservation)).thenReturn(CAP_VND);
        when(dbClockRepository.now()).thenReturn(NOW);
        AtomicReference<MeteredRentalSession> savedSession = new AtomicReference<>();
        AtomicInteger lockCalls = new AtomicInteger();
        when(sessionRepository.lockByReservation(reservationId, SLOT_START)).thenAnswer(invocation ->
                lockCalls.getAndIncrement() == 0 ? Optional.empty() : Optional.of(savedSession.get()));
        when(sessionRepository.saveAndFlush(any(MeteredRentalSession.class))).thenAnswer(invocation -> {
            MeteredRentalSession session = invocation.getArgument(0);
            savedSession.set(session);
            return session;
        });
        when(eventRepository.findBySessionIdAndEventType(any(), eq("STARTED"))).thenAnswer(invocation ->
                Optional.of(MeteredRentalSessionEvent.builder()
                        .sessionId(invocation.getArgument(0))
                        .eventType("STARTED")
                        .idempotencyKey("start-1")
                        .actorId(actorId)
                        .occurredAt(NOW)
                        .build()));

        var first = service.start("signed-qr", "start-1");
        var replay = service.start("signed-qr", "start-1");

        assertEquals("ACTIVE", first.status());
        assertEquals(first.sessionId(), replay.sessionId());
        assertEquals(MeteredRentalStatus.ACTIVE, savedSession.get().getStatus());
        ArgumentCaptor<CheckIn> checkInCaptor = ArgumentCaptor.forClass(CheckIn.class);
        verify(checkInRepository, times(1)).save(checkInCaptor.capture());
        assertEquals("METERED_START", checkInCaptor.getValue().getMethod());
        assertEquals(actorId, checkInCaptor.getValue().getScannedBy());
        verify(eventRepository, times(1)).saveAndFlush(any(MeteredRentalSessionEvent.class));
        verify(ticketPassService, times(1)).resolveEscrowSettlementAmount(reservation);

        BusinessConflictException mismatch = assertThrows(BusinessConflictException.class,
                () -> service.start("signed-qr", "different-key"));
        assertEquals("METERED_IDEMPOTENCY_KEY_MISMATCH", mismatch.getErrorCode());
    }

    @Test
    void stopUsesServerElapsedTimeAndRecordsRefundAsDue() {
        when(dbClockRepository.now()).thenReturn(NOW);
        when(resourceGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        MeteredRentalSession session = MeteredRentalSession.builder()
                .id(UUID.randomUUID())
                .tenantId(tenantId)
                .groupId(groupId)
                .reservationId(reservationId)
                .reservationSlotStart(SLOT_START)
                .unitId(unitId)
                .status(MeteredRentalStatus.ACTIVE)
                .hourlyRateVnd(100_000L)
                .billingIncrementMinutes(15)
                .minimumBillableMinutes(15)
                .hardEndAt(HARD_END)
                .startedAt(SLOT_START)
                .build();
        when(sessionRepository.lockByReservation(reservationId, SLOT_START)).thenReturn(Optional.of(session));
        AtomicBoolean stopRecorded = new AtomicBoolean();
        when(eventRepository.findBySessionIdAndEventType(session.getId(), "STOPPED")).thenAnswer(invocation ->
                stopRecorded.get()
                        ? Optional.of(MeteredRentalSessionEvent.builder()
                                .sessionId(session.getId())
                                .eventType("STOPPED")
                                .idempotencyKey("stop-1")
                                .actorId(actorId)
                                .occurredAt(NOW)
                                .build())
                        : Optional.empty());
        when(sessionRepository.saveAndFlush(any(MeteredRentalSession.class))).thenAnswer(invocation -> invocation.getArgument(0));
        when(ticketPassService.resolveEscrowSettlementAmount(reservation)).thenReturn(CAP_VND);
        doAnswer((Answer<MeteredRentalSessionEvent>) invocation -> {
            stopRecorded.set(true);
            return invocation.getArgument(0);
        }).when(eventRepository).saveAndFlush(any(MeteredRentalSessionEvent.class));

        var response = service.stop("signed-qr", "stop-1");
        var replay = service.stop("signed-qr", "stop-1");

        assertEquals("STOPPED", response.status());
        assertEquals(210, response.billableMinutes());
        assertEquals(350_000L, response.grossRentalAmountVnd());
        assertEquals(50_000L, response.refundDueVnd());
        assertEquals("PENDING", response.settlementStatus());
        assertEquals(response.sessionId(), replay.sessionId());
        InOrder capacityRelease = inOrder(unitTimeLockRepository);
        capacityRelease.verify(unitTimeLockRepository).deleteBookingLocksAtOrAfter(reservationId, NOW);
        capacityRelease.verify(unitTimeLockRepository).truncateBookingLockAt(reservationId, NOW);
        verify(eventRepository, times(1)).saveAndFlush(any(MeteredRentalSessionEvent.class));
        BusinessConflictException mismatch = assertThrows(BusinessConflictException.class,
                () -> service.stop("signed-qr", "different-stop-key"));
        assertEquals("METERED_IDEMPOTENCY_KEY_MISMATCH", mismatch.getErrorCode());
    }
}
