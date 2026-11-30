package com.yieldengine.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.dto.request.HoldSlotRequest;
import com.yieldengine.dto.response.HoldSlotResponse;
import com.yieldengine.exception.OtpDeliveryException;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.AuthContext;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.BookingOrchestratorService;
import com.yieldengine.service.ContactOtpDeliveryService;
import com.yieldengine.service.PricingEngineService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Uses the existing test datasource; can also run against a dedicated temporary local PostgreSQL. */
@SpringBootTest(properties = {
        "spring.config.import=optional:file:/tmp/arenapulse-contact-no-env.properties",
        "elasticsearch.enabled=false", "app.mongodb.enabled=false",
        "management.health.mail.enabled=false",
        "vnpay.tmn-code=ARENA_CONTACT_TEST", "vnpay.hash-secret=isolated-contact-test-signing-key",
        "vietqr.enabled=true", "vietqr.mode=SANDBOX", "vietqr.bank-code=MB", "vietqr.bank-account=10000001",
        "vietqr.account-name=ARENA TEST", "vietqr.merchant-username=fixture", "vietqr.merchant-password=fixture",
        "vietqr.callback-username=fixture", "vietqr.callback-password=fixture-contact-callback-password",
        "vietqr.callback-secret=fixture-contact-callback-signing-secret-32-characters",
        "momo.gateway.partner-code=CONTACT_FIXTURE", "momo.gateway.access-key=fixture", "momo.gateway.secret-key=fixture",
        "momo.gateway.ipn-url=https://example.test/fixture-ipn"
})
@ActiveProfiles("test")
@AutoConfigureMockMvc
class CheckoutContactVerificationIntegrationTest {
    static final UUID GROUP = UUID.fromString("a0000000-0000-0000-0000-000000000001");
    static final UUID TENANT = UUID.fromString("00000000-0000-0000-0000-000000000001");
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper json;
    @Autowired BookingOrchestratorService bookings;
    @Autowired PricingEngineService pricing;
    @MockBean ContactOtpDeliveryService delivery;
    @MockBean SessionStorePort sessions;
    @MockBean JavaMailSender mail; // No test can send a real email or SMS.
    final Map<String, String> sentCodes = new ConcurrentHashMap<>();
    final Map<String, SessionPrincipal> actors = new ConcurrentHashMap<>();
    UUID owner;
    String email;
    String token;
    HoldSlotResponse hold;
    String originalMode;
    Integer originalDeposit;

