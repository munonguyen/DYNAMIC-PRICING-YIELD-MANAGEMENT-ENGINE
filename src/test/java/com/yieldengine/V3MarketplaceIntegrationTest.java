package com.yieldengine;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.JsonNode;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import java.net.InetSocketAddress;
import java.io.IOException;
import java.util.Base64;
import java.nio.charset.StandardCharsets;
import com.yieldengine.config.PricingProperties;
import com.yieldengine.record.auth.*;
import com.yieldengine.record.finance.CreateCommissionRuleRequest;
import com.yieldengine.record.finance.ReconciliationReportResponse;
import com.yieldengine.record.ops.CancelBookingResponse;
import com.yieldengine.record.ops.CheckInResponse;
import com.yieldengine.record.ops.CreateQrPaymentRequest;
import com.yieldengine.record.ops.MoMoIpnCallbackRequest;
import com.yieldengine.utils.CryptoHashUtils;
import com.yieldengine.record.ops.OpenConversationRequest;
import com.yieldengine.record.ops.BookingPaymentStatus.State;
import com.yieldengine.record.vnpay.CreateVnPayPaymentRequest;
import com.yieldengine.record.vnpay.VnPayRefundRequest;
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
import com.yieldengine.service.vnpay.VnPayCryptoCodec;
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
        "vnpay.tmn-code=ARENA_TEST", "vnpay.hash-secret=arena-test-vnpay-fixture-key",
        "momo.gateway.partner-code=ARENA_MOMO_TEST", "momo.gateway.access-key=arena-momo-fixture-access",
        "momo.gateway.secret-key=arena-momo-fixture-secret",
        "momo.gateway.endpoint=https://test-payment.momo.vn/v2/gateway/api/create",
        "momo.gateway.sandbox-host=test-payment.momo.vn",
        "momo.gateway.ipn-url=",
        "vietqr.enabled=true", "vietqr.mode=SANDBOX", "vietqr.bank-code=MB", "vietqr.bank-account=10000001",
        "vietqr.account-name=ARENA TEST", "vietqr.merchant-username=fixture-merchant", "vietqr.merchant-password=fixture-secret",
        "vietqr.callback-username=fixture-vietqr-callback", "vietqr.callback-password=fixture-vietqr-callback-secret",
        "vietqr.callback-secret=fixture-vietqr-callback-signing-secret"
})
@AutoConfigureMockMvc
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
@DisplayName("V3 Marketplace End-to-End & Domain Invariant Suite (PostgreSQL 16 + Redis 7)")
class V3MarketplaceIntegrationTest {

    private static final UUID DEFAULT_TENANT_ID = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final UUID DEFAULT_GROUP_ID = UUID.fromString("a0000000-0000-0000-0000-000000000001");

    private static final String VIETQR = "/api/v1/payments/vietqr";
    private static final ObjectMapper JSON = new ObjectMapper();
    private static HttpServer vietQrStub;

    @DynamicPropertySource
    static void useLocalVietQr(DynamicPropertyRegistry properties) throws IOException {
        vietQrStub = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        vietQrStub.createContext("/vqr/api/token_generate", request -> {
            boolean allowed = basicHeader("fixture-merchant:fixture-secret")
                    .equals(request.getRequestHeaders().getFirst("Authorization"));
            respond(request, allowed ? 200 : 401, Map.of("access_token", "sandbox-fixture-bearer"));
        });
        vietQrStub.createContext("/vqr/api/qr/generate-customer", request -> {
            var posted = JSON.readTree(request.getRequestBody());
            boolean allowed = "Bearer sandbox-fixture-bearer".equals(request.getRequestHeaders().getFirst("Authorization"))
                    && posted.path("qrType").asInt(-1) == 0 && "C".equals(posted.path("transType").asText())
                    && posted.path("content").asText().equals(posted.path("orderId").asText());
            respond(request, allowed ? 200 : 400, Map.of(
                    "orderId", posted.path("orderId").asText(), "bankCode", "MB", "bankAccount", "10000001",
                    "bankName", "Fixture Bank", "content", "VQR" + posted.path("orderId").asText(),
                    "qrCode", "000201010212" + posted.path("orderId").asText(), "amount", posted.path("amount").asText()));
        });
        vietQrStub.start();
        properties.add("vietqr.sandbox-base-url", () -> "http://127.0.0.1:" + vietQrStub.getAddress().getPort());
    }

    @AfterAll
    static void stopLocalVietQr() {
        if (vietQrStub != null) vietQrStub.stop(0);
    }

    private static void respond(HttpExchange exchange, int status, Map<String, ?> body) throws IOException {
        byte[] bytes = JSON.writeValueAsBytes(body);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        try (var output = exchange.getResponseBody()) {
            output.write(bytes);
        }
    }

    private static String basicHeader(String credentials) {
        return "Basic " + Base64.getEncoder().encodeToString(credentials.getBytes(StandardCharsets.UTF_8));
    }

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
    private VnPayPaymentService vnPay;

