package com.yieldengine.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.entity.*;
import com.yieldengine.exception.GlobalExceptionHandler;
import com.yieldengine.mapper.BookingMapper;
import com.yieldengine.record.account.NotificationCommand;
import com.yieldengine.record.finance.ReconciliationReportResponse;
import com.yieldengine.record.ops.PaymentWebhookRequest;
import com.yieldengine.repository.*;
import com.yieldengine.repository.custom.DbClockRepositoryCustom;
import com.yieldengine.service.policy.CancellationRefundPolicyEvaluator;
import com.yieldengine.service.worker.PaymentAndLedgerReconciliationScheduler;
import com.yieldengine.validate.BookingAndOpsValidator;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.CannotAcquireLockException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.data.domain.Pageable;
import org.springframework.http.MediaType;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.i18n.AcceptHeaderLocaleResolver;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@ExtendWith(MockitoExtension.class)
@DisplayName("Conflict Detection & Automatic Reconciliation Unit Tests")
class ConflictAndReconciliationTest {

    @Mock private ResourceGroupRepository resourceGroupRepository;
    @Mock private TimeSlotRepository timeSlotRepository;
    @Mock private SlotInventoryRepository slotInventoryRepository;
    @Mock private UnitRepository unitRepository;
    @Mock private UnitTimeLockRepository unitTimeLockRepository;
    @Mock private BookingRepository bookingRepository;
    @Mock private ReservationRepository reservationRepository;
    @Mock private PaymentRepository paymentRepository;
    @Mock private VnPayTransactionRepository vnPayTransactionRepository;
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
    @Mock private DbClockRepositoryCustom dbClockRepository;
    @Mock private ContactVerificationService contactVerification;

    @Mock private VnPayPaymentService vnPayPaymentService;
    @Mock private VietQrBankTransferRepository vietQrBankTransferRepository;
    @Mock private UserRoleRepository userRoleRepository;
    @Mock private UserNotificationService userNotificationService;

    @RestController
    static class ConflictProbeController {
        @GetMapping("/probe/optimistic")
        public void optimistic() {
            throw new OptimisticLockingFailureException("stale version");
        }

        @GetMapping("/probe/lock")
        public void lock() {
            throw new CannotAcquireLockException("lock_timeout exceeded");
        }
    }