    @BeforeEach
    void setup() {
        originalMode = jdbc.queryForObject("SELECT balance_payment_mode FROM resource_groups WHERE id=?", String.class, GROUP);
        originalDeposit = jdbc.queryForObject("SELECT deposit_percent FROM resource_groups WHERE id=?", Integer.class, GROUP);
        owner = UUID.randomUUID();
        email = owner + "@example.test";
        jdbc.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,phone,status) VALUES(?,?,?,'fixture-only','Nguyen','Van An','+84912345678','ACTIVE')",
                owner, "contact_" + owner.toString().substring(0, 8), email);
        token = registerActor(owner);
        when(sessions.findSession(anyString())).thenAnswer(call -> Optional.ofNullable(actors.get(call.getArgument(0))));
        when(delivery.available(anyString())).thenReturn(true);
        doAnswer(call -> { sentCodes.put(call.getArgument(0) + ":" + call.getArgument(1), call.getArgument(2)); return null; })
                .when(delivery).send(anyString(), anyString(), anyString());
        jdbc.update("UPDATE resource_groups SET balance_payment_mode='DIRECT_OPTIONAL',deposit_percent=40 WHERE id=?", GROUP);
        jdbc.update("UPDATE tenants SET bank_verified=true,bank_code='MB',bank_account_number='10000001',bank_account_holder='ARENA QA',accepted_payment_providers='[\"VIETQR_NAPAS\",\"MOMO_WALLET\",\"VNPAY_ESCROW\"]'::jsonb WHERE id=?", TENANT);
        hold = createHold();
    }

    @AfterEach
    void clearContext() {
        AuthContext.clear();
        jdbc.update("UPDATE resource_groups SET balance_payment_mode=?,deposit_percent=? WHERE id=?", originalMode, originalDeposit, GROUP);
    }

    @Test
    void allPaymentAndDirectEndpointsRejectClientSideVerificationFlags() throws Exception {
        Map<String, Object> body = contact(email);
        body.put("emailVerified", true); body.put("phoneVerified", true);
        for (String endpoint : List.of("/api/v1/payments/vietqr/create", "/api/v1/payments/momo/create", "/api/v1/payments/vnpay/create-payment")) {
            mvc.perform(post(endpoint).header("Authorization", "Bearer " + token).contentType("application/json")
                    .content(json.writeValueAsBytes(body))).andExpect(status().isConflict());
        }
        confirm(body, 409);
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM payments WHERE booking_id=?", Integer.class, hold.getBookingId()));
        assertEquals("HELD", jdbc.queryForObject("SELECT status FROM reservations WHERE id=?", String.class, hold.getReservationId()));
    }

    @Test
    void oneCheckoutEmailVerifiesTheOrderWithoutChangingLoginOrVerifyingPhone() throws Exception {
        String recipient = owner + "-receipt@example.test";
        JsonNode challenge = request("EMAIL", recipient);
        verify(challenge, sentCodes.get("EMAIL:" + recipient), 200);
        confirm(contact(recipient), 204);
        assertEquals("CONFIRMED", jdbc.queryForObject("SELECT status FROM reservations WHERE id=?", String.class, hold.getReservationId()));
        assertEquals("EMAIL", jdbc.queryForObject("SELECT policy_snapshot->'contactVerification'->>'channel' FROM reservations WHERE id=?", String.class, hold.getReservationId()));
        assertEquals(email, jdbc.queryForObject("SELECT email FROM users WHERE id=?", String.class, owner));
        assertNull(jdbc.queryForObject("SELECT phone_verified_at FROM users WHERE id=?", Timestamp.class, owner));
        assertEquals("+84912345678", jdbc.queryForObject("SELECT contact_phone FROM bookings WHERE id=?", String.class, hold.getBookingId()));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM payments WHERE booking_id=?", Integer.class, hold.getBookingId()));
        mvc.perform(get("/api/v1/bookings/" + hold.getReservationId() + "/payment-status").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.paymentStatus").value("NO_DEPOSIT")).andExpect(jsonPath("$.paidAmount").value(0));
    }

    @Test
    void wrongAttemptCountersCommitAndLockOutEvenWhenHttpResponsesAreErrors() throws Exception {
        JsonNode challenge = request("EMAIL", email);
        String actual = sentCodes.get("EMAIL:" + email);
        String wrong = "000000".equals(actual) ? "000001" : "000000";
        for (int attempt = 1; attempt <= 5; attempt++) {
            verify(challenge, wrong, 400);
            assertEquals(attempt, jdbc.queryForObject("SELECT attempts FROM account_verification_challenges WHERE id=?", Integer.class,
                    UUID.fromString(challenge.path("challengeId").asText())));
        }
        verify(challenge, actual, 400);
        confirm(contact(email), 409);
    }

    @Test
    void profileOtpCanBeReusedAtCheckoutButCannotBeConsumedAsACheckoutOtp() throws Exception {
        var response = mvc.perform(post("/api/v1/account/verification/request").header("Authorization", "Bearer " + token)
                .contentType("application/json").content(json.writeValueAsBytes(Map.of("channel", "EMAIL", "targetValue", email))))
                .andExpect(status().isOk()).andReturn().getResponse();
        JsonNode challenge = json.readTree(response.getContentAsByteArray());
        String code = sentCodes.get("EMAIL:" + email);
        verify(challenge, code, 403);
        String wrong = "000000".equals(code) ? "000001" : "000000";
        mvc.perform(post("/api/v1/account/verification/verify").header("Authorization", "Bearer " + token).contentType("application/json")
                        .content(json.writeValueAsBytes(Map.of("challengeId", challenge.path("challengeId").asText(), "otpCode", wrong))))
                .andExpect(status().isBadRequest());
        assertEquals(1, jdbc.queryForObject("SELECT attempts FROM account_verification_challenges WHERE id=?", Integer.class,
                UUID.fromString(challenge.path("challengeId").asText())));
        mvc.perform(post("/api/v1/account/verification/verify").header("Authorization", "Bearer " + token).contentType("application/json")
                        .content(json.writeValueAsBytes(Map.of("challengeId", challenge.path("challengeId").asText(), "otpCode", code))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.emailVerified").value(true)).andExpect(jsonPath("$.phoneVerified").value(false));
        mvc.perform(get("/api/v1/account/checkout-contact").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.emailVerified").value(true));
        confirm(contact(email), 204);
        assertEquals("PROFILE", jdbc.queryForObject("SELECT policy_snapshot->'contactVerification'->>'source' FROM reservations WHERE id=?", String.class, hold.getReservationId()));
    }

    @Test
    void editedTargetCannotReuseVerificationAndOnlyOneConcurrentVerificationSucceeds() throws Exception {
        JsonNode challenge = request("EMAIL", email);
        String code = sentCodes.get("EMAIL:" + email);
        var pool = Executors.newFixedThreadPool(2);
        try {
            var one = pool.submit(() -> verifyStatus(challenge, code));
            var two = pool.submit(() -> verifyStatus(challenge, code));
            assertEquals(List.of(200, 409), java.util.stream.Stream.of(one.get(), two.get()).sorted().toList());
        } finally { pool.shutdownNow(); }
        confirm(contact(owner + "-changed@example.test"), 409);
        confirm(contact(email), 204);
    }

    @Test
    void resendInvalidatesTheOldCodeAndForeignUsersCannotReadTheGrant() throws Exception {
        JsonNode old = request("EMAIL", email);
        String oldCode = sentCodes.get("EMAIL:" + email);
        mvc.perform(post(verificationPath() + "/request").header("Authorization", "Bearer " + token).contentType("application/json")
                        .content(json.writeValueAsBytes(Map.of("channel", "EMAIL", "targetValue", email))))
                .andExpect(status().isConflict());
        jdbc.update("UPDATE account_verification_challenges SET created_at=now()-interval '61 seconds' WHERE id=?", UUID.fromString(old.path("challengeId").asText()));
        JsonNode next = request("EMAIL", email);
        verify(old, oldCode, 400);
        verify(next, sentCodes.get("EMAIL:" + email), 200);
        String stranger = registerActor(UUID.randomUUID());
        mvc.perform(get(verificationPath()).header("Authorization", "Bearer " + stranger)).andExpect(status().isForbidden());
        mvc.perform(get(verificationPath()).header("Authorization", "Bearer " + token)).andExpect(status().isOk())
                .andExpect(jsonPath("$.verification.channel").value("EMAIL"));
    }

    @Test
    void phoneCannotReplaceRequiredEmailVerificationForOnlinePayment() throws Exception {
        mvc.perform(post(verificationPath() + "/request").header("Authorization", "Bearer " + token).contentType("application/json")
                        .content(json.writeValueAsBytes(Map.of("channel", "PHONE", "targetValue", "+14155552671", "phoneCountry", "US"))))
                .andExpect(status().isConflict());
        Map<String, Object> body = contact(email);
        body.put("customerPhone", "+14155552671");
        mvc.perform(post("/api/v1/payments/vnpay/create-payment").header("Authorization", "Bearer " + token)
                        .contentType("application/json").content(json.writeValueAsBytes(body)))
                .andExpect(status().isConflict());

        JsonNode emailChallenge = request("EMAIL", email);
        verify(emailChallenge, sentCodes.get("EMAIL:" + email), 200);
        mvc.perform(post("/api/v1/payments/vnpay/create-payment").header("Authorization", "Bearer " + token)
                        .contentType("application/json").content(json.writeValueAsBytes(body)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.paymentUrl").isNotEmpty());
        assertEquals("EMAIL", jdbc.queryForObject("SELECT policy_snapshot->'contactVerification'->>'channel' FROM reservations WHERE id=?", String.class, hold.getReservationId()));
        assertEquals("CHECKOUT", jdbc.queryForObject("SELECT policy_snapshot->'contactVerification'->>'source' FROM reservations WHERE id=?", String.class, hold.getReservationId()));
        assertNull(jdbc.queryForObject("SELECT email_verified_at FROM users WHERE id=?", Timestamp.class, owner));
    }

    @Test
    void zeroDepositHoldDoesNotIssueATicketBeforeVerification() throws Exception {
        jdbc.update("UPDATE resource_groups SET balance_payment_mode='AT_VENUE',deposit_percent=0 WHERE id=?", GROUP);
        hold = createHold();
        assertEquals("HELD", hold.getStatus());
        assertNull(hold.getQrToken());
        confirm(contact(email), 409);
        JsonNode challenge = request("EMAIL", email);
        verify(challenge, sentCodes.get("EMAIL:" + email), 200);
        confirm(contact(email), 204);
    }

    @Test
    void providerFailureIsCountedButCannotProduceVerificationOrExposeOtp() throws Exception {
        doThrow(new OtpDeliveryException()).when(delivery).send(eq("EMAIL"), eq(email), anyString());
        mvc.perform(post(verificationPath() + "/request").header("Authorization", "Bearer " + token).contentType("application/json")
                        .content(json.writeValueAsBytes(Map.of("channel", "EMAIL", "targetValue", email))))
                .andExpect(status().isBadGateway());
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM account_verification_challenges WHERE user_id=? AND NOT externally_delivered AND verified_at IS NULL", Integer.class, owner));
        confirm(contact(email), 409);
    }

    @Test
    void expiredVerifiedGrantCannotAuthorizeCheckout() throws Exception {
        JsonNode challenge = request("EMAIL", email);
        verify(challenge, sentCodes.get("EMAIL:" + email), 200);
        jdbc.update("UPDATE account_verification_challenges SET verified_at=now()-interval '31 minutes' WHERE id=?",
                UUID.fromString(challenge.path("challengeId").asText()));
        confirm(contact(email), 409);
        mvc.perform(get(verificationPath()).header("Authorization", "Bearer " + token)).andExpect(status().isOk())
                .andExpect(jsonPath("$.verification").isEmpty());
    }

    private HoldSlotResponse createHold() {
        Instant start = Instant.now().plusSeconds(2 * 86400L + Math.abs(UUID.randomUUID().hashCode() % 86400)).truncatedTo(ChronoUnit.MILLIS);
        jdbc.update("INSERT INTO time_slots(group_id,slot_start,tenant_id,slot_end,total_capacity,status) VALUES(?,?,?,?,10,'OPEN')", GROUP, Timestamp.from(start), TENANT, Timestamp.from(start.plusSeconds(3600)));
        jdbc.update("INSERT INTO slot_inventory(group_id,slot_start,tenant_id,held_count,confirmed_count,total_capacity) VALUES(?,?,?,0,0,10)", GROUP, Timestamp.from(start), TENANT);
        var quote = pricing.getPriceQuote(GROUP, start, owner.toString());
        return bookings.holdSlot(HoldSlotRequest.builder().groupId(GROUP).slotStart(start).userId(owner.toString()).priceLockToken(quote.getPriceLockToken()).build());
    }

    private String registerActor(UUID id) {
        String key = "fixture-" + id;
        actors.put(key, new SessionPrincipal(id, "fixture", List.of(new RoleGrant("USER", "PLATFORM", null)), Instant.now(), Instant.now().plusSeconds(3600)));
        return key;
    }
    private String verificationPath() { return "/api/v1/bookings/" + hold.getReservationId() + "/contact-verification"; }
    private JsonNode request(String channel, String target) throws Exception {
        var result = mvc.perform(post(verificationPath() + "/request").header("Authorization", "Bearer " + token).contentType("application/json")
                        .content(json.writeValueAsBytes(Map.of("channel", channel, "targetValue", target, "phoneCountry", channel.equals("PHONE") ? "US" : "VN"))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.deliveredViaExternalChannel").value(true)).andReturn().getResponse();
        JsonNode value = json.readTree(result.getContentAsByteArray());
        assertTrue(value.path("sandboxHintOtp").isNull());
        return value;
    }
    private int verifyStatus(JsonNode challenge, String code) throws Exception {
        return mvc.perform(post(verificationPath() + "/verify").header("Authorization", "Bearer " + token).contentType("application/json")
                .content(json.writeValueAsBytes(Map.of("challengeId", challenge.path("challengeId").asText(), "otpCode", code))))
                .andReturn().getResponse().getStatus();
    }
    private void verify(JsonNode challenge, String code, int expected) throws Exception { assertEquals(expected, verifyStatus(challenge, code)); }
    private Map<String, Object> contact(String recipient) {
        return new java.util.HashMap<>(Map.of("reservationId", hold.getReservationId(), "amount", Math.max(1L, hold.getDepositAmount()),
                "customerName", "Nguyen Van An", "customerPhone", "+84912345678", "customerEmail", recipient, "needVatInvoice", false));
    }
    private void confirm(Map<String, Object> body, int expected) throws Exception {
        mvc.perform(post("/api/v1/bookings/" + hold.getReservationId() + "/confirm-at-venue").header("Authorization", "Bearer " + token)
                .contentType("application/json").content(json.writeValueAsBytes(body))).andExpect(status().is(expected));
    }
}
