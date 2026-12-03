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
import com.yieldengine.service.payos.PayOsHttpTransport;
import com.yieldengine.service.payos.PayOsSignature;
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
        "payos.enabled=true", "payos.client-id=contact-fixture-channel", "payos.api-key=contact-fixture-api",
        "payos.checksum-key=contact-fixture-checksum-never-for-production"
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
    @Autowired PayOsSignature signatures;
    @MockBean PayOsHttpTransport transport;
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
    void setup() throws Exception {
        when(transport.exchange(anyString(), anyString(), nullable(String.class), any())).thenAnswer(call -> {
            assertFalse(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive());
            var request=json.readTree((String)call.getArgument(2));long code=request.path("orderCode").asLong();
            String id=UUID.nameUUIDFromBytes(("contact-"+code).getBytes(java.nio.charset.StandardCharsets.UTF_8)).toString().replace("-","");
            var data=json.createObjectNode();data.put("orderCode",code);data.put("paymentLinkId",id);data.put("amount",request.path("amount").asLong());
            data.put("currency","VND");data.put("bin","970422");data.put("accountNumber","10000001");data.put("accountName","CONTACT FIXTURE");
            data.put("description",request.path("description").asText());data.put("checkoutUrl","https://pay.payos.vn/web/"+id);
            data.put("qrCode","000201-isolated-contact-fixture");data.put("status","PENDING");
            return new PayOsHttpTransport.Reply(200,json.writeValueAsString(Map.of("code","00","data",data,
                    "signature",signatures.sign(data,"contact-fixture-checksum-never-for-production"))));
        });
        originalMode = jdbc.queryForObject("SELECT balance_payment_mode FROM resource_groups WHERE id=?", String.class, GROUP);
        originalDeposit = jdbc.queryForObject("SELECT deposit_percent FROM resource_groups WHERE id=?", Integer.class, GROUP);
        owner = UUID.randomUUID();
        email = owner + "@example.test";
        jdbc.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,phone,status) VALUES(?,?,?,'fixture-only','Nguyen','Van An','+84912345678','ACTIVE')",
                owner, "contact_" + owner.toString().substring(0, 8), email);
        token = registerActor(owner);
        when(sessions.findSession(anyString())).thenAnswer(call -> Optional.ofNullable(actors.get(call.getArgument(0))));
        when(sessions.createSession(any(), any())).thenAnswer(call -> {
            String session = "created-" + UUID.randomUUID();
            actors.put(session, call.getArgument(0));
            return session;
        });
        when(delivery.available(anyString())).thenReturn(true);
        doAnswer(call -> { sentCodes.put(call.getArgument(0) + ":" + call.getArgument(1), call.getArgument(2)); return null; })
                .when(delivery).send(anyString(), anyString(), anyString());
        doAnswer(call -> { sentCodes.put(call.getArgument(0) + ":" + call.getArgument(1), call.getArgument(2)); return null; })
                .when(delivery).send(anyString(), anyString(), anyString(), anyString());
        jdbc.update("UPDATE resource_groups SET balance_payment_mode='DIRECT_OPTIONAL',deposit_percent=40 WHERE id=?", GROUP);
        jdbc.update("UPDATE tenants SET bank_verified=true,bank_code='MB',bank_account_number='10000001',bank_account_holder='ARENA QA',accepted_payment_providers='[\"PAYOS\"]'::jsonb WHERE id=?", TENANT);
        hold = createHold();
    }

    @AfterEach
    void clearContext() {
        AuthContext.clear();
        // Each test owns its fixture challenges; do not share a phone rate-limit budget across tests.
        jdbc.update("DELETE FROM account_verification_challenges WHERE user_id=?", owner);
        jdbc.update("UPDATE resource_groups SET balance_payment_mode=?,deposit_percent=? WHERE id=?", originalMode, originalDeposit, GROUP);
    }

    @Test
    void allPaymentAndDirectEndpointsRejectClientSideVerificationFlags() throws Exception {
        Map<String, Object> body = contact(email);
        body.put("emailVerified", true); body.put("phoneVerified", true);
        for (String endpoint : List.of("/api/v1/payments/payos/create")) {
            mvc.perform(post(endpoint).header("Authorization", "Bearer " + token).contentType("application/json")
                    .content(json.writeValueAsBytes(body))).andExpect(status().isConflict());
        }
        confirm(body, 409);
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM payments WHERE booking_id=?", Integer.class, hold.getBookingId()));
        assertEquals("HELD", jdbc.queryForObject("SELECT status FROM reservations WHERE id=?", String.class, hold.getReservationId()));
    }

    @Test
    void checkoutPhoneVerifiesTheOrderWithoutRequiringOrChangingProfileEmail() throws Exception {
        JsonNode challenge = request("PHONE", "+84912345678");
        verify(challenge, sentCodes.get("PHONE:+84912345678"), 200);
        confirm(contact(email), 204);
        assertEquals("CONFIRMED", jdbc.queryForObject("SELECT status FROM reservations WHERE id=?", String.class, hold.getReservationId()));
        assertEquals("PHONE", jdbc.queryForObject("SELECT policy_snapshot->'contactVerification'->>'channel' FROM reservations WHERE id=?", String.class, hold.getReservationId()));
        assertEquals(email, jdbc.queryForObject("SELECT email FROM users WHERE id=?", String.class, owner));
        assertNull(jdbc.queryForObject("SELECT phone_verified_at FROM users WHERE id=?", Timestamp.class, owner));
        assertEquals("+84912345678", jdbc.queryForObject("SELECT contact_phone FROM bookings WHERE id=?", String.class, hold.getBookingId()));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM payments WHERE booking_id=?", Integer.class, hold.getBookingId()));
        mvc.perform(get("/api/v1/bookings/" + hold.getReservationId() + "/payment-status").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.paymentStatus").value("NO_DEPOSIT")).andExpect(jsonPath("$.paidAmount").value(0));
    }

    @Test
    void wrongAttemptCountersCommitAndLockOutEvenWhenHttpResponsesAreErrors() throws Exception {
        JsonNode challenge = request("PHONE", "+84912345678");
        String actual = sentCodes.get("PHONE:+84912345678");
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
    void profileEmailVerificationIsSeparateAndCannotAuthorizeCheckout() throws Exception {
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
        confirm(contact(email), 409);
        JsonNode phone = request("PHONE", "+84912345678");
        verify(phone, sentCodes.get("PHONE:+84912345678"), 200);
        confirm(contact(email), 204);
        assertEquals("CHECKOUT", jdbc.queryForObject("SELECT policy_snapshot->'contactVerification'->>'source' FROM reservations WHERE id=?", String.class, hold.getReservationId()));
    }

    @Test
    void editedTargetCannotReuseVerificationAndOnlyOneConcurrentVerificationSucceeds() throws Exception {
        JsonNode challenge = request("PHONE", "+84912345678");
        String code = sentCodes.get("PHONE:+84912345678");
        var pool = Executors.newFixedThreadPool(2);
        try {
            var one = pool.submit(() -> verifyStatus(challenge, code));
            var two = pool.submit(() -> verifyStatus(challenge, code));
            assertEquals(List.of(200, 409), java.util.stream.Stream.of(one.get(), two.get()).sorted().toList());
        } finally { pool.shutdownNow(); }
        var changed = contact(email);
        changed.put("customerPhone", "+14155552671");
        confirm(changed, 409);
        confirm(contact(email), 204);
    }

    @Test
    void resendInvalidatesTheOldCodeAndForeignUsersCannotReadTheGrant() throws Exception {
        JsonNode old = request("PHONE", "+84912345678");
        String oldCode = sentCodes.get("PHONE:+84912345678");
        mvc.perform(post(verificationPath() + "/request").header("Authorization", "Bearer " + token).contentType("application/json")
                        .content(json.writeValueAsBytes(Map.of("channel", "PHONE", "targetValue", "+84912345678"))))
                .andExpect(status().isConflict());
        jdbc.update("UPDATE account_verification_challenges SET created_at=now()-interval '61 seconds' WHERE id=?", UUID.fromString(old.path("challengeId").asText()));
        JsonNode next = request("PHONE", "+84912345678");
        verify(old, oldCode, 400);
        verify(next, sentCodes.get("PHONE:+84912345678"), 200);
        String stranger = registerActor(UUID.randomUUID());
        mvc.perform(get(verificationPath()).header("Authorization", "Bearer " + stranger)).andExpect(status().isForbidden());
        mvc.perform(get(verificationPath()).header("Authorization", "Bearer " + token)).andExpect(status().isOk())
                .andExpect(jsonPath("$.verification.channel").value("PHONE"));
    }

    @Test
    void phoneOtpAuthorizesOnlinePaymentWithoutAnyEmailVerification() throws Exception {
        Map<String, Object> body = contact("");
        body.put("customerPhone", "+14155552671");
        mvc.perform(post("/api/v1/payments/payos/create").header("Authorization", "Bearer " + token)
                        .contentType("application/json").content(json.writeValueAsBytes(body)))
                .andExpect(status().isConflict());
        JsonNode phone = request("PHONE", "+14155552671");
        verify(phone, sentCodes.get("PHONE:+14155552671"), 200);
        mvc.perform(post("/api/v1/payments/payos/create").header("Authorization", "Bearer " + token)
                        .contentType("application/json").content(json.writeValueAsBytes(body)))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.paymentUrl").isNotEmpty());
        assertEquals("PHONE", jdbc.queryForObject("SELECT policy_snapshot->'contactVerification'->>'channel' FROM reservations WHERE id=?", String.class, hold.getReservationId()));
        assertNull(jdbc.queryForObject("SELECT email_verified_at FROM users WHERE id=?", Timestamp.class, owner));
        assertNull(jdbc.queryForObject("SELECT contact_email FROM bookings WHERE id=?", String.class, hold.getBookingId()));
    }

    @Test
    void zeroDepositHoldDoesNotIssueATicketBeforeVerification() throws Exception {
        jdbc.update("UPDATE resource_groups SET balance_payment_mode='AT_VENUE',deposit_percent=0 WHERE id=?", GROUP);
        hold = createHold();
        assertEquals("HELD", hold.getStatus());
        assertNull(hold.getQrToken());
        confirm(contact(email), 409);
        JsonNode challenge = request("PHONE", "+84912345678");
        verify(challenge, sentCodes.get("PHONE:+84912345678"), 200);
        confirm(contact(email), 204);
    }

    @Test
    void providerFailureIsCountedButCannotProduceVerificationOrExposeOtp() throws Exception {
        doThrow(new OtpDeliveryException()).when(delivery).send(eq("PHONE"), eq("+84912345678"), anyString());
        mvc.perform(post(verificationPath() + "/request").header("Authorization", "Bearer " + token).contentType("application/json")
                        .content(json.writeValueAsBytes(Map.of("channel", "PHONE", "targetValue", "+84912345678"))))
                .andExpect(status().isBadGateway());
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM account_verification_challenges WHERE user_id=? AND NOT externally_delivered AND verified_at IS NULL", Integer.class, owner));
        confirm(contact(email), 409);
    }

    @Test
    void expiredVerifiedGrantCannotAuthorizeCheckout() throws Exception {
        JsonNode challenge = request("PHONE", "+84912345678");
        verify(challenge, sentCodes.get("PHONE:+84912345678"), 200);
        jdbc.update("UPDATE account_verification_challenges SET verified_at=now()-interval '31 minutes' WHERE id=?",
                UUID.fromString(challenge.path("challengeId").asText()));
        confirm(contact(email), 409);
        mvc.perform(get(verificationPath()).header("Authorization", "Bearer " + token)).andExpect(status().isOk())
                .andExpect(jsonPath("$.verification").isEmpty());
    }

    @Test
    void checkoutRejectsEmailOtpAndDoesNotTreatItAsAPhoneProof() throws Exception {
        mvc.perform(post(verificationPath() + "/request").header("Authorization", "Bearer " + token)
                        .contentType("application/json").content(json.writeValueAsBytes(Map.of("channel", "EMAIL", "targetValue", email))))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.code").value("CHECKOUT_PHONE_REQUIRED"));
        confirm(contact(email), 409);
    }

    @Test
    void profilePhoneCanBeVerifiedBeforeEmailAndStillDoesNotReplaceTheOrderOtp() throws Exception {
        var result = mvc.perform(post("/api/v1/account/verification/request").header("Authorization", "Bearer " + token)
                        .contentType("application/json").content(json.writeValueAsBytes(Map.of("channel", "PHONE", "targetValue", "+84912345678"))))
                .andExpect(status().isOk()).andReturn().getResponse();
        var challenge = json.readTree(result.getContentAsByteArray());
        mvc.perform(post("/api/v1/account/verification/verify").header("Authorization", "Bearer " + token)
                        .contentType("application/json").content(json.writeValueAsBytes(Map.of("challengeId", challenge.path("challengeId").asText(), "otpCode", sentCodes.get("PHONE:+84912345678")))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.phoneVerified").value(true))
                .andExpect(jsonPath("$.emailVerified").value(false));
        confirm(contact(email), 409);
    }

    @Test
    void newAccountCannotSignInUntilTheActualEmailOtpHasBeenVerified() throws Exception {
        String username = "pending_" + UUID.randomUUID().toString().substring(0, 8);
        String target = username + "@example.test";
        Map<String, Object> credentials = Map.of("username", username, "password", "FixturePass123!");
        mvc.perform(post("/api/v1/auth/register").contentType("application/json")
                        .content(json.writeValueAsBytes(Map.of("username", username, "password", "FixturePass123!", "email", target, "firstName", "New", "lastName", "Player"))))
                .andExpect(status().isCreated()).andExpect(jsonPath("$.status").value("PENDING_VERIFICATION"));
        mvc.perform(post("/api/v1/auth/login").contentType("application/json").content(json.writeValueAsBytes(credentials)))
                .andExpect(status().isForbidden()).andExpect(jsonPath("$.code").value("AUTH_EMAIL_VERIFICATION_REQUIRED"));
        var result = mvc.perform(post("/api/v1/auth/email/challenge").contentType("application/json").content(json.writeValueAsBytes(credentials)))
                .andExpect(status().isOk()).andReturn().getResponse();
        var challenge = json.readTree(result.getContentAsByteArray());
        String code = sentCodes.get("EMAIL:" + target);
        assertNotNull(code);
        mvc.perform(post("/api/v1/auth/email/verify").contentType("application/json")
                        .content(json.writeValueAsBytes(Map.of("challengeId", challenge.path("challengeId").asText(), "otpCode", code))))
                .andExpect(status().isOk()).andExpect(jsonPath("$.accessToken").isNotEmpty());
        assertEquals("ACTIVE", jdbc.queryForObject("SELECT status FROM users WHERE username=?", String.class, username));
        mvc.perform(post("/api/v1/auth/email/verify").contentType("application/json")
                        .content(json.writeValueAsBytes(Map.of("challengeId", challenge.path("challengeId").asText(), "otpCode", code))))
                .andExpect(status().isConflict());
    }

    @Test
    void requestingRegistrationEmailOtpRequiresCredentialsAndPreservesFailedAttemptLockout() throws Exception {
        String username = "lock_" + UUID.randomUUID().toString().substring(0, 8);
        mvc.perform(post("/api/v1/auth/register").contentType("application/json")
                .content(json.writeValueAsBytes(Map.of("username", username, "password", "FixturePass123!", "email", username + "@example.test", "firstName", "New", "lastName", "Player"))))
                .andExpect(status().isCreated());
        for (int i = 0; i < 5; i++) {
            mvc.perform(post("/api/v1/auth/email/challenge").contentType("application/json")
                    .content(json.writeValueAsBytes(Map.of("username", username, "password", "WrongPassword123!"))))
                    .andExpect(status().isUnauthorized());
        }
        assertEquals(5, jdbc.queryForObject("SELECT failed_login_attempts FROM users WHERE username=?", Integer.class, username));
        assertNotNull(jdbc.queryForObject("SELECT locked_until FROM users WHERE username=?", Timestamp.class, username));
        mvc.perform(post("/api/v1/auth/email/challenge").contentType("application/json")
                .content(json.writeValueAsBytes(Map.of("username", username, "password", "FixturePass123!"))))
                .andExpect(status().isUnauthorized());
        assertFalse(sentCodes.containsKey("EMAIL:" + username + "@example.test"));
    }

    @Test
    void changingProfileEmailOrPhoneRequiresReauthenticationAndReverification() throws Exception {
        String hash = new org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder(4).encode("FixturePass123!");
        jdbc.update("UPDATE users SET password_hash=?,email_verified_at=now(),phone_verified_at=now() WHERE id=?", hash, owner);
        Map<String, Object> update = new java.util.HashMap<>(Map.of("firstName", "Nguyen", "lastName", "Van An",
                "email", owner + "-new@example.test", "phone", "+14155552671"));
        mvc.perform(patch("/api/v1/account/profile").header("Authorization", "Bearer " + token)
                        .contentType("application/json").content(json.writeValueAsBytes(update))).andExpect(status().isUnauthorized());
        update.put("currentPassword", "FixturePass123!");
        mvc.perform(patch("/api/v1/account/profile").header("Authorization", "Bearer " + token)
                        .contentType("application/json").content(json.writeValueAsBytes(update)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.emailVerified").value(false)).andExpect(jsonPath("$.phoneVerified").value(false));
        assertNull(jdbc.queryForObject("SELECT email_verified_at FROM users WHERE id=?", Timestamp.class, owner));
        assertNull(jdbc.queryForObject("SELECT phone_verified_at FROM users WHERE id=?", Timestamp.class, owner));
        mvc.perform(post("/api/v1/account/verification/request").header("Authorization", "Bearer " + token)
                        .contentType("application/json").content(json.writeValueAsBytes(Map.of("channel", "PHONE", "targetValue", "+14155552671"))))
                .andExpect(status().isOk());
    }

    @Test
    void bothVerifiedProfileContactsSkipCheckoutOtpWhileASingleVerifiedContactDoesNot() throws Exception {
        for (var entry : Map.of("EMAIL", email, "PHONE", "+84912345678").entrySet()) {
            var result = mvc.perform(post("/api/v1/account/verification/request").header("Authorization", "Bearer " + token)
                            .contentType("application/json").content(json.writeValueAsBytes(Map.of("channel", entry.getKey(), "targetValue", entry.getValue()))))
                    .andExpect(status().isOk()).andReturn().getResponse();
            var challenge = json.readTree(result.getContentAsByteArray());
            mvc.perform(post("/api/v1/account/verification/verify").header("Authorization", "Bearer " + token)
                            .contentType("application/json").content(json.writeValueAsBytes(Map.of("challengeId", challenge.path("challengeId").asText(), "otpCode", sentCodes.get(entry.getKey() + ":" + entry.getValue())))))
                    .andExpect(status().isOk());
        }
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM account_verification_challenges WHERE user_id=? AND purpose='CHECKOUT'", Integer.class, owner));
        confirm(contact(email), 204);
        assertEquals("PROFILE", jdbc.queryForObject("SELECT policy_snapshot->'contactVerification'->>'source' FROM reservations WHERE id=?", String.class, hold.getReservationId()));
    }

    @Test
    void eightCustomersContendingForTheSameCourtProduceExactlyOneHold() throws Exception {
        Instant start = insertIsolatedSlot();
        UUID unit = jdbc.queryForObject("SELECT id FROM units WHERE group_id=? AND status='ACTIVE' ORDER BY id LIMIT 1", UUID.class, GROUP);
        var requests = new java.util.ArrayList<Map<String, Object>>();
        var tokens = new java.util.ArrayList<String>();
        for (int i = 0; i < 8; i++) {
            UUID customer = UUID.randomUUID();
            jdbc.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,status) VALUES(?,?,?,'fixture-only','Concurrent','Player','ACTIVE')",
                    customer, "race_" + customer, customer + "@example.test");
            tokens.add(registerActor(customer));
            requests.add(holdRequest(start, unit, customer, UUID.randomUUID().toString()));
        }
        var ready = new java.util.concurrent.CountDownLatch(8);
        var startRace = new java.util.concurrent.CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(8);
        var results = new java.util.ArrayList<java.util.concurrent.Future<Integer>>();
        try {
            for (int i = 0; i < 8; i++) {
                final int index = i;
                results.add(pool.submit(() -> {
                    ready.countDown();
                    if (!startRace.await(15, java.util.concurrent.TimeUnit.SECONDS)) throw new AssertionError("Race did not start");
                    return mvc.perform(post("/api/v1/bookings/hold").header("Authorization", "Bearer " + tokens.get(index))
                                    .contentType("application/json").content(json.writeValueAsBytes(requests.get(index))))
                            .andReturn().getResponse().getStatus();
                }));
            }
            assertTrue(ready.await(15, java.util.concurrent.TimeUnit.SECONDS));
            startRace.countDown();
            var statuses = new java.util.ArrayList<Integer>();
            for (var result : results) statuses.add(result.get(30, java.util.concurrent.TimeUnit.SECONDS));
            assertEquals(1L, statuses.stream().filter(code -> code == 201).count(), statuses.toString());
            assertEquals(7L, statuses.stream().filter(code -> code == 409).count(), statuses.toString());
            assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM reservations WHERE group_id=? AND slot_start=?", Integer.class, GROUP, Timestamp.from(start)));
            assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM unit_time_locks WHERE unit_id=? AND slot_start=?", Integer.class, unit, Timestamp.from(start)));
            assertEquals(1, jdbc.queryForObject("SELECT held_count FROM slot_inventory WHERE group_id=? AND slot_start=?", Integer.class, GROUP, Timestamp.from(start)));
        } finally { startRace.countDown(); pool.shutdownNow(); }
    }

    @Test
    void simultaneousRetriesOfTheSamePaymentPreparationAreIdempotent() throws Exception {
        Instant start = insertIsolatedSlot();
        UUID unit = jdbc.queryForObject("SELECT id FROM units WHERE group_id=? AND status='ACTIVE' ORDER BY id LIMIT 1", UUID.class, GROUP);
        Map<String, Object> body = holdRequest(start, unit, owner, UUID.randomUUID().toString());
        var pool = Executors.newFixedThreadPool(2);
        var gate = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.Callable<String> retry = () -> {
            if (!gate.await(15, java.util.concurrent.TimeUnit.SECONDS)) throw new AssertionError("Retry did not start");
            var response = mvc.perform(post("/api/v1/bookings/hold").header("Authorization", "Bearer " + token)
                    .contentType("application/json").content(json.writeValueAsBytes(body))).andReturn().getResponse();
            assertEquals(201, response.getStatus(), response.getContentAsString());
            return json.readTree(response.getContentAsByteArray()).path("reservationId").asText();
        };
        try {
            var one = pool.submit(retry); var two = pool.submit(retry); gate.countDown();
            assertEquals(one.get(30, java.util.concurrent.TimeUnit.SECONDS), two.get(30, java.util.concurrent.TimeUnit.SECONDS));
            assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM reservations WHERE group_id=? AND slot_start=?", Integer.class, GROUP, Timestamp.from(start)));
            assertEquals(1, jdbc.queryForObject("SELECT held_count FROM slot_inventory WHERE group_id=? AND slot_start=?", Integer.class, GROUP, Timestamp.from(start)));
        } finally { gate.countDown(); pool.shutdownNow(); }
    }

    private Map<String, Object> holdRequest(Instant start, UUID unit, UUID customer, String key) {
        return Map.of("groupId", GROUP, "slotStart", start.toString(), "userId", customer.toString(),
                "priceLockToken", pricing.getPriceQuote(GROUP, start, customer.toString()).getPriceLockToken(),
                "unitId", unit, "idempotencyKey", key);
    }

    private static final java.util.concurrent.atomic.AtomicInteger SLOT_SEQUENCE = new java.util.concurrent.atomic.AtomicInteger();
    private Instant insertIsolatedSlot() {
        Instant start = java.time.ZonedDateTime.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh"))
                .plusDays(10 + SLOT_SEQUENCE.incrementAndGet()).withHour(12).withMinute(0).withSecond(0).withNano(0).toInstant();
        jdbc.update("INSERT INTO time_slots(group_id,slot_start,tenant_id,slot_end,total_capacity,status) VALUES(?,?,?,?,10,'OPEN')", GROUP, Timestamp.from(start), TENANT, Timestamp.from(start.plusSeconds(3600)));
        jdbc.update("INSERT INTO slot_inventory(group_id,slot_start,tenant_id,held_count,confirmed_count,total_capacity) VALUES(?,?,?,0,0,10)", GROUP, Timestamp.from(start), TENANT);
        return start;
    }

    private HoldSlotResponse createHold() {
        Instant start = insertIsolatedSlot();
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