    @Test
    @DisplayName("GlobalExceptionHandler returns localized 409 CONFLICT for optimistic and pessimistic lock conflicts")
    void lockConflictsReturnLocalized409() throws Exception {
        AcceptHeaderLocaleResolver resolver = new AcceptHeaderLocaleResolver();
        resolver.setDefaultLocale(Locale.forLanguageTag("vi"));
        resolver.setSupportedLocales(List.of(Locale.forLanguageTag("vi"), Locale.ENGLISH));
        MockMvc mvc = MockMvcBuilders.standaloneSetup(new ConflictProbeController())
                .setControllerAdvice(new GlobalExceptionHandler())
                .setLocaleResolver(resolver)
                .build();

        mvc.perform(get("/probe/optimistic").accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("OPTIMISTIC_LOCK"));

        String enLock = mvc.perform(get("/probe/lock").header("Accept-Language", "en"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("LOCK_CONTENTION"))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        assertTrue(enLock.contains("modified by another request"));
    }

    @Test
    @DisplayName("Expired hold past regrant grace window skips auto-confirm and routes payment to REVIEW_REQUIRED")
    void expiredHoldPastGraceWindowRoutesToReviewRequired() {
        TicketPassService ticketPassService = new TicketPassService(
                resourceGroupRepository, bookingRepository, paymentRepository,
                priceLockTokenService, pricingEngineService
        );
        BookingOrchestratorService orchestrator = new BookingOrchestratorService(
                resourceGroupRepository, timeSlotRepository, slotInventoryRepository,
                unitRepository, unitTimeLockRepository, bookingRepository,
                reservationRepository, paymentRepository, vnPayTransactionRepository, consumedTokenRepository,
                idempotencyKeyRepository, outboxEventRepository, priceLockTokenService,
                ticketPassService, pricingEngineService, new CancellationRefundPolicyEvaluator(),
                financeLedgerService, auditLogService, bookingValidator,
                bookingMapper, eventPublisher, dbClockRepository, new ObjectMapper(), contactVerification
        );
        ReflectionTestUtils.setField(orchestrator, "regrantGraceMinutes", 15);

        Instant now = Instant.now();
        UUID resId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        UUID tenantId = UUID.randomUUID();
        UUID bookingId = UUID.randomUUID();
        Tenant tenant = Tenant.builder().id(tenantId).code("T1").name("Venue").build();
        ResourceGroup group = ResourceGroup.builder().tenant(tenant).name("Court A").slotMinutes(60).build();
        group.setId(groupId);
        Unit unit = Unit.builder().tenantId(tenantId).resourceGroup(group).unitNumber("S1").build();
        unit.setId(UUID.randomUUID());
        Booking booking = Booking.builder().tenant(tenant).userId(UUID.randomUUID()).status("EXPIRED").build();
        booking.setId(bookingId);
        Reservation expiredRes = Reservation.builder()
                .id(new ReservationId(resId, now.plus(Duration.ofHours(3))))
                .tenantId(tenantId)
                .groupId(groupId)
                .unit(unit)
                .bookingId(bookingId)
                .userId(booking.getUserId())
                .status("EXPIRED")
                .holdExpiresAt(now.minus(Duration.ofMinutes(25)))
                .lockedPrice(200_000L)
                .depositAmount(70_000L)
                .build();

        Payment pendingPayment = Payment.builder()
                .tenant(tenant)
                .booking(booking)
                .provider("VNPAY_ESCROW")
                .providerRef("VNP_LATE_GRACE")
                .amount(70_000L)
                .status("PENDING")
                .build();
        pendingPayment.setId(UUID.randomUUID());

        when(dbClockRepository.now()).thenReturn(now);
        when(reservationRepository.lockByReservationId(resId)).thenReturn(Optional.of(expiredRes));
        when(bookingRepository.findById(bookingId)).thenReturn(Optional.of(booking));
        when(resourceGroupRepository.findById(groupId)).thenReturn(Optional.of(group));
        when(paymentRepository.findByProviderAndProviderRef("VNPAY_ESCROW", "VNP_LATE_GRACE"))
                .thenReturn(Optional.of(pendingPayment));
        when(paymentRepository.save(any())).thenAnswer(inv -> inv.getArgument(0));

        orchestrator.processPaymentWebhook(new PaymentWebhookRequest(
                "VNPAY_ESCROW", "VNP_LATE_GRACE", resId, expiredRes.getSlotStart(), 70_000L, "SUCCESS"
        ));

        assertEquals("REVIEW_REQUIRED", pendingPayment.getStatus());
        verify(unitTimeLockRepository, never()).insertBookingIfAvailable(any(), any(), any(), any(), any(), any());
        verify(financeLedgerService, never()).recordDepositCollected(any(), any());
    }

    @Test
    @DisplayName("Automatic scheduler reconciles stuck PENDING VNPAY rows and alerts ACCOUNTANT on unbalanced/review items")
    void schedulerReconcilesPendingAndAlertsAccountants() {
        PaymentAndLedgerReconciliationScheduler scheduler = new PaymentAndLedgerReconciliationScheduler(
                vnPayTransactionRepository,
                vnPayPaymentService,
                paymentRepository,
                vietQrBankTransferRepository,
                financeLedgerService,
                userRoleRepository,
                userNotificationService,
                auditLogService
        );

        when(vnPayPaymentService.isMerchantApiConfigured()).thenReturn(true);
        VnPayTransaction t1 = VnPayTransaction.builder().txnRef("TXN_OK").build();
        VnPayTransaction t2 = VnPayTransaction.builder().txnRef("TXN_ERR").build();
        when(vnPayTransactionRepository.findStuckPendingForQueryDr(any(), any(), any(Pageable.class)))
                .thenReturn(List.of(t1, t2));
        when(vnPayPaymentService.reconcilePendingTransaction("TXN_OK")).thenReturn("RECONCILED_SUCCESS:CONFIRMED");
        when(vnPayPaymentService.reconcilePendingTransaction("TXN_ERR")).thenThrow(new IllegalStateException("timeout"));

        int resolved = scheduler.reconcileStuckPendingVnPay();
        assertEquals(1, resolved);

        UUID accountantId = UUID.randomUUID();
        when(financeLedgerService.reconcile(isNull(), isNull(), any())).thenReturn(
                new ReconciliationReportResponse(null, Instant.EPOCH, Instant.now(), 200_000L, 200_000L, 20_000L, 180_000L, 0L, 0L, 0L, false)
        );
        when(paymentRepository.countByStatus("REVIEW_REQUIRED")).thenReturn(2L);
        when(vietQrBankTransferRepository.countByStatus("REVIEW_REQUIRED")).thenReturn(1L);
        when(userRoleRepository.findActiveUserIdsByRoleCodes(List.of("ACCOUNTANT", "ADMIN")))
                .thenReturn(List.of(accountantId));

        var summary = scheduler.runDailyLedgerReconciliation();
        assertFalse(summary.doubleEntryBalanced());
        assertEquals(2L, summary.pendingReviewPayments());
        assertEquals(1L, summary.pendingReviewVietQr());

        ArgumentCaptor<NotificationCommand> captor = ArgumentCaptor.forClass(NotificationCommand.class);
        verify(userNotificationService).notify(captor.capture());
        assertEquals(accountantId, captor.getValue().userId());
        assertEquals("ACCOUNTANT", captor.getValue().roleScope());
        assertEquals("RECONCILIATION_ALERT", captor.getValue().category());
        assertEquals("URGENT", captor.getValue().priority());
        verify(auditLogService).record(isNull(), eq("SYSTEM"), isNull(), eq("AUTO_RECONCILIATION_CHECK"), eq("LEDGER"), anyString(), anyMap());
    }
}
