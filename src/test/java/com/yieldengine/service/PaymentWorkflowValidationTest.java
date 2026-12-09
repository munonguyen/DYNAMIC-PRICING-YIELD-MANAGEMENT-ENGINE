package com.yieldengine.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.record.ops.CancelBookingResponse;
import com.yieldengine.record.ops.ConfirmPayAtVenueRequest;
import com.yieldengine.record.ops.PaymentWebhookRequest;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.entity.*;
import com.yieldengine.enums.ReservationStatus;
import com.yieldengine.mapper.BookingMapper;
import com.yieldengine.repository.*;
import com.yieldengine.service.policy.CancellationRefundPolicyEvaluator;
import com.yieldengine.validate.BookingAndOpsValidator;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Duration;
import java.time.Instant;
import java.math.BigDecimal;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("Payment Webhook Validation & Cancellation Refund Unit Tests")
class PaymentWorkflowValidationTest {

    @Mock private ResourceGroupRepository resourceGroupRepository;
    @Mock private TimeSlotRepository timeSlotRepository;
    @Mock private SlotInventoryRepository slotInventoryRepository;
    @Mock private UnitRepository unitRepository;
    @Mock private UnitTimeLockRepository unitTimeLockRepository;
    @Mock private BookingRepository bookingRepository;
    @Mock private ReservationRepository reservationRepository;
    @Mock private PaymentRepository paymentRepository;
    @Mock private LegacyPaymentHistoryRepository legacyHistory;
    @Mock private ConsumedTokenRepository consumedTokenRepository;
    @Mock private IdempotencyKeyRepository idempotencyKeyRepository;
    @Mock private OutboxEventRepository outboxEventRepository;
    @Mock private PriceLockTokenService priceLockTokenService;
    @Mock private PricingEngineService pricingEngineService;
    @Mock private FinanceLedgerService financeLedgerService;
    @Mock private AuditLogService auditLogService;
    @Mock private BookingAndOpsValidator bookingValidator;
    @Mock private BookingMapper bookingMapper;
    @Mock private ApplicationEventPublisher eventPublisher;
    @Mock private JdbcTemplate jdbcTemplate;
    @Mock private ContactVerificationService contactVerification;

    private BookingOrchestratorService orchestrator;
    private UUID tenantId;
    private UUID groupId;
    private UUID bookingId;
    private UUID reservationId;
    private Tenant tenant;
    private ResourceGroup group;
    private Booking booking;
    private Reservation heldReservation;

