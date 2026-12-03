package com.yieldengine;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.yieldengine.config.PricingProperties;
import com.yieldengine.record.auth.*;
import com.yieldengine.record.finance.CreateCommissionRuleRequest;
import com.yieldengine.record.finance.ReconciliationReportResponse;
import com.yieldengine.record.ops.CancelBookingResponse;
import com.yieldengine.record.ops.CheckInResponse;
import com.yieldengine.record.ops.CreateQrPaymentRequest;
import com.yieldengine.utils.CryptoHashUtils;
import com.yieldengine.record.ops.OpenConversationRequest;
import com.yieldengine.record.ops.BookingPaymentStatus.State;
import com.yieldengine.record.ops.QrCodeResponse;
import com.yieldengine.record.ops.SendMessageRequest;
import com.yieldengine.dto.request.CreateTimeSlotRequest;
import com.yieldengine.dto.request.HoldSlotRequest;
import com.yieldengine.dto.response.HoldSlotResponse;
import com.yieldengine.dto.response.PriceQuoteResponse;
import com.yieldengine.entity.CancellationPolicy;
import com.yieldengine.entity.CancellationPolicyTier;
import com.yieldengine.entity.CancellationPolicyTierId;
import com.yieldengine.entity.Conversation;
import com.yieldengine.enums.ReservationStatus;
import com.yieldengine.exception.*;
import com.yieldengine.security.AuthContext;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.*;
import com.yieldengine.service.policy.CancellationRefundPolicyEvaluator;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.jdbc.core.JdbcTemplate;

import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = {
        "pricing.token.secret-key=IntegrationTestPriceLockSecretKeyHMACSHA256AtLeast256BitsLong!",
        "pricing.token.qr-secret-key=IntegrationTestQrCheckInSecretKeyHMACSHA256AtLeast256BitsLong!",
        "payos.enabled=false"
})
@AutoConfigureMockMvc
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("V3 Marketplace End-to-End & Domain Invariant Suite (PostgreSQL 16 + Redis 7)")
class V3MarketplaceIntegrationTest {

    private static final UUID DEFAULT_TENANT_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final UUID DEFAULT_GROUP_ID = UUID.fromString("a0000000-0000-0000-0000-000000000001");

    private static final ObjectMapper JSON = new ObjectMapper();

    @Autowired
    private AuthService authService;

    @Autowired
    private SessionStorePort sessionStore;

    @Autowired
    private InventoryService inventoryService;

    @Autowired
    private PricingEngineService pricingEngineService;

    @Autowired
    private BookingOrchestratorService bookingOrchestratorService;

    @Autowired
    private CheckInService checkInService;

    @Autowired
    private CustomerTicketReadService customerTickets;

    @Autowired
    private CheckoutPaymentService checkoutPayment;

    @Autowired
    private MockMvc mvc;


    @Autowired
    private ChatService chatService;

    @Autowired
    private FinanceLedgerService financeLedgerService;

    @Autowired
    private CancellationRefundPolicyEvaluator policyEvaluator;

    @Autowired
    private com.yieldengine.repository.TenantRepository tenantRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private String originalOperatingHours;

    @BeforeEach
    void isolatedCalendarFixture() throws Exception {
        originalOperatingHours=jdbcTemplate.queryForObject("SELECT operating_hours::text FROM resource_groups WHERE id=?",String.class,DEFAULT_GROUP_ID);
        // Calendar, ledger and identity cases require midnight boundaries; opening-hour policy is tested separately.
        var hours=java.util.stream.IntStream.rangeClosed(1,7).mapToObj(day->Map.of(
                "dayOfWeek",day,"opensAt","00:00:00","closesAt","00:00:00","closesNextDay",true)).toList();
        jdbcTemplate.update("UPDATE resource_groups SET operating_hours=?::jsonb WHERE id=?",JSON.writeValueAsString(hours),DEFAULT_GROUP_ID);
    }

    @AfterEach
    void clearSecurityContext() {
        if(originalOperatingHours!=null) jdbcTemplate.update("UPDATE resource_groups SET operating_hours=?::jsonb WHERE id=?",originalOperatingHours,DEFAULT_GROUP_ID);
        AuthContext.clear();
    }

    @Test
    @Order(13)
    void customerScheduleReadsOnlyOwnReservationsInsideTheVietnameseWeek() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var customer = registerVerified(new RegisterRequest("schedule_" + suffix, suffix + "@example.test",
                "Pass12345!", "Test", "Schedule", null));
        var stranger = registerVerified(new RegisterRequest("other_" + suffix, "other-" + suffix + "@example.test",
                "Pass12345!", "Test", "Other", null));
        var customerLogin = authService.login(new LoginRequest(customer.username(), "Pass12345!"));
        var otherLogin = authService.login(new LoginRequest(stranger.username(), "Pass12345!"));

        var zone = java.time.ZoneId.of("Asia/Ho_Chi_Minh");
        var monday = java.time.LocalDate.now(zone).with(java.time.temporal.TemporalAdjusters.next(java.time.DayOfWeek.MONDAY))
                .plusWeeks(1);
        var opens = monday.atStartOfDay(zone).toInstant();
        var closes = monday.plusWeeks(1).atStartOfDay(zone).toInstant();
        AuthContext.set(sessionStore.findSession(customerLogin.accessToken()).orElseThrow(), customerLogin.accessToken());
        var lastWeek = createPaymentTestHold(opens.minusSeconds(3600), customer.id());
        var opening = createPaymentTestHold(opens, customer.id());
        var later = createPaymentTestHold(opens.plusSeconds(7200), customer.id());
        var nextWeek = createPaymentTestHold(closes, customer.id());