    @Autowired
    private CustomerTicketReadService customerTickets;

    @Autowired
    private VnPayRefundSettlement vnPayRefundSettlement;

    @Autowired
    private VnPayCryptoCodec vnPayCodec;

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

    @AfterEach
    void clearSecurityContext() {
        AuthContext.clear();
    }

    @Test
    @Order(13)
    void customerScheduleReadsOnlyOwnReservationsInsideTheVietnameseWeek() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var customer = authService.register(new RegisterRequest("schedule_" + suffix, suffix + "@example.test",
                "Pass12345!", "Test", "Schedule", null));
        var stranger = authService.register(new RegisterRequest("other_" + suffix, "other-" + suffix + "@example.test",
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
        var adminReg = authService.register(new RegisterRequest(
                "admin_" + suffix, "admin_" + suffix + "@test.vn", "StrongPass123!", "System", "Admin", null));
        var admin2Reg = authService.register(new RegisterRequest(
                "admin2_" + suffix, "admin2_" + suffix + "@test.vn", "StrongPass123!", "Backup", "Admin", null));
        var playerReg = authService.register(new RegisterRequest(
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
        var bruteTarget = authService.register(new RegisterRequest(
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
        var acctUser = authService.register(new RegisterRequest(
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
        var setupAdmin = authService.register(new RegisterRequest(
                "sys_" + suffix, "sys_" + suffix + "@test.vn", "AdminPass123!", "Sys", "Admin", null));
        var dummyPrincipal = new com.yieldengine.record.security.SessionPrincipal(
                setupAdmin.id(), setupAdmin.username(),
                List.of(new com.yieldengine.record.security.RoleGrant("ADMIN", "PLATFORM", null)),
                Instant.now(), Instant.now().plusSeconds(3600)
        );

        var player = authService.register(new RegisterRequest(
                "p_" + suffix, "p_" + suffix + "@test.vn", "Pass12345!", "Player", "One", null));
        var manager = authService.register(new RegisterRequest(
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
        int depositPercent = jdbcTemplate.queryForObject(
                "SELECT deposit_percent FROM resource_groups WHERE id=?", Integer.class, DEFAULT_GROUP_ID);
        assertEquals(quote.getCurrentPrice() * depositPercent / 100L, held.getDepositAmount());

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

        assertTrue(checkoutPayment.configuredProviders().contains("VNPAY_ESCROW"));

        var unavailableMoMo = mvc.perform(MockMvcRequestBuilders.post("/api/v1/payments/momo/create")
                .header("Authorization", "Bearer " + playerAuth.accessToken())
                .contentType(org.springframework.http.MediaType.APPLICATION_JSON)
                .content(JSON.writeValueAsString(Map.of("reservationId", held.getReservationId(), "amount", held.getDepositAmount(), "customerName", "Test Customer", "customerPhone", "0912345678", "customerEmail", player.email()))))
                .andReturn().getResponse();
        assertEquals(503, unavailableMoMo.getStatus());
        AuthContext.set(playerPrincipal, playerAuth.accessToken());

        // A provider session and browser return leave the booking on hold.
        var paymentRequest = new CreateVnPayPaymentRequest(held.getReservationId(), held.getDepositAmount(),
                null, "vn", null, null, "Test Customer", "0912345678", player.email(), false, null, null, null);
        assertEquals(State.NOT_STARTED, checkoutPayment.getStatus(held.getReservationId(), player.id()).paymentStatus());
        assertThrows(ForbiddenAccessException.class, () -> checkoutPayment.getStatus(held.getReservationId(), manager.id()));
        assertThrows(ForbiddenAccessException.class, () -> vnPay.createPaymentUrl(paymentRequest, "127.0.0.1", manager.id()));
        var attempt = vnPay.createPaymentUrl(paymentRequest, "127.0.0.1", player.id());
        assertEquals(State.PENDING, checkoutPayment.getStatus(held.getReservationId(), player.id()).paymentStatus());
        assertThrows(BusinessConflictException.class, () -> vnPay.createPaymentUrl(paymentRequest, "127.0.0.1", player.id()));

        assertTrue(customerTickets.listPaymentHistory(player.id(), 0, 25).stream()
                .noneMatch(ticket -> held.getReservationId().equals(ticket.reservationId())));
        assertTrue(customerTickets.listTickets(manager.id(), held.getReservationId(), 0, 1).isEmpty());

        var rejected = signedVnPayFixture(attempt.txnRef(), attempt.vnpAmount(), "24", "02");
        assertFalse(vnPay.handleReturnCallback(rejected).paymentSucceeded());
        assertEquals(State.PENDING, checkoutPayment.getStatus(held.getReservationId(), player.id()).paymentStatus());
        assertEquals("00", vnPay.handleIpnCallback(rejected).rspCode());
        assertEquals(State.FAILED, checkoutPayment.getStatus(held.getReservationId(), player.id()).paymentStatus());
        assertThrows(BusinessConflictException.class, () -> checkInService.issueOrGetQrCode(held.getReservationId()));

        var retry = vnPay.createPaymentUrl(paymentRequest, "127.0.0.1", player.id());
        var reportedPaid = signedVnPayFixture(retry.txnRef(), retry.vnpAmount(), "00", "00");
        assertFalse(vnPay.handleReturnCallback(reportedPaid).paymentSucceeded());
        var pending = checkoutPayment.getStatus(held.getReservationId(), player.id());
        assertEquals(State.PENDING, pending.paymentStatus());
        assertEquals(retry.amountVnd(), pending.requestedAmount());
        assertEquals(0, pending.paidAmount());
        assertThrows(BusinessConflictException.class, () -> checkInService.issueOrGetQrCode(held.getReservationId()));

        assertEquals("00", vnPay.handleIpnCallback(reportedPaid).rspCode());
        assertEquals("02", vnPay.handleIpnCallback(reportedPaid).rspCode());
        var verified = checkoutPayment.getStatus(held.getReservationId(), player.id());
        assertEquals(State.VERIFIED, verified.paymentStatus());
        assertEquals(held.getDepositAmount(), verified.paidAmount());
        assertEquals(retry.txnRef(), verified.providerReference());

        var ticket = customerTickets.listTickets(player.id(), held.getReservationId(), 0, 1).get(0);
        assertEquals(retry.txnRef(), ticket.providerReference());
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
    @Order(7)
    void momoQrIsPendingUntilTheRegisteredPaymentAttemptReceivesAnIpn() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var player = authService.register(new RegisterRequest(
                "momo_" + suffix, "momo_" + suffix + "@example.test", "Pass12345!", "Test", "Player", null));
        var login = authService.login(new LoginRequest(player.username(), "Pass12345!"));
        AuthContext.set(sessionStore.findSession(login.accessToken()).orElseThrow(), login.accessToken());
        Instant start = Instant.now().plusSeconds(21600).truncatedTo(ChronoUnit.MILLIS);
        inventoryService.createTimeSlot(CreateTimeSlotRequest.builder().groupId(DEFAULT_GROUP_ID)
                .slotStart(start).slotEnd(start.plusSeconds(3600)).totalCapacity(10).contextMultiplier(BigDecimal.ONE).build());
        var quote = pricingEngineService.getPriceQuote(DEFAULT_GROUP_ID, start, player.id().toString());
        com.yieldengine.fixtures.VerifiedContactFixtures.profileEmail(jdbcTemplate, player.id());
        var hold = bookingOrchestratorService.holdSlot(HoldSlotRequest.builder().groupId(DEFAULT_GROUP_ID)
                .slotStart(start).userId(player.id().toString()).priceLockToken(quote.getPriceLockToken()).build());
        var create = new CreateQrPaymentRequest(hold.getReservationId(), hold.getDepositAmount(),
                "Test Customer", "0912345678", player.email(), false, null, null, null);
        String orderId = "TEST_" + suffix;
        bookingOrchestratorService.beginQrPayment(create, player.id(), "MOMO_WALLET", orderId);
        assertNull(checkoutPayment.getStatus(hold.getReservationId(), player.id()).paymentQr());
        String qrPayload = "000201-MOMO-TEST-QR-" + suffix;
        bookingOrchestratorService.savePaymentQr(hold.getReservationId(), "MOMO_WALLET", orderId, qrPayload, true, null);
        var pending = checkoutPayment.getStatus(hold.getReservationId(), player.id());
        assertEquals(State.PENDING, pending.paymentStatus());
        assertEquals(0, pending.paidAmount());
        assertEquals(hold.getDepositAmount(), pending.requestedAmount());
        assertEquals(qrPayload, pending.paymentQr().payload());
        assertTrue(pending.paymentQr().sandbox());
        assertTrue(pending.paymentQr().holdUntil().isAfter(Instant.now()));
        assertThrows(ForbiddenAccessException.class, () -> checkoutPayment.getStatus(hold.getReservationId(), UUID.randomUUID()));
        assertThrows(BusinessConflictException.class, () -> checkInService.issueOrGetQrCode(hold.getReservationId()));
        var restored = mvc.perform(MockMvcRequestBuilders.get("/api/v1/bookings/" + hold.getReservationId() + "/payment-status")
                .header("Authorization", "Bearer " + login.accessToken())).andReturn().getResponse();
        assertEquals(200, restored.getStatus());
        assertEquals("no-store", restored.getHeader("Cache-Control"));
        assertEquals(qrPayload, new ObjectMapper().readTree(restored.getContentAsString()).at("/paymentQr/payload").asText());

        assertEquals(204, sendMoMoFixture(hold, orderId, 7000, 0));
        assertEquals(qrPayload, checkoutPayment.getStatus(hold.getReservationId(), player.id()).paymentQr().payload());
        assertEquals(204, sendMoMoFixture(hold, orderId, 0, 123456789));
        assertEquals(204, sendMoMoFixture(hold, orderId, 0, 123456789));
        var status = checkoutPayment.getStatus(hold.getReservationId(), player.id());
        assertEquals(State.VERIFIED, status.paymentStatus());
        assertEquals(hold.getDepositAmount(), status.paidAmount());
        assertEquals(orderId, status.providerReference());
        assertNull(status.paymentQr());
    }

    private int sendMoMoFixture(HoldSlotResponse hold, String order, int resultCode, long transactionId) throws Exception {
        String extraData = java.util.Base64.getEncoder().encodeToString(
                hold.getReservationId().toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
        long time = Instant.now().toEpochMilli();
        long amount = hold.getDepositAmount();
        String input = "accessKey=arena-momo-fixture-access&amount=" + amount + "&extraData=" + extraData
                + "&message=Fixture&orderId=" + order + "&orderInfo=Dat san&orderType=momo_wallet"
                + "&partnerCode=ARENA_MOMO_TEST&payType=qr&requestId=" + order + "&responseTime=" + time
                + "&resultCode=" + resultCode + "&transId=" + transactionId;
        String signature = CryptoHashUtils.hmacSha256Hex(input, "arena-momo-fixture-secret");
        var notice = new MoMoIpnCallbackRequest("ARENA_MOMO_TEST", order, order, amount, "Dat san", "momo_wallet",
                transactionId, resultCode, "Fixture", "qr", time, extraData, signature, null);
        return mvc.perform(MockMvcRequestBuilders.post("/api/v1/payments/momo/ipn")
                .contentType("application/json").content(new ObjectMapper().writeValueAsString(notice)))
                .andReturn().getResponse().getStatus();
    }

    @Test
    @Order(8)
    void fullCardPaymentRefundStaysPayableUntilTheGatewaySettlement() throws Exception {
        var player = authService.register(new RegisterRequest("refund_" + UUID.randomUUID().toString().substring(0, 8),
                UUID.randomUUID() + "@example.test", "Pass12345!", "Test", "Player", null));
        var login = authService.login(new LoginRequest(player.username(), "Pass12345!"));
        var owner = sessionStore.findSession(login.accessToken()).orElseThrow();
        AuthContext.set(owner, login.accessToken());
        Instant start = Instant.now().plus(Duration.ofDays(7)).truncatedTo(ChronoUnit.MILLIS);
        var hold = createPaymentTestHold(start, player.id());
        var create = new CreateVnPayPaymentRequest(hold.getReservationId(), hold.getLockedPrice(),
                "INTCARD", "vn", null, null, "Test Customer", "0912345678", player.email(), false, null, null, null);
        var attempt = vnPay.createPaymentUrl(create, "127.0.0.1", player.id());
        var foreigner = new com.yieldengine.record.security.SessionPrincipal(UUID.randomUUID(), "other-player",
                List.of(), Instant.now(), Instant.now().plusSeconds(60));
        assertEquals(attempt.txnRef(), vnPay.getTransactionByTxnRef(attempt.txnRef(), owner).txnRef());
        assertThrows(ForbiddenAccessException.class, () -> vnPay.getTransactionByTxnRef(attempt.txnRef(), foreigner));
        assertThrows(ForbiddenAccessException.class, () -> vnPay.listTransactionsByReservation(hold.getReservationId(), foreigner));
        var notice = signedVnPayFixture(attempt.txnRef(), attempt.vnpAmount(), "00", "00");
        assertEquals("00", vnPay.handleIpnCallback(notice).rspCode());
        assertEquals(0, checkoutPayment.getStatus(hold.getReservationId(), player.id()).remainingAtVenue());
        var cancel = bookingOrchestratorService.cancelReservationWithPolicy(hold.getReservationId(), start, "USER_CANCELLED");
        assertEquals(hold.getLockedPrice(), cancel.refundAmount());
        assertEquals(State.REFUND_PENDING, checkoutPayment.getStatus(hold.getReservationId(), player.id()).paymentStatus());
        assertEquals(hold.getLockedPrice(), refundCredits(hold.getReservationId(), "CUSTOMER_REFUND_PAYABLE"));
        assertEquals(0, refundCredits(hold.getReservationId(), "GATEWAY_CLEARING"));

        var request = new VnPayRefundRequest(attempt.txnRef(), cancel.refundAmount(), "02", "test-accountant", null);
        vnPayRefundSettlement.begin(request, "request-fixture");
        assertEquals("02", vnPay.handleIpnCallback(notice).rspCode());
        assertThrows(BusinessConflictException.class, () -> vnPayRefundSettlement.begin(request, "duplicate-fixture"));
        vnPayRefundSettlement.complete(attempt.txnRef(), "10000001", Instant.now());
        vnPayRefundSettlement.complete(attempt.txnRef(), "10000001", Instant.now());
        assertEquals(State.REFUNDED, checkoutPayment.getStatus(hold.getReservationId(), player.id()).paymentStatus());
        assertEquals(hold.getLockedPrice(), refundCredits(hold.getReservationId(), "GATEWAY_CLEARING"));
        assertTrue(financeLedgerService.reconcile(DEFAULT_TENANT_ID, Instant.now().minusSeconds(60), Instant.now().plusSeconds(60))
                .doubleEntryBalanced());
        assertThrows(BusinessConflictException.class, () -> checkInService.issueOrGetQrCode(hold.getReservationId()));
    }

    @Test
    @Order(9)
    void noDepositBookingLeavesTheFullPricePayableAtTheVenue() {
        var player = authService.register(new RegisterRequest("onsite_" + UUID.randomUUID().toString().substring(0, 8),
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
    @Order(10)
    void vietQrReconcilesOnlyAuthenticatedMatchingDepositsAndRemembersBankReferences() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var player = authService.register(new RegisterRequest("vietqr_" + suffix, suffix + "@example.test",
                "Pass12345!", "Test", "Player", null));
        var login = authService.login(new LoginRequest(player.username(), "Pass12345!"));
        AuthContext.set(sessionStore.findSession(login.accessToken()).orElseThrow(), login.accessToken());
        var hold = createPaymentTestHold(Instant.now().plusSeconds(42000).truncatedTo(ChronoUnit.MILLIS), player.id());
        var request = new CreateQrPaymentRequest(hold.getReservationId(), hold.getDepositAmount(),
                "Test Customer", "0912345678", player.email(), false, null, null, null);
        var newPayment = mvc.perform(MockMvcRequestBuilders.post(VIETQR + "/create")
                        .header("Authorization", "Bearer " + login.accessToken())
                        .contentType("application/json").content(JSON.writeValueAsString(request)))
                .andReturn().getResponse();
        assertEquals(201, newPayment.getStatus(), newPayment.getContentAsString());
        var pending = checkoutPayment.getStatus(hold.getReservationId(), player.id());
        assertEquals(State.PENDING, pending.paymentStatus());
        assertEquals("VIETQR_NAPAS", pending.provider());
        assertTrue(pending.paymentQr().sandbox());
        assertTrue(pending.paymentQr().payload().startsWith("000201"));
        String ref = pending.providerReference();
        String content = pending.paymentQr().transfer().content();
        assertEquals("VQR" + ref, content);
        assertThrows(BusinessConflictException.class, () -> bookingOrchestratorService.beginQrPayment(
                request, player.id(), "MOMO_WALLET", "parallel-" + suffix));

        var bankToken = mvc.perform(MockMvcRequestBuilders.post(VIETQR + "/api/token_generate")
                        .header("Authorization", basicHeader("fixture-vietqr-callback:fixture-vietqr-callback-secret")))
                .andReturn().getResponse();
        assertEquals(200, bankToken.getStatus(), bankToken.getContentAsString());
        String token = JSON.readTree(bankToken.getContentAsString()).path("access_token").asText();
        sendBankNotice("Bearer " + login.accessToken(), suffix + "-fake", hold.getDepositAmount(), content, ref, "C", 401);
        sendBankNotice("Bearer " + token + ".changed", suffix + "-fake", hold.getDepositAmount(), content, ref, "C", 401);
        assertEquals(State.PENDING, checkoutPayment.getStatus(hold.getReservationId(), player.id()).paymentStatus());
        sendBankNotice("Bearer " + token, suffix + "-out", hold.getDepositAmount(), content, ref, "D", 200);
        assertEquals(State.PENDING, checkoutPayment.getStatus(hold.getReservationId(), player.id()).paymentStatus());

        JsonNode mismatch = sendBankNotice("Bearer " + token, suffix + "-short", hold.getDepositAmount() - 1000, content, ref, "C", 200);
        assertEquals(State.REVIEW_REQUIRED, checkoutPayment.getStatus(hold.getReservationId(), player.id()).paymentStatus());
        assertEquals(0, checkoutPayment.getStatus(hold.getReservationId(), player.id()).paidAmount());
        var unauthorizedReview = mvc.perform(MockMvcRequestBuilders.get(VIETQR + "/review")
                        .header("Authorization", "Bearer " + login.accessToken())).andReturn().getResponse();
        assertEquals(403, unauthorizedReview.getStatus());
        String reviewId = mismatch.at("/object/reftransactionid").asText();
        var staff = new com.yieldengine.record.security.SessionPrincipal(player.id(), player.username(),
                List.of(new com.yieldengine.record.security.RoleGrant("ACCOUNTANT", "PLATFORM", null)),
                Instant.now(), Instant.now().plusSeconds(120));
        String staffToken = sessionStore.createSession(staff, Duration.ofMinutes(2));
        var list = mvc.perform(MockMvcRequestBuilders.get(VIETQR + "/review")
                .header("Authorization", "Bearer " + staffToken)).andReturn().getResponse();
        assertEquals(200, list.getStatus());
        assertTrue(list.getContentAsString().contains(reviewId));
        var closed = mvc.perform(MockMvcRequestBuilders.patch(VIETQR + "/review/" + reviewId)
                .header("Authorization", "Bearer " + staffToken).contentType("application/json")
                .content("{\"note\":\"Reconciled on bank statement\"}")).andReturn().getResponse();
        assertEquals(204, closed.getStatus(), closed.getContentAsString());
        assertEquals(State.PENDING, checkoutPayment.getStatus(hold.getReservationId(), player.id()).paymentStatus());

        JsonNode accepted = sendBankNotice("Bearer " + token, suffix + "-paid", hold.getDepositAmount(), content, null, "C", 200);
        assertEquals(accepted, sendBankNotice("Bearer " + token, suffix + "-paid", hold.getDepositAmount(), content, null, "C", 200));
        sendBankNotice("Bearer " + token, suffix + "-extra", hold.getDepositAmount(), content, ref, "C", 200);
        var verified = checkoutPayment.getStatus(hold.getReservationId(), player.id());
        assertEquals(State.VERIFIED, verified.paymentStatus());
        assertEquals(hold.getDepositAmount(), verified.paidAmount());
        assertNull(verified.paymentQr());
        var applied = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM vietqr_bank_transfers WHERE reservation_id = ? AND status = 'APPLIED'",
                Long.class, hold.getReservationId());
        assertEquals(1L, applied);
        var journals = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM ledger_journals WHERE reservation_id = ? AND event_type = 'DEPOSIT_COLLECTED'",
                Long.class, hold.getReservationId());
        assertEquals(1L, journals);
        AuthContext.set(sessionStore.findSession(login.accessToken()).orElseThrow(), login.accessToken());
        assertNotNull(checkInService.issueOrGetQrCode(hold.getReservationId()).qrToken());

        var cancelledHold = createPaymentTestHold(Instant.now().plusSeconds(48000).truncatedTo(ChronoUnit.MILLIS), player.id());
        var fullPayment = new CreateQrPaymentRequest(cancelledHold.getReservationId(), cancelledHold.getLockedPrice(),
                "Test Customer", "0912345678", player.email(), false, null, null, null);
        var created = mvc.perform(MockMvcRequestBuilders.post(VIETQR + "/create")
                        .header("Authorization", "Bearer " + login.accessToken())
                        .contentType("application/json").content(JSON.writeValueAsString(fullPayment)))
                .andReturn().getResponse();
        assertEquals(201, created.getStatus(), created.getContentAsString());
        var late = checkoutPayment.getStatus(cancelledHold.getReservationId(), player.id());
        AuthContext.set(sessionStore.findSession(login.accessToken()).orElseThrow(), login.accessToken());
        bookingOrchestratorService.cancelReservationWithPolicy(cancelledHold.getReservationId(), null, "USER_CANCELLED");
        sendBankNotice("Bearer " + token, suffix + "-cancelled", cancelledHold.getLockedPrice(),
                late.paymentQr().transfer().content(), late.providerReference(), "C", 200);
        assertEquals(State.REVIEW_REQUIRED, checkoutPayment.getStatus(cancelledHold.getReservationId(), player.id()).paymentStatus());
        AuthContext.set(sessionStore.findSession(login.accessToken()).orElseThrow(), login.accessToken());
        assertThrows(BusinessConflictException.class, () -> checkInService.issueOrGetQrCode(cancelledHold.getReservationId()));
    }

    @Test
    @Order(11)
    void venueDashboardReadsVerifiedMoneyAndWeeklyActivityWithinStaffScope() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var player = authService.register(new RegisterRequest("dashboard_" + suffix, suffix + "@example.test",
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
                VALUES (gen_random_uuid(), ?, ?, 'VIETQR_NAPAS', ?, 50000, 'VND', 'SUCCESS', 'DEPOSIT', now()),
                       (gen_random_uuid(), ?, ?, 'PLATFORM_REFUND', ?, 10000, 'VND', 'SUCCESS', 'REFUND', now()),
                       (gen_random_uuid(), ?, ?, 'MOMO_WALLET', ?, 70000, 'VND', 'PENDING', 'DEPOSIT', NULL)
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

    @Test
    @Order(12)
    void vietQrBalanceOnlySettlesTheOwnersOutstandingAmountAfterBankConfirmation() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var player = authService.register(new RegisterRequest("balance_" + suffix, suffix + "@example.test",
                "Pass12345!", "Test", "Player", null));
        var login = authService.login(new LoginRequest(player.username(), "Pass12345!"));
        var customer = sessionStore.findSession(login.accessToken()).orElseThrow();
        AuthContext.set(customer, login.accessToken());
        var hold = createPaymentTestHold(Instant.now().plusSeconds(54000).truncatedTo(ChronoUnit.MILLIS), player.id());
        UUID reservationId = hold.getReservationId();
        String url = VIETQR + "/balance/" + reservationId;
        String customerBearer = "Bearer " + login.accessToken();
        java.util.concurrent.Callable<org.springframework.mock.web.MockHttpServletResponse> start = () -> mvc.perform(MockMvcRequestBuilders.post(url).header("Authorization", customerBearer))
                .andReturn().getResponse();
        assertEquals(409, start.call().getStatus());

        var request = new CreateQrPaymentRequest(reservationId, hold.getDepositAmount(),
                "Test Customer", "0912345678", player.email(), false, null, null, null);
        var deposit = mvc.perform(MockMvcRequestBuilders.post(VIETQR + "/create").header("Authorization", customerBearer)
                        .contentType("application/json").content(JSON.writeValueAsBytes(request)))
                .andReturn().getResponse();
        assertEquals(201, deposit.getStatus(), deposit.getContentAsString());
        var createdDeposit = JSON.readTree(deposit.getContentAsString());
        var bankToken = mvc.perform(MockMvcRequestBuilders.post(VIETQR + "/api/token_generate")
                        .header("Authorization", basicHeader("fixture-vietqr-callback:fixture-vietqr-callback-secret")))
                .andReturn().getResponse();
        String bank = "Bearer " + JSON.readTree(bankToken.getContentAsString()).path("access_token").asText();
        sendBankNotice(bank, suffix + "-deposit", hold.getDepositAmount(),
                createdDeposit.at("/paymentQr/transfer/content").asText(), createdDeposit.path("providerReference").asText(), "C", 200);

        var outsider = new com.yieldengine.record.security.SessionPrincipal(UUID.randomUUID(), "other-customer", List.of(),
                Instant.now(), Instant.now().plusSeconds(120));
        String other = sessionStore.createSession(outsider, Duration.ofMinutes(2));
        assertEquals(403, mvc.perform(MockMvcRequestBuilders.post(url).header("Authorization", "Bearer " + other))
                .andReturn().getResponse().getStatus());

        long amount = hold.getLockedPrice() - hold.getDepositAmount();
        var response = start.call();
        assertEquals(200, response.getStatus(), response.getContentAsString());
        var started = JSON.readTree(response.getContentAsString());
        var balance = started.path("balancePayment");
        String reference = balance.path("reference").asText();
        String content = balance.at("/qr/transfer/content").asText();
        assertEquals(amount, balance.path("amount").asLong());
        assertEquals("10000001", balance.at("/qr/transfer/bankAccount").asText());
        assertTrue(balance.at("/qr/sandbox").asBoolean());
        assertEquals("PENDING", balance.path("state").asText());
        assertEquals(hold.getDepositAmount(), started.path("paidAmount").asLong());
        assertEquals(reference, JSON.readTree(start.call().getContentAsString()).at("/balancePayment/reference").asText());

        var manager = new com.yieldengine.record.security.SessionPrincipal(player.id(), "balance-venue-manager",
                List.of(new com.yieldengine.record.security.RoleGrant("MANAGER", "TENANT", DEFAULT_TENANT_ID)),
                Instant.now(), Instant.now().plusSeconds(120));
        AuthContext.set(manager, "balance-venue-manager");
        assertThrows(BusinessConflictException.class, () -> checkInService.manualCheckIn(reservationId));

        sendBankNotice(customerBearer, suffix + "-forged", amount, content, reference, "C", 401);
        sendBankNotice(bank, suffix + "-short", amount - 1, content, reference, "C", 200);
        var review = checkoutPayment.getStatus(reservationId, player.id());
        assertEquals(hold.getDepositAmount(), review.paidAmount());
        assertEquals("REVIEW_REQUIRED", review.balancePayment().state().name());
        JsonNode applied = sendBankNotice(bank, suffix + "-balance", amount, content, null, "C", 200);
        assertEquals(applied, sendBankNotice(bank, suffix + "-balance", amount, content, null, "C", 200));
        sendBankNotice(bank, suffix + "-extra", amount, content, reference, "C", 200);

        var paid = checkoutPayment.getStatus(reservationId, player.id());
        assertEquals(State.VERIFIED, paid.paymentStatus());
        assertEquals("CONFIRMED", paid.reservationStatus());
        assertEquals(hold.getLockedPrice(), paid.paidAmount());
        assertEquals(0, paid.remainingAtVenue());
        assertNull(paid.balancePayment());
        assertEquals(409, start.call().getStatus());
        assertEquals(1L, jdbcTemplate.queryForObject("""
                SELECT COUNT(*) FROM ledger_journals WHERE reservation_id = ? AND event_type = 'BALANCE_COLLECTED'
                """, Long.class, reservationId));
        var row = customerTickets.listTickets(player.id(), reservationId, 0, 1).get(0);
        assertEquals(hold.getLockedPrice(), row.paidOnlineAmount());
        assertEquals(0, row.remainingAtVenue());

        String managerToken = sessionStore.createSession(manager, Duration.ofMinutes(2));
        var orders = mvc.perform(MockMvcRequestBuilders.get("/api/v1/checkins/orders").param("size", "100")
                        .header("Authorization", "Bearer " + managerToken))
                .andReturn().getResponse();
        assertEquals(200, orders.getStatus(), orders.getContentAsString());
        var confirmedOrder = java.util.stream.StreamSupport.stream(
                        JSON.readTree(orders.getContentAsString()).spliterator(), false)
                .filter(order -> reservationId.toString().equals(order.path("reservationId").asText()))
                .findFirst().orElseThrow();
        assertEquals(hold.getLockedPrice(), confirmedOrder.path("paidEscrow").asLong());
        assertEquals(0, confirmedOrder.path("remainingAtVenue").asLong());

        AuthContext.set(manager, "balance-venue-manager");
        assertEquals("COMPLETED", checkInService.manualCheckIn(reservationId).reservationStatus());
        assertEquals(hold.getLockedPrice(), jdbcTemplate.queryForObject("""
                SELECT total_amount FROM ledger_journals WHERE reservation_id = ? AND event_type = 'RENTAL_COMPLETED'
                """, Long.class, reservationId));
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

    @Test
    @Order(14)
    void commissionDebtOnlyClearsOnceAfterMatchingBankCredit() throws Exception {
        String suffix = UUID.randomUUID().toString().substring(0, 8);
        var venue = tenantRepository.save(com.yieldengine.entity.Tenant.builder().code("FEE_" + suffix)
                .name("Đối soát phí").status("ACTIVE").bankCode("MB").bankAccountHolder("QA")
                .bankAccountNumber("10000001").bankVerified(true).build());
        var rental = com.yieldengine.entity.Reservation.builder().tenantId(venue.getId())
                .id(new com.yieldengine.entity.ReservationId(UUID.randomUUID(), Instant.now()))
                .lockedPrice(300_000L).depositAmount(0L).policySnapshot(Map.of("rentalCommissionPct", 10)).build();
        financeLedgerService.recordRentalCompleted(rental, null, 0);
        var qr = commissionDebt.issue(venue.getId());
        assertEquals(30_000L, qr.amount());
        assertEquals(qr.reference(), commissionDebt.issue(venue.getId()).reference());
        var tokenResponse = mvc.perform(MockMvcRequestBuilders.post(VIETQR + "/api/token_generate")
                .header("Authorization", basicHeader("fixture-vietqr-callback:fixture-vietqr-callback-secret")))
                .andReturn().getResponse();
        String bank = "Bearer " + JSON.readTree(tokenResponse.getContentAsString()).path("access_token").asText();
        String content = "VQR" + qr.reference();
        sendBankNotice(bank, suffix+"-short", 29_000L, content, qr.reference(), "C", 200);
        assertEquals(30_000L, settlements.balance(venue.getId()).debt());
        sendBankNotice(bank, suffix+"-ok", 30_000L, content, qr.reference(), "C", 200);
        sendBankNotice(bank, suffix+"-ok", 30_000L, content, qr.reference(), "C", 200);
        assertEquals(0L, settlements.balance(venue.getId()).net());
        assertThrows(BusinessConflictException.class, () -> commissionDebt.issue(venue.getId()));
    }

    @Autowired
    private com.yieldengine.service.RentalDisputeService disputes;

    @Test
    @Order(15)
    void directBookingIsAnOwnerChoiceAndKeepsItsExposureUntilCheckout() {
        var customer = authService.register(new RegisterRequest("direct_" + UUID.randomUUID().toString().substring(0,8),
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

    private JsonNode sendBankNotice(String auth, String suffix, long amount, String content, String order, String direction, int code)
            throws Exception {
        var body = new java.util.LinkedHashMap<String, Object>(Map.of(
                "bankaccount", "10000001", "amount", amount, "transType", direction, "content", content,
                "transactionid", "fixture-tx-" + suffix, "referencenumber", "fixture-bank-" + suffix,
                "transactiontime", Instant.now().toEpochMilli()));
        if (order != null) body.put("orderId", order);
        var result = mvc.perform(MockMvcRequestBuilders.post(VIETQR + "/bank/api/transaction-sync")
                .header("Authorization", auth).contentType("application/json").content(JSON.writeValueAsBytes(body)))
                .andReturn().getResponse();
        assertEquals(code, result.getStatus(), result.getContentAsString());
        return JSON.readTree(result.getContentAsString());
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

    private Map<String, String> signedVnPayFixture(String ref, long amount, String code, String status) {
        Map<String, String> params = new java.util.LinkedHashMap<>(Map.of(
                "vnp_TmnCode", "ARENA_TEST", "vnp_TxnRef", ref, "vnp_Amount", String.valueOf(amount),
                "vnp_ResponseCode", code, "vnp_TransactionStatus", status, "vnp_TransactionNo", "987654321"));
        String callback = vnPayCodec.buildSignedPaymentUrl("https://example.test", params, "arena-test-vnpay-fixture-key");
        params.put("vnp_SecureHash", callback.substring(callback.lastIndexOf('=') + 1));
        return params;
    }

}