    @BeforeEach
    void setUp() {
        TicketPassService ticketPassService = new TicketPassService(
                resourceGroupRepository, bookingRepository, paymentRepository,
                priceLockTokenService, pricingEngineService
        );
        orchestrator = new BookingOrchestratorService(
                resourceGroupRepository, timeSlotRepository, slotInventoryRepository,
                unitRepository, unitTimeLockRepository, bookingRepository,
                reservationRepository, paymentRepository, legacyHistory, consumedTokenRepository,
                idempotencyKeyRepository, outboxEventRepository, priceLockTokenService,
                ticketPassService, pricingEngineService, new CancellationRefundPolicyEvaluator(),
                financeLedgerService, auditLogService, bookingValidator,
                bookingMapper, eventPublisher, jdbcTemplate, new ObjectMapper(), contactVerification
        );

        tenantId = UUID.randomUUID();
        groupId = UUID.randomUUID();
        bookingId = UUID.randomUUID();
        reservationId = UUID.randomUUID();

        tenant = Tenant.builder().id(tenantId).code("T1").name("Venue").build();
        group = ResourceGroup.builder()
                .tenant(tenant)
                .sportType(SportType.builder().id((short) 1).code("PICKLEBALL").name("Pickleball").build())
                .code("PB_01").name("Court Group")
                .basePrice(200_000L).minPrice(120_000L).maxPrice(350_000L)
                .depositPercent((short) 35)
                .build();
        group.setId(groupId);

        booking = Booking.builder()
                .tenant(tenant).userId(UUID.randomUUID()).status("PENDING")
                .currency("VND").totalAmount(200_000L).depositTotal(70_000L)
                .build();
        booking.setId(bookingId);

        Instant slotStart = Instant.now().plus(Duration.ofHours(5));
        heldReservation = Reservation.builder()
                .id(new ReservationId(reservationId, slotStart))
                .tenantId(tenantId)
                .groupId(groupId)
                .bookingId(bookingId)
                .lockedPrice(200_000L)
                .depositAmount(70_000L)
                .status(ReservationStatus.HELD.name())
                .holdExpiresAt(Instant.now().plusSeconds(600))
                .policySnapshot(Map.of(
                        "depositPercent", 35,
                        "tiers", List.of(
                                Map.of("minHoursBefore", 11, "refundPercent", 100),
                                Map.of("minHoursBefore", 4, "refundPercent", 50)
                        )
                ))
                .build();

        heldReservation.setUnit(Unit.builder().id(UUID.randomUUID()).build());
        lenient().when(unitTimeLockRepository.confirmCompleteHold(any(),any(),any(),any(),any())).thenReturn(1);
        lenient().when(slotInventoryRepository.confirmHold(any(),any())).thenReturn(1);
        lenient().when(paymentRepository.findByProviderAndProviderRef(anyString(), anyString())).thenReturn(Optional.empty());
        lenient().when(reservationRepository.lockByReservationId(reservationId)).thenReturn(Optional.of(heldReservation));
        lenient().when(resourceGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        lenient().when(bookingRepository.findById(bookingId)).thenReturn(Optional.of(booking));
        lenient().when(jdbcTemplate.queryForObject(anyString(), eq(Instant.class))).thenReturn(Instant.now());
    }

    @Test
    @DisplayName("Rejects webhook underpayment that matches neither deposit nor full price")
    void rejectsUnderpaymentAmountMismatch() {
        registerPending("REF_UNDERPAY", 70_000L);
        PaymentWebhookRequest req = new PaymentWebhookRequest(
                "PAYOS", "REF_UNDERPAY", reservationId, heldReservation.getSlotStart(), 1_000L, "SUCCESS"
        );
        BusinessConflictException ex = assertThrows(
                BusinessConflictException.class,
                () -> orchestrator.processPaymentWebhook(req)
        );
        assertNotNull(ex.getMessage());
        verify(financeLedgerService, never()).recordDepositCollected(any(), any());
    }

    @Test
    @DisplayName("Records FAILED payment without confirming reservation when gateway status is FAILED")
    void failedWebhookDoesNotConfirmHold() {
        when(paymentRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        registerPending("REF_FAIL", 70_000L);
        PaymentWebhookRequest req = new PaymentWebhookRequest(
                "PAYOS", "REF_FAIL", reservationId, heldReservation.getSlotStart(), 70_000L, "FAILED"
        );
        Reservation result = orchestrator.processPaymentWebhook(req);
        assertEquals(ReservationStatus.HELD.name(), result.getStatus());

        ArgumentCaptor<Payment> payCaptor = ArgumentCaptor.forClass(Payment.class);
        verify(paymentRepository).save(payCaptor.capture());
        assertEquals("FAILED", payCaptor.getValue().getStatus());
        verify(financeLedgerService, never()).recordDepositCollected(any(), any());
    }

    @Test
    void recordsProviderConfirmationForCancelledOrderAsReviewRequired() {
        heldReservation.setStatus("CANCELLED");
        when(paymentRepository.save(any())).thenAnswer(call -> call.getArgument(0));
        registerPending("REF_LATE", 70_000L);
        var request = new PaymentWebhookRequest("PAYOS", "REF_LATE", reservationId,
                heldReservation.getSlotStart(), 70_000L, "SUCCESS");

        assertEquals("CANCELLED", orchestrator.processPaymentWebhook(request).getStatus());
        var payment = ArgumentCaptor.forClass(Payment.class);
        verify(paymentRepository).save(payment.capture());
        assertEquals("REVIEW_REQUIRED", payment.getValue().getStatus());
        assertNotNull(payment.getValue().getGatewayVerifiedAt());
        verify(financeLedgerService, never()).recordDepositCollected(any(), any());
        verifyNoInteractions(outboxEventRepository);
    }

    @Test
    void finalizesOnlyThePayOsAttemptRegisteredToTheBooking() {
        var request = new PaymentWebhookRequest("PAYOS", "PY_ORDER", reservationId,
                heldReservation.getSlotStart(), 70_000L, "SUCCESS");

        assertThrows(com.yieldengine.exception.BusinessConflictException.class,
                () -> orchestrator.processPaymentWebhook(request));
        var pending = Payment.builder().booking(booking).tenant(tenant).provider("PAYOS")
                .providerRef("PY_ORDER").amount(70_000L).status("PENDING").build();
        when(paymentRepository.findByProviderAndProviderRef("PAYOS", "PY_ORDER"))
                .thenReturn(Optional.of(pending));
        when(paymentRepository.save(pending)).thenReturn(pending);

        assertEquals("CONFIRMED", orchestrator.processPaymentWebhook(request).getStatus());
        assertEquals("SUCCESS", pending.getStatus());
        assertNotNull(pending.getGatewayVerifiedAt());
        assertEquals("CONFIRMED", orchestrator.processPaymentWebhook(request).getStatus());
        verify(financeLedgerService, times(1)).recordDepositCollected(heldReservation, pending);
    }

    @Test
    @DisplayName("Full settlement collects lockedPrice and refunds pre-paid remainder plus policy refund on cancel")
    void fullSettlementAndFairCancellationRefund() {
        when(paymentRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));
        when(unitTimeLockRepository.findByReservationId(reservationId)).thenReturn(Optional.empty());

        registerPending("REF_FULL", 200_000L);
        PaymentWebhookRequest webhook = new PaymentWebhookRequest(
                "PAYOS", "REF_FULL", reservationId, heldReservation.getSlotStart(), 200_000L, "SUCCESS"
        );
        Reservation confirmed = orchestrator.processPaymentWebhook(webhook);
        assertEquals(ReservationStatus.CONFIRMED.name(), confirmed.getStatus());

        ArgumentCaptor<Payment> payCaptor = ArgumentCaptor.forClass(Payment.class);
        verify(paymentRepository).save(payCaptor.capture());
        assertEquals("FULL_SETTLEMENT", payCaptor.getValue().getPaymentType());

        // Now simulate cancellation 5h before play -> 50% tier applies ONLY to 70,000đ deposit (35,000đ forfeit),
        // while 130,000đ pre-paid balance is refunded 100% -> total refund = 165,000đ
        when(paymentRepository.sumSuccessfulEscrowByBookingId(bookingId)).thenReturn(200_000L);
        CancelBookingResponse cancelRes = orchestrator.cancelReservationWithPolicy(reservationId, null, "USER_CANCELLED");
        assertEquals(165_000L, cancelRes.refundAmount());
        assertEquals(35_000L, cancelRes.forfeitedAmount());
        assertEquals(50, cancelRes.appliedRefundPercent());
        verify(paymentRepository, times(2)).save(payCaptor.capture());
        Payment refund = payCaptor.getValue();
        assertEquals("PENDING", refund.getStatus());
        assertEquals("REFUND", refund.getPaymentType());
        assertNull(refund.getGatewayVerifiedAt());
    }

    @Test
    void directBookingStoresContactIssuesTicketAndDoesNotRecordOnlineCollection() {
        prepareDirectBooking();
        var contact = new ConfirmPayAtVenueRequest(" Nguyen Van An ", "0912345678", "an@example.test",
                true, "Arena Test", "0101243150", " Chuan bi san ");

        when(contactVerification.requireVerifiedContact(eq(heldReservation), eq(booking.getUserId()), any(), any(), any()))
                .thenReturn(new ContactVerificationService.NormalizedContact("Nguyen Van An", "+84912345678", "an@example.test"));
        orchestrator.confirmPayAtVenue(reservationId, booking.getUserId(), contact);

        assertEquals("CONFIRMED", heldReservation.getStatus());
        assertEquals("CONFIRMED", booking.getStatus());
        assertEquals(0L, heldReservation.getDepositAmount());
        assertEquals(0L, booking.getDepositTotal());
        assertEquals(200_000L, heldReservation.getLockedPrice());
        assertEquals(true, heldReservation.getPolicySnapshot().get("payAtVenue"));
        assertEquals(0, heldReservation.getPolicySnapshot().get("depositPercent"));
        assertEquals("12.5", heldReservation.getPolicySnapshot().get("rentalCommissionPct"));
        assertNull(heldReservation.getHoldExpiresAt());
        assertNotNull(heldReservation.getQrJti());
        assertEquals("Nguyen Van An", booking.getContactName());
        assertEquals("+84912345678", booking.getContactPhone());
        assertEquals("an@example.test", booking.getContactEmail());
        assertEquals(true, booking.getNeedVatInvoice());
        assertEquals("Arena Test", booking.getVatCompanyName());
        assertEquals("Chuan bi san", booking.getBookingNote());
        verify(financeLedgerService).requireNoOtherDirectBooking(booking.getUserId());
        verify(financeLedgerService).reserveDirectCommission(tenantId, 200_000L, new BigDecimal("12.5"));
        verify(financeLedgerService, never()).recordDepositCollected(any(), any());
        verify(paymentRepository, never()).save(any());
        verify(outboxEventRepository).save(any(OutboxEvent.class));
        verify(slotInventoryRepository).confirmHold(groupId, heldReservation.getSlotStart());

        // An uncertain response can safely be retried without another fee reservation or ticket email.
        orchestrator.confirmPayAtVenue(reservationId, booking.getUserId(), contact);
        verify(financeLedgerService, times(1)).reserveDirectCommission(any(), anyLong(), any());
        verify(outboxEventRepository, times(1)).save(any(OutboxEvent.class));
    }

    @Test
    void directBookingCannotBypassOnlineOnlyFrozenPolicy() {
        prepareDirectBooking();
        heldReservation.getPolicySnapshot().put("balancePaymentMode", "FULL_PREPAY");
        assertThrows(BusinessConflictException.class,
                () -> orchestrator.confirmPayAtVenue(reservationId, booking.getUserId()));
        assertDirectBookingRemainsHeld();
    }

    @Test
    void directBookingRejectsExpiredHold() {
        prepareDirectBooking();
        heldReservation.setHoldExpiresAt(Instant.now().minusSeconds(60));
        assertThrows(BusinessConflictException.class,
                () -> orchestrator.confirmPayAtVenue(reservationId, booking.getUserId()));
        assertDirectBookingRemainsHeld();
    }

    @Test
    void directBookingRejectsAnotherCustomer() {
        prepareDirectBooking();
        assertThrows(ForbiddenAccessException.class,
                () -> orchestrator.confirmPayAtVenue(reservationId, UUID.randomUUID()));
        assertDirectBookingRemainsHeld();
    }

    @Test
    void directBookingRejectsExistingQrAttemptEvenIfFailed() {
        prepareDirectBooking();
        when(paymentRepository.findFirstByBookingIdOrderByCreatedAtDescIdDesc(bookingId))
                .thenReturn(Optional.of(Payment.builder().status("FAILED").build()));
        assertThrows(BusinessConflictException.class,
                () -> orchestrator.confirmPayAtVenue(reservationId, booking.getUserId()));
        assertDirectBookingRemainsHeld();
    }

    @Test
    void directBookingRejectsExistingLegacyAttempt() {
        prepareDirectBooking();
        when(legacyHistory.hasAnyAttempt(reservationId)).thenReturn(true);
        assertThrows(BusinessConflictException.class,
                () -> orchestrator.confirmPayAtVenue(reservationId, booking.getUserId()));
        assertDirectBookingRemainsHeld();
    }

    @Test
    void directBookingDoesNotSaveContactOrConfirmWhenFinanceEligibilityFails() {
        prepareDirectBooking();
        doThrow(new BusinessConflictException("Cơ sở không còn hạn mức phí."))
                .when(financeLedgerService).reserveDirectCommission(any(), anyLong(), any());
        assertThrows(BusinessConflictException.class,
                () -> orchestrator.confirmPayAtVenue(reservationId, booking.getUserId(),
                        new ConfirmPayAtVenueRequest("Nguyen Van An", "0912345678", "an@example.test",
                                false, null, null, null)));
        assertNull(booking.getContactName());
        assertEquals("HELD", heldReservation.getStatus());
        assertEquals(70_000L, heldReservation.getDepositAmount());
        verify(bookingRepository, never()).save(any());
        verify(reservationRepository, never()).save(any());
        verifyNoInteractions(outboxEventRepository);
    }

    private Payment registerPending(String reference, long amount) {
        var p = Payment.builder().booking(booking).tenant(tenant).provider("PAYOS").providerRef(reference)
                .amount(amount).currency("VND").paymentType(amount == heldReservation.getLockedPrice() ? "FULL_SETTLEMENT" : "DEPOSIT").status("PENDING").build();
        when(paymentRepository.findByProviderAndProviderRef("PAYOS", reference)).thenReturn(Optional.of(p));
        return p;
    }

    private void prepareDirectBooking() {
        heldReservation.setUserId(booking.getUserId());
        heldReservation.setPolicySnapshot(new HashMap<>(heldReservation.getPolicySnapshot()));
        heldReservation.getPolicySnapshot().put("balancePaymentMode", "DIRECT_OPTIONAL");
        heldReservation.getPolicySnapshot().put("rentalCommissionPct", "12.5");
    }

    @Test
    void qrCreationRejectsAnUnverifiedContactBeforeCreatingPayment() {
        prepareDirectBooking();
        when(contactVerification.requireVerifiedContact(eq(heldReservation), eq(booking.getUserId()), any(), any(), any()))
                .thenThrow(new BusinessConflictException("EMAIL_VERIFICATION_REQUIRED", "Xác thực email trước."));
        var request = new com.yieldengine.record.ops.CreateQrPaymentRequest(reservationId, 70_000L,
                "Nguyen Van An", "+84912345678", "an@example.test", false, null, null, null);
        assertThrows(BusinessConflictException.class,
                () -> orchestrator.beginQrPayment(request, booking.getUserId(), "PAYOS", "TEST_NOT_CREATED"));
        verify(paymentRepository, never()).save(any());
        assertEquals("HELD", heldReservation.getStatus());
    }

    @Test
    void directConfirmationRequiresVerifiedContactEvenIfNoDepositIsRequired() {
        prepareDirectBooking();
        heldReservation.setDepositAmount(0L);
        heldReservation.getPolicySnapshot().put("balancePaymentMode", "AT_VENUE");
        when(contactVerification.requireVerifiedContact(eq(heldReservation), eq(booking.getUserId()), any(), any(), any()))
                .thenThrow(new BusinessConflictException("EMAIL_VERIFICATION_REQUIRED", "Xác thực email trước."));
        assertThrows(BusinessConflictException.class, () -> orchestrator.confirmPayAtVenue(reservationId, booking.getUserId(),
                new ConfirmPayAtVenueRequest("Nguyen Van An", "+84912345678", "an@example.test", false, null, null, null)));
        assertEquals("HELD", heldReservation.getStatus());
        verifyNoInteractions(outboxEventRepository);
    }

    private void assertDirectBookingRemainsHeld() {
        assertEquals("HELD", heldReservation.getStatus());
        assertEquals(70_000L, heldReservation.getDepositAmount());
        verifyNoInteractions(financeLedgerService, outboxEventRepository);
        verify(reservationRepository, never()).save(any());
    }

}