        AuthContext.set(sessionStore.findSession(otherLogin.accessToken()).orElseThrow(), otherLogin.accessToken());
        var otherBooking = createPaymentTestHold(opens.plusSeconds(3600), stranger.id());

        jdbcTemplate.update("UPDATE time_slots SET slot_end = slot_start + INTERVAL '45 minutes' WHERE group_id = ? AND slot_start = ?",
                DEFAULT_GROUP_ID, java.sql.Timestamp.from(opens));
        jdbcTemplate.update("UPDATE reservations SET hold_expires_at = now() - INTERVAL '1 minute' WHERE id = ?",
                later.getReservationId());

        String path = "/api/v1/bookings/my-schedule";
        AuthContext.clear();
        assertEquals(401, mvc.perform(MockMvcRequestBuilders.get(path)).andReturn().getResponse().getStatus());
        var request = MockMvcRequestBuilders.get(path).param("weekStart", monday.plusDays(2).toString())
                .param("userId", stranger.id().toString()).header("Authorization", "Bearer " + customerLogin.accessToken());
        var response = mvc.perform(request).andReturn().getResponse();
        assertEquals(200, response.getStatus(), response.getContentAsString());
        assertEquals("no-store", response.getHeader("Cache-Control"));

        var week = JSON.readTree(response.getContentAsString());
        assertEquals(monday.toString(), week.path("weekStart").asText());
        var bookings = week.path("bookings");
        assertEquals(2, bookings.size());
        assertEquals(opening.getReservationId().toString(), bookings.get(0).path("reservationId").asText());
        assertEquals(opens, Instant.parse(bookings.get(0).path("slotStart").asText()));
        assertEquals(opens.plusSeconds(2700), Instant.parse(bookings.get(0).path("slotEnd").asText()));
        assertEquals("HELD", bookings.get(0).path("status").asText());
        assertFalse(bookings.get(0).path("unitNumber").asText().isBlank());
        assertEquals(later.getReservationId().toString(), bookings.get(1).path("reservationId").asText());
        assertEquals("EXPIRED", bookings.get(1).path("status").asText());
        assertTrue(bookings.get(1).path("holdExpiresAt").isNull());

        var previous = mvc.perform(MockMvcRequestBuilders.get(path).param("weekStart", monday.minusWeeks(1).toString())
                .header("Authorization", "Bearer " + customerLogin.accessToken())).andReturn().getResponse();
        assertEquals(lastWeek.getReservationId().toString(), JSON.readTree(previous.getContentAsString())
                .at("/bookings/0/reservationId").asText());
        var next = mvc.perform(MockMvcRequestBuilders.get(path).param("weekStart", monday.plusWeeks(1).toString())
                .header("Authorization", "Bearer " + customerLogin.accessToken())).andReturn().getResponse();
        assertEquals(nextWeek.getReservationId().toString(), JSON.readTree(next.getContentAsString())
                .at("/bookings/0/reservationId").asText());
        var other = mvc.perform(MockMvcRequestBuilders.get(path).param("weekStart", monday.toString())
                .header("Authorization", "Bearer " + otherLogin.accessToken())).andReturn().getResponse();
        var otherWeek = JSON.readTree(other.getContentAsString()).path("bookings");
        assertEquals(1, otherWeek.size());
        assertEquals(otherBooking.getReservationId().toString(), otherWeek.get(0).path("reservationId").asText());
    }

    @Test
    @Order(1)
    @DisplayName("BRD Worked Example: 35% Deposit & 11-Hour Cancellation Tier Boundary (11h01m vs 10h59m)")
    void testBrdWorkedCancellationBoundaryAndVenueOverride() {
        long lockedPrice = 100_000L;
        short depositPct = 35;
        long deposit = policyEvaluator.calculateDepositAmount(lockedPrice, depositPct);
        assertEquals(35_000L, deposit);

        UUID policyId = UUID.randomUUID();
        CancellationPolicy policy = CancellationPolicy.builder()
                .name("11h Cutoff Policy")
                .tenantId(DEFAULT_TENANT_ID)
                .tiers(List.of(CancellationPolicyTier.builder()
                        .id(new CancellationPolicyTierId(policyId, 11))
                        .refundPercent((short) 100)
                        .build()))
                .build();

        Map<String, Object> snapshot = policyEvaluator.createPolicySnapshot(policy, depositPct);
        Instant slotStart = Instant.parse("2026-12-10T11:00:00Z"); // 18:00 ICT

        // Case 1: 22 hours before start -> 100% refund (35,000 VND)
        var early = policyEvaluator.evaluate(deposit, snapshot, slotStart, slotStart.minus(Duration.ofHours(22)), false);
        assertEquals(35_000L, early.refundAmount());
        assertEquals(0L, early.forfeitedAmount());

        // Case 2: 11h 01m before start -> 100% refund (35,000 VND)
        var justBeforeCutoff = policyEvaluator.evaluate(deposit, snapshot, slotStart, slotStart.minus(Duration.ofMinutes(661)), false);
        assertEquals(35_000L, justBeforeCutoff.refundAmount());
        assertEquals(0L, justBeforeCutoff.forfeitedAmount());

        // Case 3: 10h 59m before start -> 0% refund, 35,000 VND forfeited
        var justAfterCutoff = policyEvaluator.evaluate(deposit, snapshot, slotStart, slotStart.minus(Duration.ofMinutes(659)), false);
        assertEquals(0L, justAfterCutoff.refundAmount());
        assertEquals(35_000L, justAfterCutoff.forfeitedAmount());

        // Case 4: Venue-initiated cancellation at 1h before start -> 100% refund (FR-22)
        var venueCancel = policyEvaluator.evaluate(deposit, snapshot, slotStart, slotStart.minus(Duration.ofHours(1)), true);
        assertEquals(35_000L, venueCancel.refundAmount());
        assertEquals(0L, venueCancel.forfeitedAmount());
    }

    @Test
    @Order(2)
    @DisplayName("State Machine & Purpose-Isolated Cryptographic Tokens Reject Cross-Use")
    void testReservationStateMachineAndKeyPurposeIsolation() {
        assertTrue(ReservationStatus.HELD.canTransitionTo(ReservationStatus.CONFIRMED));
        assertTrue(ReservationStatus.EXPIRED.canTransitionTo(ReservationStatus.CONFIRMED)); // Late payment re-grant
        assertFalse(ReservationStatus.COMPLETED.canTransitionTo(ReservationStatus.CANCELLED));
        assertThrows(IllegalStateException.class,
                () -> ReservationStatus.COMPLETED.assertCanTransitionTo(ReservationStatus.CANCELLED));

        PricingProperties props = new PricingProperties();
        props.getToken().setSecretKey("IntegrationTestPriceLockSecretKeyHMACSHA256AtLeast256BitsLong!");
        props.getToken().setQrSecretKey("IntegrationTestQrCheckInSecretKeyHMACSHA256AtLeast256BitsLong!");
        ObjectMapper mapper = new ObjectMapper().findAndRegisterModules();
        PriceLockTokenService tokenSvc = new PriceLockTokenService(props, mapper);

        String priceToken = tokenSvc.generateToken(
                "KEY_1", UUID.randomUUID(), DEFAULT_TENANT_ID, "u1", DEFAULT_GROUP_ID,
                Instant.now().plusSeconds(3600), 200_000L, Instant.now().plusSeconds(600)
        );
        // Price token must NEVER validate as a QR check-in token
        assertThrows(InvalidTokenSignatureException.class, () -> tokenSvc.verifyAndExtractQrToken(priceToken));
    }

    @Test
    @Order(3)
    @DisplayName("Identity, RBAC Scope Validation, Brute-Force Lockout & Soft-Delete Redis Session Revocation")
    void testIdentityRbacBruteForceAndSoftDelete() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var adminReg = registerVerified(new RegisterRequest(
                "admin_" + suffix, "admin_" + suffix + "@test.vn", "StrongPass123!", "System", "Admin", null));
        var admin2Reg = registerVerified(new RegisterRequest(
                "admin2_" + suffix, "admin2_" + suffix + "@test.vn", "StrongPass123!", "Backup", "Admin", null));
        var playerReg = registerVerified(new RegisterRequest(
                "player_" + suffix, "player_" + suffix + "@test.vn", "PlayerPass123!", "Minh", "Nguyen", null));

        var adminAuth = authService.login(new LoginRequest(adminReg.username(), "StrongPass123!"));
        var adminPrincipal = sessionStore.findSession(adminAuth.accessToken()).orElseThrow();

        // Grant ADMIN to both admins so we can also test scope rules
        authService.assignRole(adminReg.id(), new AssignRoleRequest("ADMIN", null), adminPrincipal);
        authService.assignRole(admin2Reg.id(), new AssignRoleRequest("ADMIN", null), adminPrincipal);

        // UC-03 Exc 3.1: Tenant role MANAGER without tenantId must be rejected
        assertThrows(IllegalArgumentException.class,
                () -> authService.assignRole(playerReg.id(), new AssignRoleRequest("MANAGER", null), adminPrincipal));

        // Login player and verify session exists in Redis
        var playerAuth = authService.login(new LoginRequest(playerReg.username(), "PlayerPass123!"));
        assertTrue(sessionStore.findSession(playerAuth.accessToken()).isPresent());

        // NFR-02: 5 consecutive wrong passwords lock the account temporarily
        var bruteTarget = registerVerified(new RegisterRequest(
                "brute_" + suffix, "brute_" + suffix + "@test.vn", "CorrectPass123!", "Brute", "Target", null));
        for (int i = 0; i < 5; i++) {
            assertThrows(UnauthorizedException.class,
                    () -> authService.login(new LoginRequest(bruteTarget.username(), "WrongPass!")));
        }
        assertThrows(UnauthorizedException.class,
                () -> authService.login(new LoginRequest(bruteTarget.username(), "CorrectPass123!")));

        // FR-05 & NFR-05: Soft-delete (INACTIVE) immediately revokes Redis session & blocks login
        authService.changeAccountStatus(playerReg.id(), "INACTIVE", adminPrincipal);
        assertTrue(sessionStore.findSession(playerAuth.accessToken()).isEmpty(), "Redis session must be revoked on INACTIVE");
        assertThrows(UnauthorizedException.class,
                () -> authService.login(new LoginRequest(playerReg.username(), "PlayerPass123!")));
    }

    @Test
    @Order(4)
    @DisplayName("PostgreSQL 16 Physical Constraints: GiST Commission Overlap & Append-Only Ledger Trigger")
    void testPostgresGistCommissionOverlapAndAppendOnlyTriggers() {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var acctUser = registerVerified(new RegisterRequest(
                "acct_" + suffix, "acct_" + suffix + "@test.vn", "AcctPass123!", "Ke", "Toan", null));

        var isolatedVenue = tenantRepository.save(com.yieldengine.entity.Tenant.builder()
                .code("VENUE_" + suffix.toUpperCase())
                .name("Isolated Commission Test Venue " + suffix)
                .status("ACTIVE")
                .build());

        // Create venue-wide commission rule (sportTypeId = NULL) for 2028
        Instant from1 = Instant.parse("2028-01-01T00:00:00Z");
        Instant to1 = Instant.parse("2028-07-01T00:00:00Z");
        financeLedgerService.createCommissionRule(new CreateCommissionRuleRequest(
                isolatedVenue.getId(), null, BigDecimal.valueOf(12.50), "COLLECTED_DEPOSIT", true, from1, to1
        ), acctUser.id());

        // Overlapping rule with sportTypeId = NULL must be rejected by PostgreSQL GiST COALESCE exclusion!
        Instant overlapFrom = Instant.parse("2028-05-01T00:00:00Z");
        Instant overlapTo = Instant.parse("2028-12-01T00:00:00Z");
        assertThrows(BusinessConflictException.class, () -> financeLedgerService.createCommissionRule(
                new CreateCommissionRuleRequest(
                        isolatedVenue.getId(), null, BigDecimal.valueOf(15.00), "COLLECTED_DEPOSIT", true, overlapFrom, overlapTo
                ), acctUser.id()
        ));
    }

    @Test
    @Order(5)
    @DisplayName("Full E2E Flow: Discovery -> Quote -> Idempotent Hold -> Webhook -> QR Scan -> Double-Entry Ledger & Chat")
    void testEndToEndBookingDepositQrCheckInChatAndLedger() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);

        // 1. Setup Player, Venue1 Staff, Venue2 Staff, and Accountant
        var setupAdmin = registerVerified(new RegisterRequest(
                "sys_" + suffix, "sys_" + suffix + "@test.vn", "AdminPass123!", "Sys", "Admin", null));
        var dummyPrincipal = new com.yieldengine.record.security.SessionPrincipal(
                setupAdmin.id(), setupAdmin.username(),
                List.of(new com.yieldengine.record.security.RoleGrant("ADMIN", "PLATFORM", null)),
                Instant.now(), Instant.now().plusSeconds(3600)
        );

        var player = registerVerified(new RegisterRequest(
                "p_" + suffix, "p_" + suffix + "@test.vn", "Pass12345!", "Player", "One", null));
        var manager = registerVerified(new RegisterRequest(
                "m_" + suffix, "m_" + suffix + "@test.vn", "Pass12345!", "Venue", "Manager", null));
        authService.assignRole(manager.id(), new AssignRoleRequest("MANAGER", DEFAULT_TENANT_ID), dummyPrincipal);

        var managerAuth = authService.login(new LoginRequest(manager.username(), "Pass12345!"));
        var managerPrincipal = sessionStore.findSession(managerAuth.accessToken()).orElseThrow();
        var staff = authService.createVenueStaff(DEFAULT_TENANT_ID, new CreateStaffRequest(
                "s_" + suffix, "s_" + suffix + "@test.vn", "Pass12345!", "Court", "Staff"), managerPrincipal);

        var staffAuth = authService.login(new LoginRequest(staff.username(), "Pass12345!"));
        var staffPrincipal = sessionStore.findSession(staffAuth.accessToken()).orElseThrow();
        var playerAuth = authService.login(new LoginRequest(player.username(), "Pass12345!"));
        var playerPrincipal = sessionStore.findSession(playerAuth.accessToken()).orElseThrow();

        // 2. Create a future slot & verify published listing discovery
        Instant slotStart = Instant.now().plus(Duration.ofDays(3)).truncatedTo(ChronoUnit.HOURS)
                .plusSeconds((suffix.hashCode() & 0x7f) * 3600L);
        Instant slotEnd = slotStart.plus(Duration.ofHours(1));
        inventoryService.createTimeSlot(CreateTimeSlotRequest.builder()
                .groupId(DEFAULT_GROUP_ID)
                .slotStart(slotStart)
                .slotEnd(slotEnd)
                .totalCapacity(10)
                .contextMultiplier(BigDecimal.ONE)
                .build());

        var listings = inventoryService.browsePublishedListings("PICKLEBALL", DEFAULT_TENANT_ID, slotStart.minusSeconds(60), slotEnd.plusSeconds(60));
        assertFalse(listings.isEmpty());

        // 3. Lock dynamic price & Hold court with Idempotency-Key
        AuthContext.set(playerPrincipal, playerAuth.accessToken());
        PriceQuoteResponse quote = pricingEngineService.getPriceQuote(DEFAULT_GROUP_ID, slotStart, player.id().toString());
        assertTrue(quote.getCurrentPrice() >= 120_000L && quote.getCurrentPrice() <= 350_000L);

        String idemKey = "idem-" + UUID.randomUUID();
        HoldSlotRequest holdReq = HoldSlotRequest.builder()
                .groupId(DEFAULT_GROUP_ID)
                .slotStart(slotStart)
                .userId(player.id().toString())
                .priceLockToken(quote.getPriceLockToken())
                .build();

        com.yieldengine.fixtures.VerifiedContactFixtures.profileEmail(jdbcTemplate, player.id());
        HoldSlotResponse held = bookingOrchestratorService.holdSlot(holdReq, idemKey);
        assertEquals("HELD", held.getStatus());
        assertEquals((quote.getCurrentPrice() * 35) / 100L, held.getDepositAmount());

        // Idempotent retry with exact same key + payload returns identical reservationId
        HoldSlotResponse retryHeld = bookingOrchestratorService.holdSlot(holdReq, idemKey);
        assertEquals(held.getReservationId(), retryHeld.getReservationId());

        // Reuse same Idempotency-Key with different payload -> 422 Unprocessable Entity
        HoldSlotRequest tamperedHold = HoldSlotRequest.builder()
                .groupId(DEFAULT_GROUP_ID)
                .slotStart(slotStart)
                .userId("different-user")
                .priceLockToken(quote.getPriceLockToken())
                .build();
        assertThrows(IdempotencyConflictException.class,
                () -> bookingOrchestratorService.holdSlot(tamperedHold, idemKey));

        assertTrue(checkoutPayment.configuredProviders().isEmpty(), "No live gateway credentials in this domain fixture");
        assertEquals(State.NOT_STARTED, checkoutPayment.getStatus(held.getReservationId(), player.id()).paymentStatus());
        assertThrows(ForbiddenAccessException.class, () -> checkoutPayment.getStatus(held.getReservationId(), manager.id()));
        com.yieldengine.fixtures.VerifiedContactFixtures.bookingContact(jdbcTemplate, held.getBookingId());
        var request = new CreateQrPaymentRequest(held.getReservationId(), held.getDepositAmount(),
                "Test Customer", "+84912345678", player.email(), false, null, null, null);
        String reference = "PY_DOMAIN_" + suffix;
        bookingOrchestratorService.beginQrPayment(request, player.id(), "PAYOS", reference);
        assertEquals(State.PENDING, checkoutPayment.getStatus(held.getReservationId(), player.id()).paymentStatus());
        assertEquals(0, checkoutPayment.getStatus(held.getReservationId(), player.id()).paidAmount());
        assertThrows(BusinessConflictException.class, () -> checkInService.issueOrGetQrCode(held.getReservationId()));
        // Signature/controller behavior is covered by PayOsCollectionIntegrationTest; exercise domain effects here.
        bookingOrchestratorService.processPaymentWebhook(new com.yieldengine.record.ops.PaymentWebhookRequest(
                "PAYOS", reference, held.getReservationId(), held.getSlotStart(), held.getDepositAmount(), "SUCCESS"));
        var verified = checkoutPayment.getStatus(held.getReservationId(), player.id());
        assertEquals(State.VERIFIED, verified.paymentStatus());
        assertEquals(held.getDepositAmount(), verified.paidAmount());
        assertEquals(reference, verified.providerReference());

        var ticket = customerTickets.listTickets(player.id(), held.getReservationId(), 0, 1).get(0);
        assertEquals(reference, ticket.providerReference());
        assertEquals(held.getDepositAmount(), ticket.paidOnlineAmount());
        assertNotNull(ticket.paidAt());
        assertNotNull(ticket.qrToken());
        assertTrue(customerTickets.listPaymentHistory(player.id(), 0, 100).stream()
                .anyMatch(row -> held.getReservationId().equals(row.reservationId())));

        // 5. Player retrieves QR Code
        QrCodeResponse qr = checkInService.issueOrGetQrCode(held.getReservationId());
        assertNotNull(qr.qrToken());

        // 6. Venue Staff scans QR -> COMPLETED; Second scan -> 409 Conflict
        AuthContext.set(staffPrincipal, staffAuth.accessToken());
        long counterAmount = held.getLockedPrice() - held.getDepositAmount();
        assertThrows(BusinessConflictException.class, () -> checkInService.scanQrCheckIn(qr.qrToken()));
        assertThrows(BusinessConflictException.class, () -> checkInService.scanQrCheckIn(qr.qrToken(), null, counterAmount - 1));
        CheckInResponse checkIn = checkInService.scanQrCheckIn(qr.qrToken(), null, counterAmount);
        assertEquals(counterAmount, jdbcTemplate.queryForObject(
                "SELECT amount FROM counter_rental_receipts WHERE reservation_id=?", Long.class, held.getReservationId()));
        assertEquals(0, checkoutPayment.getStatus(held.getReservationId(), player.id()).remainingAtVenue());
        assertEquals("COMPLETED", checkIn.reservationStatus());
        assertThrows(BusinessConflictException.class, () -> checkInService.scanQrCheckIn(qr.qrToken()));

        var settlementBefore = settlements.balance(DEFAULT_TENANT_ID);
        assertTrue(settlementBefore.held() > 0);
        disputes.open(held.getReservationId(), player.id(), "Kiểm tra biên lai");
        assertThrows(BusinessConflictException.class, () -> disputes.open(held.getReservationId(), player.id(), "Đơn trùng"));
        assertTrue(disputes.pending().stream().anyMatch(item -> item.reservationId().equals(held.getReservationId())));
        assertEquals(settlementBefore.held(), settlements.balance(DEFAULT_TENANT_ID).held());
        disputes.release(held.getReservationId(), player.id(), "QA verified the disputed receipt");
        assertFalse(disputes.pending().stream().anyMatch(item -> item.reservationId().equals(held.getReservationId())));

        // 7. Chat between Player and Staff (when staff chat enabled vs disabled)
        AuthContext.set(playerPrincipal, playerAuth.accessToken());
        Conversation conv = chatService.openOrGetConversation(new OpenConversationRequest(DEFAULT_TENANT_ID, held.getBookingId()));
        var m1 = chatService.sendMessage(conv.getId(), new SendMessageRequest("Cho mình hỏi sân có cho thuê vợt không?"));
        assertNotNull(m1.getMessageId());

        // Append-only trigger on messages must reject UPDATE
        assertThrows(Exception.class,
                () -> jdbcTemplate.update("UPDATE messages SET body = 'edited' WHERE id = ?", m1.getMessageId()));

        AuthContext.set(staffPrincipal, staffAuth.accessToken());
        var m2 = chatService.sendMessage(conv.getId(), new SendMessageRequest("Dạ sân có sẵn vợt cho thuê ạ!"));
        assertEquals("STAFF", m2.getSenderRole());

        // 8. Verify Double-Entry Ledger Balance & Append-Only Trigger on ledger_entries
        ReconciliationReportResponse recon = financeLedgerService.reconcile(
                DEFAULT_TENANT_ID, Instant.now().minusSeconds(3600), Instant.now().plusSeconds(3600)
        );
        assertTrue(recon.doubleEntryBalanced(), "Double-entry ledger debits must equal credits");
        assertTrue(recon.totalPlatformCommission() > 0, "Platform commission must be recorded on completed rental");
        assertTrue(recon.totalVenuePayable() > 0, "Venue net payable must be recorded on completed rental");

        assertThrows(Exception.class,
                () -> jdbcTemplate.update("DELETE FROM ledger_entries WHERE reservation_id = ?", held.getReservationId()));

    }
    @Test
    @Order(6)
    void retiredCheckoutRoutesCannotWritePaymentState() throws Exception {
        for (String route : List.of("/api/v1/payments/webhook", "/api/v1/bookings/" + UUID.randomUUID() + "/confirm")) {
            int code = mvc.perform(MockMvcRequestBuilders.post(route))
                    .andReturn().getResponse().getStatus();
            assertTrue(code >= 400, "Retired checkout routes must reject requests");
        }
    }




    @Test
    @Order(9)
    void noDepositBookingLeavesTheFullPricePayableAtTheVenue() {
        var player = registerVerified(new RegisterRequest("onsite_" + UUID.randomUUID().toString().substring(0, 8),
                UUID.randomUUID() + "@example.test", "Pass12345!", "Test", "Player", null));
        var login = authService.login(new LoginRequest(player.username(), "Pass12345!"));
        AuthContext.set(sessionStore.findSession(login.accessToken()).orElseThrow(), login.accessToken());
        Integer original = jdbcTemplate.queryForObject("SELECT deposit_percent FROM resource_groups WHERE id = ?", Integer.class, DEFAULT_GROUP_ID);
        HoldSlotResponse hold;
        try {
            jdbcTemplate.update("UPDATE resource_groups SET deposit_percent = 0 WHERE id = ?", DEFAULT_GROUP_ID);
            hold = createPaymentTestHold(Instant.now().plus(Duration.ofDays(8)).truncatedTo(ChronoUnit.MILLIS), player.id());
        } finally {
            jdbcTemplate.update("UPDATE resource_groups SET deposit_percent = ? WHERE id = ?", original, DEFAULT_GROUP_ID);
        }
        assertEquals("HELD", hold.getStatus());
        bookingOrchestratorService.confirmPayAtVenue(hold.getReservationId(), player.id());
        var status = checkoutPayment.getStatus(hold.getReservationId(), player.id());
        assertEquals("CONFIRMED", status.reservationStatus());
        assertEquals(State.NO_DEPOSIT, status.paymentStatus());
        assertEquals(0, status.paidAmount());
        assertEquals(hold.getLockedPrice(), status.remainingAtVenue());
        assertNull(status.paymentQr());
        assertNotNull(checkInService.issueOrGetQrCode(hold.getReservationId()).qrToken());
    }


    @Test
    @Order(11)
    void venueDashboardReadsVerifiedMoneyAndWeeklyActivityWithinStaffScope() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var player = registerVerified(new RegisterRequest("dashboard_" + suffix, suffix + "@example.test",
                "Pass12345!", "Test", "Player", null));
        var login = authService.login(new LoginRequest(player.username(), "Pass12345!"));
        var actor = sessionStore.findSession(login.accessToken()).orElseThrow();
        String endpoint = "/api/v1/checkins/dashboard";
        assertEquals(403, mvc.perform(MockMvcRequestBuilders.get(endpoint).param("tenantId", DEFAULT_TENANT_ID.toString())
                .header("Authorization", "Bearer " + login.accessToken())).andReturn().getResponse().getStatus());

        var staff = new com.yieldengine.record.security.SessionPrincipal(player.id(), "venue-dashboard-staff",
                List.of(new com.yieldengine.record.security.RoleGrant("STAFF", "TENANT", DEFAULT_TENANT_ID)),
                Instant.now(), Instant.now().plusSeconds(120));
        String staffToken = sessionStore.createSession(staff, Duration.ofMinutes(2));
        assertEquals(403, mvc.perform(MockMvcRequestBuilders.get(endpoint).param("tenantId", UUID.randomUUID().toString())
                .header("Authorization", "Bearer " + staffToken)).andReturn().getResponse().getStatus());
        var beforeResponse = mvc.perform(MockMvcRequestBuilders.get(endpoint)
                        .header("Authorization", "Bearer " + staffToken))
                .andReturn().getResponse();
        assertEquals(200, beforeResponse.getStatus(), beforeResponse.getContentAsString());
        assertEquals("no-store", beforeResponse.getHeader("Cache-Control"));
        var before = JSON.readTree(beforeResponse.getContentAsString());
        assertEquals(7, before.path("activity").size());
        var monday = java.time.LocalDate.parse(before.path("activity").get(0).path("day").asText());
        assertEquals(java.time.DayOfWeek.MONDAY, monday.getDayOfWeek());
        assertEquals(monday.plusDays(6).toString(), before.path("activity").get(6).path("day").asText());
        String today = before.path("today").asText();
        int dayIndex = (int) java.time.temporal.ChronoUnit.DAYS.between(monday, java.time.LocalDate.parse(today));

        AuthContext.set(actor, login.accessToken());
        var hold = createPaymentTestHold(Instant.now().plusSeconds(52000).truncatedTo(ChronoUnit.MILLIS), player.id());
        jdbcTemplate.update("""
                INSERT INTO payments (id, tenant_id, booking_id, provider, provider_ref, amount, currency,
                                      status, payment_type, gateway_verified_at)
                VALUES (gen_random_uuid(), ?, ?, 'PAYOS', ?, 50000, 'VND', 'SUCCESS', 'DEPOSIT', now()),
                       (gen_random_uuid(), ?, ?, 'PLATFORM_REFUND', ?, 10000, 'VND', 'SUCCESS', 'REFUND', now()),
                       (gen_random_uuid(), ?, ?, 'PAYOS', ?, 70000, 'VND', 'PENDING', 'DEPOSIT', NULL)
                """, DEFAULT_TENANT_ID, hold.getBookingId(), suffix + "-dashboard-sale",
                DEFAULT_TENANT_ID, hold.getBookingId(), suffix + "-dashboard-refund",
                DEFAULT_TENANT_ID, hold.getBookingId(), suffix + "-dashboard-pending");
        jdbcTemplate.update("UPDATE reservations SET checked_in_at = now() WHERE id = ?", hold.getReservationId());

        var response = mvc.perform(MockMvcRequestBuilders.get(endpoint).param("tenantId", DEFAULT_TENANT_ID.toString())
                        .header("Authorization", "Bearer " + staffToken))
                .andReturn().getResponse();
        assertEquals(200, response.getStatus(), response.getContentAsString());
        var after = JSON.readTree(response.getContentAsString());
        for (String period : List.of("today", "week", "month")) {
            assertEquals(before.path("revenue").path(period).asLong() + 40000, after.path("revenue").path(period).asLong());
        }
        assertEquals(before.path("activity").get(dayIndex).path("arrivals").asLong() + 1,
                after.path("activity").get(dayIndex).path("arrivals").asLong());
    }


    @Autowired
    private com.yieldengine.repository.PartnerSettlementRepository settlements;

    @Autowired
    private com.yieldengine.service.CommissionDebtService commissionDebt;

    @Test
    @Order(13)
    void sameRentalFeeForFullDepositSmallDepositAndCash() {
        long price = 300_000L;
        for (long escrow : List.of(price, 90_000L, 15_000L, 0L)) {
            UUID id = UUID.randomUUID();
            var rental = com.yieldengine.entity.Reservation.builder()
                    .id(new com.yieldengine.entity.ReservationId(id, Instant.now())).tenantId(DEFAULT_TENANT_ID)
                    .lockedPrice(price).depositAmount(escrow).policySnapshot(Map.of("rentalCommissionPct", 10)).build();
            financeLedgerService.recordRentalCompleted(rental, null, escrow, escrow);
            financeLedgerService.recordRentalCompleted(rental, null, escrow, escrow);
            assertEquals(30_000L, jdbcTemplate.queryForObject("""
                    SELECT SUM(amount) FROM ledger_entries WHERE reservation_id=?
                    AND account_code='PLATFORM_COMMISSION_REVENUE' AND direction='CREDIT'
                    """, Long.class, id));
            assertEquals(escrow - 30_000L, jdbcTemplate.queryForObject("""
                    SELECT SUM(CASE WHEN direction='CREDIT' THEN amount ELSE -amount END)
                    FROM ledger_entries WHERE reservation_id=? AND account_code='VENUE_PAYABLE'
                    """, Long.class, id));
        }
    }


    @Autowired
    private com.yieldengine.service.RentalDisputeService disputes;

    @Test
    @Order(15)
    void directBookingIsAnOwnerChoiceAndKeepsItsExposureUntilCheckout() {
        var customer = registerVerified(new RegisterRequest("direct_" + UUID.randomUUID().toString().substring(0,8),
                UUID.randomUUID() + "@example.test", "Pass12345!", "Test", "Customer", null));
        var login = authService.login(new LoginRequest(customer.username(), "Pass12345!"));
        AuthContext.set(sessionStore.findSession(login.accessToken()).orElseThrow(), login.accessToken());
        String original = jdbcTemplate.queryForObject("SELECT balance_payment_mode FROM resource_groups WHERE id=?", String.class, DEFAULT_GROUP_ID);
        try {
            jdbcTemplate.update("UPDATE resource_groups SET balance_payment_mode='DIRECT_OPTIONAL' WHERE id=?", DEFAULT_GROUP_ID);
            var start = Instant.now().plus(Duration.ofDays(11)).truncatedTo(ChronoUnit.MILLIS);
            var first = createPaymentTestHold(start, customer.id());
            var second = createPaymentTestHold(start.plusSeconds(7200), customer.id());
            var id = first.getReservationId();
            assertEquals("HELD", first.getStatus());
            bookingOrchestratorService.confirmPayAtVenue(id, customer.id());
            bookingOrchestratorService.confirmPayAtVenue(id, customer.id());
            assertEquals(State.NO_DEPOSIT, checkoutPayment.getStatus(id, customer.id()).paymentStatus());
            assertThrows(BusinessConflictException.class, () -> bookingOrchestratorService.confirmPayAtVenue(second.getReservationId(), customer.id()));
            assertThrows(BusinessConflictException.class, () -> settlements.requireCapacityForDirectBooking(DEFAULT_TENANT_ID, 500_000));
        } finally {
            jdbcTemplate.update("UPDATE resource_groups SET balance_payment_mode=? WHERE id=?", original, DEFAULT_GROUP_ID);
        }
    }

    @Autowired
    private com.yieldengine.service.WeeklyPartnerPayouts weeklyPayouts;

    @Test
    @Order(16)
    void weeklyRunReservesMatureFundsOnceAndKeepsNewRentalCreditsHeld() {
        var before=settlements.balance(DEFAULT_TENANT_ID);
        long fixtureFunds=Math.max(100_000L,100_000L-before.net()+before.reserved());
        financeLedgerService.postBalancedJournal("WEEKLY_FIXTURE:"+UUID.randomUUID(),DEFAULT_TENANT_ID,null,null,"MANUAL_ADJUSTMENT","Isolated mature payout funding",List.of(
                new com.yieldengine.record.finance.JournalLeg("GATEWAY_CLEARING","ADJUSTMENT","DEBIT",fixtureFunds),
                new com.yieldengine.record.finance.JournalLeg("VENUE_PAYABLE","ADJUSTMENT","CREDIT",fixtureFunds)));
        long available = settlements.balance(DEFAULT_TENANT_ID).available();
        assertTrue(available >= 1000);
        weeklyPayouts.queueAvailableFunds();
        weeklyPayouts.queueAvailableFunds();
        var ids = jdbcTemplate.queryForList("""
                SELECT id FROM partner_payout_requests WHERE payout_week IS NOT NULL AND tenant_id=?
                """, UUID.class, DEFAULT_TENANT_ID);
        assertEquals(1, ids.size());
        assertEquals(available, settlements.reservedFor(DEFAULT_TENANT_ID, ids.get(0), available));
        assertThrows(BusinessConflictException.class, () -> settlements.reservedFor(DEFAULT_TENANT_ID, ids.get(0), available + 1));
        assertEquals(0, settlements.balance(DEFAULT_TENANT_ID).available());
        assertTrue(settlements.balance(DEFAULT_TENANT_ID).held() > 0);
        settlements.rejectPending(ids.get(0));
        assertEquals(available, settlements.balance(DEFAULT_TENANT_ID).available());
    }


    private HoldSlotResponse createPaymentTestHold(Instant start, UUID userId) {
        try {
            inventoryService.createTimeSlot(CreateTimeSlotRequest.builder().groupId(DEFAULT_GROUP_ID)
                    .slotStart(start).slotEnd(start.plusSeconds(3600)).totalCapacity(10).contextMultiplier(BigDecimal.ONE).build());
        } catch (BusinessConflictException ignored) {
            jdbcTemplate.update("UPDATE time_slots SET status = 'OPEN', slot_end = ? WHERE group_id = ? AND slot_start = ?",
                    java.sql.Timestamp.from(start.plusSeconds(3600)), DEFAULT_GROUP_ID, java.sql.Timestamp.from(start));
        }
        var quote = pricingEngineService.getPriceQuote(DEFAULT_GROUP_ID, start, userId.toString());
        com.yieldengine.fixtures.VerifiedContactFixtures.profileEmail(jdbcTemplate, userId);
        var hold = bookingOrchestratorService.holdSlot(HoldSlotRequest.builder().groupId(DEFAULT_GROUP_ID)
                .slotStart(start).userId(userId.toString()).priceLockToken(quote.getPriceLockToken()).build());
        com.yieldengine.fixtures.VerifiedContactFixtures.bookingContact(jdbcTemplate, hold.getBookingId());
        return hold;
    }

    private long refundCredits(UUID reservationId, String account) {
        return jdbcTemplate.queryForObject("""
                SELECT COALESCE(SUM(amount), 0) FROM ledger_entries
                WHERE reservation_id = ? AND account_code = ? AND direction = 'CREDIT'
                """, Long.class, reservationId, account);
    }


    /** Pre-verified fixture for marketplace scenarios; signup itself is exercised by the OTP HTTP suite. */
    private com.yieldengine.record.auth.UserSummaryResponse registerVerified(RegisterRequest request) {
        var user = authService.register(request);
        com.yieldengine.fixtures.VerifiedContactFixtures.activateAccount(jdbcTemplate, user.id());
        com.yieldengine.fixtures.VerifiedContactFixtures.profilePhone(jdbcTemplate, user.id());
        return user;
    }

}
