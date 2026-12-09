package com.yieldengine.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.yieldengine.config.PayOsProperties;
import com.yieldengine.dto.request.HoldSlotRequest;
import com.yieldengine.dto.response.HoldSlotResponse;
import com.yieldengine.fixtures.VerifiedContactFixtures;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.PayOsPaymentRepository;
import com.yieldengine.security.AuthContext;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.BookingOrchestratorService;
import com.yieldengine.service.ContactOtpDeliveryService;
import com.yieldengine.service.PricingEngineService;
import com.yieldengine.service.payos.PayOsHttpTransport;
import com.yieldengine.service.payos.PayOsSignature;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.net.http.HttpTimeoutException;
import java.sql.Timestamp;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Real HTTP controller/booking/ledger/SQL transactions with an in-process signed bank fixture only. */
@SpringBootTest(properties = {
        "spring.config.import=optional:file:/tmp/arenapulse-payos-no-env.properties",
        "payos.enabled=true", "payos.client-id=fixture-payos-channel", "payos.api-key=fixture-payos-api",
        "payos.checksum-key=fixture-payos-signing-key-not-a-real-credential",
        "payos.return-url=https://example.test/checkout", "payos.cancel-url=https://example.test/checkout",
        "elasticsearch.enabled=false", "app.mongodb.enabled=false",
        "management.health.mail.enabled=false", "spring.mail.password=", "spring.mail.username="
})
@ActiveProfiles("test")
@AutoConfigureMockMvc
class PayOsCollectionIntegrationTest {
    static final String KEY = "fixture-payos-signing-key-not-a-real-credential";
    static final String ACCOUNT = "10000001";
    static final UUID GROUP = UUID.fromString("a0000000-0000-0000-0000-000000000001");
    static final UUID TENANT = UUID.fromString("00000000-0000-0000-0000-000000000001");
    static final AtomicInteger SLOT = new AtomicInteger();
    @Autowired MockMvc mvc;
    @Autowired JdbcTemplate jdbc;
    @Autowired ObjectMapper json;
    @Autowired PayOsSignature codec;
    @Autowired PayOsProperties properties;
    @Autowired PayOsPaymentRepository links;
    @Autowired BookingOrchestratorService bookings;
    @Autowired PricingEngineService pricing;
    @Autowired com.yieldengine.service.CommissionDebtService debt;
    @Autowired com.yieldengine.service.FinanceLedgerService ledger;
    @Autowired com.yieldengine.repository.PartnerSettlementRepository settlements;
    @MockBean PayOsHttpTransport transport;
    @MockBean SessionStorePort sessions;
    @MockBean JavaMailSender mail;
    @MockBean ContactOtpDeliveryService otp;
    final Map<String, SessionPrincipal> actors = new ConcurrentHashMap<>();
    final Map<Long, ObjectNode> remote = new ConcurrentHashMap<>();
    final Map<Long, List<JsonNode>> remoteTransactions = new ConcurrentHashMap<>();
    final AtomicInteger posts = new AtomicInteger(), gets = new AtomicInteger();
    final AtomicBoolean timeout = new AtomicBoolean(), tamperResponse = new AtomicBoolean();
    CountDownLatch created, release;
    UUID owner;
    String token, email, originalMode, originalProviders;
    Integer originalDeposit;
    HoldSlotResponse hold;

    @BeforeEach void setup() throws Exception {
        properties.setEnabled(true); properties.setClientId("fixture-payos-channel");
        properties.setApiKey("fixture-payos-api"); properties.setChecksumKey(KEY);
        remote.clear(); remoteTransactions.clear(); actors.clear(); posts.set(0); gets.set(0);
        timeout.set(false); tamperResponse.set(false); created = null; release = null;
        when(sessions.findSession(anyString())).thenAnswer(call -> Optional.ofNullable(actors.get(call.getArgument(0))));
        when(transport.exchange(anyString(), anyString(), nullable(String.class), any())).thenAnswer(call -> {
            assertFalse(TransactionSynchronizationManager.isActualTransactionActive(), "Bank HTTP must not hold a DB transaction");
            String method = call.getArgument(0), path = call.getArgument(1), body = call.getArgument(2);
            if ("GET".equals(method)) {
                gets.incrementAndGet();
                long order = Long.parseLong(path.substring(path.lastIndexOf('/') + 1));
                ObjectNode original = remote.get(order);
                if (original == null) return new PayOsHttpTransport.Reply(200, "{\"code\":\"101\",\"desc\":\"not found\"}");
                ObjectNode data = json.createObjectNode();
                data.put("id", original.path("paymentLinkId").asText()); data.put("orderCode", order);
                data.put("amount", original.path("amount").asLong()); data.put("amountPaid", original.path("amountPaid").asLong(0));
                data.put("amountRemaining", original.path("amount").asLong() - data.path("amountPaid").asLong());
                data.put("status", original.path("status").asText());
                data.set("transactions", json.valueToTree(remoteTransactions.getOrDefault(order, List.of())));
                return signedReply(data);
            }
            posts.incrementAndGet();
            JsonNode request = json.readTree(body);
            long order = request.path("orderCode").asLong();
            assertEquals(codec.signCreate(order, request.path("amount").asLong(), request.path("description").asText(),
                    request.path("cancelUrl").asText(), request.path("returnUrl").asText(), KEY), request.path("signature").asText());
            assertTrue(request.path("description").asText().length() <= 9);
            String id = UUID.nameUUIDFromBytes(Long.toString(order).getBytes(java.nio.charset.StandardCharsets.UTF_8))
                    .toString().replace("-", "");
            ObjectNode data = json.createObjectNode();
            data.put("paymentLinkId", id); data.put("orderCode", order); data.put("amount", request.path("amount").asLong());
            data.put("currency", "VND"); data.put("bin", "970422"); data.put("accountNumber", ACCOUNT);
            data.put("accountName", "ARENA FIXTURE"); data.put("description", request.path("description").asText());
            data.put("checkoutUrl", "https://pay.payos.vn/web/" + id); data.put("qrCode", "000201-isolated-fixture-" + order);
            data.put("status", "PENDING");
            assertNull(remote.putIfAbsent(order, data), "Create fixture should not receive a second order request");
            if (created != null) {
                created.countDown(); assertTrue(release.await(15, TimeUnit.SECONDS));
            }
            if (timeout.compareAndSet(true, false)) throw new HttpTimeoutException("Isolated lost response");
            var reply = signedReply(data);
            if (tamperResponse.get()) return new PayOsHttpTransport.Reply(200, reply.body().replace("ARENA FIXTURE", "TAMPERED"));
            return reply;
        });
        owner = UUID.randomUUID(); email = owner + "@example.test";
        jdbc.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,status) VALUES(?,?,?,'fixture-only','Nguyen','Van An','ACTIVE')",
                owner, "payos_" + owner.toString().substring(0, 8), email);
        VerifiedContactFixtures.profileEmail(jdbc, owner); VerifiedContactFixtures.profilePhone(jdbc, owner);
        token = actor(owner, "USER");
        originalProviders = jdbc.queryForObject("SELECT accepted_payment_providers::text FROM tenants WHERE id=?",String.class,TENANT);
        originalDeposit = jdbc.queryForObject("SELECT deposit_percent FROM resource_groups WHERE id=?",Integer.class,GROUP);
        originalMode = jdbc.queryForObject("SELECT balance_payment_mode FROM resource_groups WHERE id=?", String.class, GROUP);
        jdbc.update("UPDATE resource_groups SET balance_payment_mode='AT_VENUE',deposit_percent=40 WHERE id=?", GROUP);
        jdbc.update("UPDATE tenants SET accepted_payment_providers='[\"PAYOS\"]'::jsonb WHERE id=?", TENANT);
        int n = SLOT.getAndIncrement();
        Instant start = LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(1 + n / 8)
                .atTime(9 + n % 8, 0).atZone(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();
        jdbc.update("INSERT INTO time_slots(group_id,slot_start,tenant_id,slot_end,total_capacity,status) VALUES(?,?,?,?,4,'OPEN') ON CONFLICT DO NOTHING",
                GROUP, Timestamp.from(start), TENANT, Timestamp.from(start.plusSeconds(3600)));
        jdbc.update("INSERT INTO slot_inventory(group_id,slot_start,tenant_id,held_count,confirmed_count,total_capacity) VALUES(?,?,?,0,0,4) ON CONFLICT DO NOTHING",
                GROUP, Timestamp.from(start), TENANT);
        var quote = pricing.getPriceQuote(GROUP, start, owner.toString());
        hold = bookings.holdSlot(HoldSlotRequest.builder().groupId(GROUP).slotStart(start).userId(owner.toString())
                .priceLockToken(quote.getPriceLockToken()).build(), "payos-" + UUID.randomUUID());
    }

    @AfterEach void clearContext() {
        if (release != null) release.countDown();
        properties.setEnabled(true); properties.setClientId("fixture-payos-channel");
        jdbc.update("UPDATE resource_groups SET balance_payment_mode=?,deposit_percent=? WHERE id=?", originalMode, originalDeposit, GROUP);
        jdbc.update("UPDATE tenants SET accepted_payment_providers=?::jsonb WHERE id=?",originalProviders,TENANT);
        AuthContext.clear();
    }

    @Test void payOsEndpointCreatesAnUnpaidSessionAndRetriesReuseIt() throws Exception {
        JsonNode first = start(hold.getDepositAmount());
        assertEquals("PENDING", first.path("paymentStatus").asText());
        assertEquals("HELD", first.path("reservationStatus").asText());
        assertEquals("PAYOS", first.path("provider").asText());
        assertEquals(ACCOUNT, first.path("paymentQr").path("transfer").path("bankAccount").asText());
        assertTrue(first.path("paymentUrl").asText().startsWith("https://pay.payos.vn/web/"));
        assertEquals(0, first.path("paidAmount").asLong());
        assertFalse(first.toString().contains(KEY));
        assertEquals(first.path("providerReference"), start(hold.getDepositAmount()).path("providerReference"));
        assertEquals(1, posts.get()); assertEquals(1, paymentCount()); assertEquals(0, journals());
    }

    @Test void fullPaymentConfirmsInventoryAndPostsOneBalancedJournal() throws Exception {
        start(hold.getLockedPrice()); var event = event(current(), "FULL");
        hook(event).andExpect(status().isOk());
        JsonNode status = paymentStatus();
        assertEquals("CONFIRMED", status.path("reservationStatus").asText());
        assertEquals("VERIFIED", status.path("paymentStatus").asText());
        assertEquals(hold.getLockedPrice().longValue(), status.path("paidAmount").asLong());
        assertEquals(1, journals());
        assertEquals("APPLIED", outcome("FULL"));
        assertNotNull(jdbc.queryForObject("SELECT qr_jti FROM reservations WHERE id=?", UUID.class, hold.getReservationId()));
        assertEquals(0, jdbc.query("SELECT count(*) FROM ledger_journals j JOIN ledger_entries e ON e.journal_id=j.id WHERE j.reservation_id=? GROUP BY j.id HAVING sum(CASE WHEN e.direction='DEBIT' THEN e.amount ELSE -e.amount END)<>0",
                (r, n) -> r.getLong(1), hold.getReservationId()).size());
    }

    @Test void collectedBookingCancellationComplaintApprovalAndRefundShareOneObligation() throws Exception {
        start(hold.getLockedPrice());
        hook(event(current(), "COMPLAINT-COLLECTION")).andExpect(status().isOk());
        var cancellation=mvc.perform(post("/api/v1/bookings/"+hold.getReservationId()+"/cancel").header("Authorization",token)
                .contentType(MediaType.APPLICATION_JSON).content("{\"reason\":\"Fixture cancellation\"}"))
                .andExpect(status().isOk()).andReturn().getResponse();
        long due=json.readTree(cancellation.getContentAsByteArray()).path("refundAmount").asLong();
        assertTrue(due>0);
        String complaintBody=json.writeValueAsString(Map.of("reservationId",hold.getReservationId(),"category","REFUND_DELAY",
                "subject","Follow up on cancelled reservation refund","description","Please review the outstanding refund for my cancelled reservation.",
                "requestedAmount",due,"bankCode","VCB","recipientAccount","1234567890","recipientName","PAYOS FIXTURE"));
        var opened=mvc.perform(post("/api/v1/complaints").header("Authorization",token).contentType(MediaType.APPLICATION_JSON).content(complaintBody))
                .andExpect(status().isCreated()).andReturn().getResponse();
        String id=json.readTree(opened.getContentAsByteArray()).path("complaint").path("id").asText();
        String finance=actor(owner,"ACCOUNTANT");
        var decision=mvc.perform(post("/api/v1/finance/complaints/"+id+"/decisions").header("Authorization",finance)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(Map.of("action","APPROVE_REFUND","approvedAmount",due,
                        "version",0,"note","Verified collection, cancellation policy and recipient."))))
                .andExpect(status().isOk()).andReturn().getResponse();
        String obligation=json.readTree(decision.getContentAsByteArray()).path("complaint").path("refundObligationId").asText();
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM payments WHERE booking_id=? AND provider='PLATFORM_REFUND'",Integer.class,hold.getBookingId()));
        assertEquals("REFUND_PENDING",paymentStatus().path("paymentStatus").asText());
        var receipt=Map.of("amount",due,"bankCode","VCB","transferReference","RF-LIFECYCLE-"+UUID.randomUUID(),
                "recipientAccount","1234567890","recipientName","PAYOS FIXTURE","evidenceReference","fixture/verified-bank-statement",
                "evidenceSha256","b".repeat(64),"transferredAt",Instant.now().toString(),"reconciliationNote","Reconciled against completed bank transfer fixture.");
        mvc.perform(post("/api/v1/finance/refunds/"+obligation+"/receipts").header("Authorization",finance).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(receipt))).andExpect(status().isOk());
        assertEquals("REFUNDED",paymentStatus().path("paymentStatus").asText());
        mvc.perform(get("/api/v1/complaints/"+id).header("Authorization",token)).andExpect(status().isOk())
                .andExpect(jsonPath("$.complaint.status").value("REFUNDED")).andExpect(jsonPath("$.complaint.refundedAmount").value(due));
        assertTrue(ledger.reconcile(TENANT,null,null).doubleEntryBalanced());
    }

    @Test void depositThenBalanceUsesTheExistingLedgerAndSettlementPath() throws Exception {
        start(hold.getDepositAmount()); hook(event(current(), "DEPOSIT")).andExpect(status().isOk());
        mvc.perform(post("/api/v1/payments/balance/" + hold.getReservationId() + "/payos").header("Authorization", token))
                .andExpect(status().isOk()).andExpect(jsonPath("$.balancePayment.paymentUrl").isNotEmpty())
                .andExpect(jsonPath("$.balancePayment.qr.transfer.bankAccount").value(ACCOUNT));
        assertEquals(hold.getLockedPrice() - hold.getDepositAmount(), current().amount());
        hook(event(current(), "BALANCE")).andExpect(status().isOk());
        assertEquals(hold.getLockedPrice().longValue(), paymentStatus().path("paidAmount").asLong());
        assertEquals(0, paymentStatus().path("remainingAtVenue").asLong()); assertEquals(2, journals());
    }

    @ParameterizedTest @ValueSource(strings = {"amount", "accountNumber", "paymentLinkId", "currency"})
    void mismatchedSignedBankDataIsQueuedWithoutCrediting(String field) throws Exception {
        start(hold.getDepositAmount()); ObjectNode event = event(current(), "MISMATCH-" + field);
        switch (field) {
            case "amount" -> event.put(field, current().amount() - 1);
            case "accountNumber" -> event.put(field, "99999999");
            case "paymentLinkId" -> event.put(field, "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa");
            default -> event.put(field, "USD");
        }
        hook(event).andExpect(status().isOk());
        assertEquals("REVIEW_REQUIRED", paymentStatus().path("paymentStatus").asText());
        assertEquals("HELD", paymentStatus().path("reservationStatus").asText()); assertEquals(0, journals());
    }

    @Test void tamperedSignatureAndUnsignedSuccessCannotConfirmPayment() throws Exception {
        start(hold.getDepositAmount()); ObjectNode data = event(current(), "FORGED");
        String body = envelope(data).replace("\"amount\":" + current().amount(), "\"amount\":1");
        mvc.perform(post("/api/v1/payments/payos/webhook").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
        data.put("code", "01"); hook(data).andExpect(status().isOk());
        assertEquals(0, journals()); assertEquals("HELD", paymentStatus().path("reservationStatus").asText());
        assertEquals(0, eventCount());
    }

    @Test void duplicateAndChangedReferenceReplaysNeverDoubleCredit() throws Exception {
        start(hold.getDepositAmount()); ObjectNode data = event(current(), "REPLAY");
        hook(data).andExpect(status().isOk()); hook(data).andExpect(status().isOk());
        data.put("amount", current().amount() + 1);
        hook(data).andExpect(status().isConflict());
        assertEquals(1, journals()); assertEquals(1, eventCount());
    }

    @Test void eightConcurrentWebhookDeliveriesPostOnce() throws Exception {
        start(hold.getDepositAmount()); String body = envelope(event(current(), "CONCURRENT"));
        var pool = Executors.newFixedThreadPool(8);
        try {
            List<Future<Integer>> results = new ArrayList<>();
            for (int n = 0; n < 8; n++) results.add(pool.submit(() -> mvc.perform(post("/api/v1/payments/payos/webhook")
                    .contentType(MediaType.APPLICATION_JSON).content(body)).andReturn().getResponse().getStatus()));
            for (var result : results) assertEquals(200, result.get(20, TimeUnit.SECONDS));
        } finally { pool.shutdownNow(); }
        assertEquals(1, journals()); assertEquals(1, eventCount());
    }

    @Test void concurrentCreateAndEarlyWebhookRecoverWithoutADuplicateLink() throws Exception {
        created = new CountDownLatch(1); release = new CountDownLatch(1);
        var pool = Executors.newSingleThreadExecutor();
        try {
            Future<MvcResult> first = pool.submit(() -> create(hold.getDepositAmount()));
            assertTrue(created.await(10, TimeUnit.SECONDS));
            assertEquals(503, create(hold.getDepositAmount()).getResponse().getStatus());
            ObjectNode data = event(current(), "EARLY"); hook(data).andExpect(status().isServiceUnavailable());
            assertEquals(0, eventCount()); release.countDown();
            assertEquals(201, first.get(15, TimeUnit.SECONDS).getResponse().getStatus());
            hook(data).andExpect(status().isOk());
        } finally { release.countDown(); pool.shutdownNow(); }
        assertEquals(1, paymentCount()); assertEquals(1, posts.get()); assertEquals(1, journals());
    }

    @Test void lostCreateResponseKeepsPendingAndRecoversTheSameOrderUsingGet() throws Exception {
        timeout.set(true);
        assertEquals(503, create(hold.getDepositAmount()).getResponse().getStatus());
        long order = current().orderCode(); assertEquals("UNKNOWN", current().state());
        assertEquals("PENDING", paymentStatus().path("paymentStatus").asText());
        start(hold.getDepositAmount()); assertEquals(order, current().orderCode());
        assertEquals(1, posts.get()); assertEquals(1, gets.get()); assertEquals(0, journals());
        ObjectNode data = event(current(), "RECOVERED");
        remoteTransactions.put(order, List.of(data));
        hook(data).andExpect(status().isOk());
        assertEquals(1, journals()); assertEquals(1, paymentCount());
    }

    @Test void anUnsignedGatewayReplyIsNeverShownAsAValidQr() throws Exception {
        tamperResponse.set(true);
        assertEquals(503, create(hold.getDepositAmount()).getResponse().getStatus());
        assertEquals("UNKNOWN", current().state());
        assertTrue(paymentStatus().path("paymentQr").isNull()); assertEquals(0, journals());
    }

    @Test void paymentAfterCancellationIsReviewedWithoutReopeningTheBooking() throws Exception {
        start(hold.getDepositAmount()); bookings.cancelReservation(hold.getReservationId());
        hook(event(current(), "CANCELLED")).andExpect(status().isOk());
        assertEquals("REVIEW_REQUIRED", paymentStatus().path("paymentStatus").asText());
        assertEquals("CANCELLED", paymentStatus().path("reservationStatus").asText()); assertEquals(0, journals());
    }

    @Test void bankPaymentAfterLinkExpiryIsReviewed() throws Exception {
        start(hold.getDepositAmount());
        jdbc.update("UPDATE payos_payment_links SET expires_at=now()-interval '30 seconds' WHERE order_code=?", current().orderCode());
        hook(event(current(), "EXPIRED")).andExpect(status().isOk());
        assertEquals("PAYMENT_EXPIRED", jdbc.queryForObject("SELECT reason FROM payos_webhook_events WHERE reference=? AND reservation_id=?", String.class, "EXPIRED-" + hold.getReservationId(), hold.getReservationId()));
        assertEquals(0, journals());
    }

    @Test void unknownSignedOrdersAreRetainedForReconciliation() throws Exception {
        start(hold.getDepositAmount()); ObjectNode data = event(current(), "UNMATCHED"); data.put("orderCode", 123);
        hook(data).andExpect(status().isOk());
        assertEquals("REVIEW_REQUIRED", outcome("UNMATCHED"));
        assertEquals(0, journals());
    }

    @Test void collectionAndReadinessEnforceAuthenticationOwnershipAndRoles() throws Exception {
        mvc.perform(post("/api/v1/payments/payos/create").contentType(MediaType.APPLICATION_JSON).content(contact(hold.getDepositAmount())))
                .andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/payments/payos/create").header("Authorization", actor(UUID.randomUUID(), "USER"))
                .contentType(MediaType.APPLICATION_JSON).content(contact(hold.getDepositAmount())))
                .andExpect(status().isForbidden());
        mvc.perform(get("/api/v1/payments/payos/readiness").header("Authorization", token)).andExpect(status().isForbidden());
        String admin = actor(UUID.randomUUID(), "ADMIN");
        mvc.perform(get("/api/v1/payments/payos/readiness").header("Authorization", admin))
                .andExpect(status().isOk()).andExpect(jsonPath("$.configured").value(true));
        mvc.perform(get("/api/v1/payments/payos/review").header("Authorization", admin)).andExpect(status().isOk());
        verifyNoInteractions(transport);
    }

    @Test void missingPhoneProofAndInvalidAmountNeverCallTheGateway() throws Exception {
        assertEquals(400, create(1).getResponse().getStatus());
        jdbc.update("DELETE FROM account_verification_challenges WHERE user_id=? AND channel='PHONE'", owner);
        assertEquals(409, create(hold.getDepositAmount()).getResponse().getStatus());
        assertEquals(0, paymentCount()); verifyNoInteractions(transport);
    }

    @Test void disabledOrMissingCredentialsFailClosedWithoutLegacyFallback() throws Exception {
        properties.setApiKey("");
        assertEquals(503, create(hold.getDepositAmount()).getResponse().getStatus());
        mvc.perform(get("/api/v1/payments/providers")).andExpect(status().isOk()).andExpect(content().json("[]"));
        assertEquals(0, paymentCount()); verifyNoInteractions(transport);
    }

    @Test void tenantPaymentPolicyIsStillEnforced() throws Exception {
        jdbc.update("UPDATE tenants SET accepted_payment_providers='[\"DISABLED\"]'::jsonb WHERE id=?", TENANT);
        assertEquals(409, create(hold.getDepositAmount()).getResponse().getStatus());
        assertEquals(0, paymentCount()); verifyNoInteractions(transport);
    }

    @Test void fullPrepaySnapshotRejectsADepositRequest() throws Exception {
        jdbc.update("UPDATE reservations SET policy_snapshot=policy_snapshot || '{\"balancePaymentMode\":\"FULL_PREPAY\"}'::jsonb WHERE id=?", hold.getReservationId());
        assertEquals(400, create(hold.getDepositAmount()).getResponse().getStatus());
        assertEquals(0, paymentCount()); verifyNoInteractions(transport);
    }

    @Test void anotherTransferAfterSuccessIsReviewedInsteadOfBeingCreditedAgain() throws Exception {
        start(hold.getDepositAmount()); hook(event(current(), "FIRST")).andExpect(status().isOk());
        hook(event(current(), "EXTRA")).andExpect(status().isOk());
        assertEquals("REVIEW_REQUIRED", outcome("EXTRA")); assertEquals(1, journals());
        assertEquals(hold.getDepositAmount().longValue(), paymentStatus().path("paidAmount").asLong());
    }

    @Test void aFailedRecoveryAuthenticationDoesNotReleaseAnAmbiguousPayment() throws Exception {
        timeout.set(true);
        assertEquals(503, create(hold.getDepositAmount()).getResponse().getStatus());
        long order = current().orderCode();
        when(transport.exchange(eq("GET"), anyString(), isNull(), any()))
                .thenReturn(new PayOsHttpTransport.Reply(401, "{\"code\":\"401\",\"desc\":\"unauthorized\"}"));
        assertEquals(503, create(hold.getDepositAmount()).getResponse().getStatus());
        assertEquals(order, current().orderCode()); assertEquals("UNKNOWN", current().state());
        assertEquals(1, paymentCount()); assertEquals(1, posts.get()); assertEquals(0, journals());
    }

    @Test void confirmedRemoteAbsenceRetriesTheSameNumericOrderInsteadOfCreatingAnotherAttempt() throws Exception {
        timeout.set(true);
        assertEquals(503, create(hold.getDepositAmount()).getResponse().getStatus());
        long order = current().orderCode(); remote.remove(order);
        start(hold.getDepositAmount());
        assertEquals(order, current().orderCode()); assertEquals(1, gets.get()); assertEquals(2, posts.get());
        assertEquals(1, paymentCount()); assertEquals(0, journals());
    }

    @Test void anExpiredBalanceCannotBeReplacedWhileRemotePaymentIsPaidOrUncertain() throws Exception {
        start(hold.getDepositAmount()); hook(event(current(), "DEP-BLOCK")).andExpect(status().isOk());
        createBalance().andExpect(status().isOk()); long balance = current().orderCode();
        expire(balance); remote.get(balance).put("status", "PAID").put("amountPaid", current().amount());
        createBalance().andExpect(status().isServiceUnavailable());
        assertEquals(balance, current().orderCode()); assertEquals(2, posts.get()); assertEquals(2, paymentCount());
        assertEquals(hold.getDepositAmount().longValue(), paymentStatus().path("paidAmount").asLong());
    }

    @Test void signedExpiredAndUnpaidBalanceCanBeSafelyReplaced() throws Exception {
        start(hold.getDepositAmount()); hook(event(current(), "DEP-EXPIRE")).andExpect(status().isOk());
        createBalance().andExpect(status().isOk()); long balance = current().orderCode();
        expire(balance); remote.get(balance).put("status", "EXPIRED").put("amountPaid", 0);
        createBalance().andExpect(status().isOk());
        assertNotEquals(balance, current().orderCode()); assertEquals(3, posts.get()); assertEquals(1, gets.get());
        assertEquals(1, journals());
    }

    @Test void channelChangesAndLegacyCallbacksCannotApplyToTheNewTransport() throws Exception {
        start(hold.getDepositAmount());
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM payments WHERE id=? AND raw_payload->>'mode'='SANDBOX'", Long.class, current().paymentId()));
        properties.setClientId("another-channel");
        assertEquals(409, create(hold.getDepositAmount()).getResponse().getStatus());
        hook(event(current(), "WRONG-CHANNEL")).andExpect(status().isConflict());
        assertEquals(0, journals()); assertEquals(1, posts.get());
    }

    @Test void webhookDuplicateKeysAndGetRequestsNeverAffectMoney() throws Exception {
        start(hold.getDepositAmount()); String body = envelope(event(current(), "DUP-JSON"));
        body = body.replace("\"amount\":" + current().amount(), "\"amount\":1,\"amount\":" + current().amount());
        mvc.perform(post("/api/v1/payments/payos/webhook").contentType(MediaType.APPLICATION_JSON).content(body))
                .andExpect(status().isBadRequest());
        mvc.perform(get("/api/v1/payments/payos/webhook").param("status", "PAID").param("orderCode", Long.toString(current().orderCode())))
                .andExpect(status().isMethodNotAllowed());
        assertEquals(0, journals()); assertEquals(0, eventCount());
    }

    @Test void oversizedAndInvalidUtf8BankBodiesAreRejectedBeforeParsing() throws Exception {
        mvc.perform(post("/api/v1/payments/payos/webhook").contentType(MediaType.APPLICATION_JSON)
                .content("x".repeat(65_537))).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/payments/payos/webhook").contentType(MediaType.APPLICATION_JSON)
                .content(new byte[] {(byte) 0xC3, (byte) 0x28})).andExpect(status().isBadRequest());
        assertEquals(0, eventCount()); assertEquals(0, journals()); verifyNoInteractions(transport);
    }

    @Test void retiredGatewayRoutesCannotCreateOrConfirmAnyPayment() throws Exception {
        for (String route : List.of("/vietqr/create", "/momo/create", "/vnpay/create-payment", "/momo/ipn",
                "/vnpay/ipn", "/vietqr/bank/api/transaction-sync", "/vnpay/refund", "/vnpay/querydr")) {
            int status=mvc.perform(post("/api/v1/payments"+route).header("Authorization",token)
                    .contentType(MediaType.APPLICATION_JSON).content(contact(hold.getDepositAmount()))).andReturn().getResponse().getStatus();
            assertTrue(status>=400,"Retired route accepted a request: "+route);
        }
        assertEquals(0,paymentCount());assertEquals(0,journals());verifyNoInteractions(transport);
    }

    @Test void unresolvedLegacyAttemptBlocksAnotherCollectionWithoutRelabellingHistory() throws Exception {
        jdbc.update("INSERT INTO payments(id,tenant_id,booking_id,provider,provider_ref,amount,currency,status,payment_type) VALUES(gen_random_uuid(),?,?,'VNPAY_ESCROW',?,?,'VND','PENDING','DEPOSIT')",
                TENANT,hold.getBookingId(),"legacy-"+owner,hold.getDepositAmount());
        assertEquals(409,create(hold.getDepositAmount()).getResponse().getStatus());
        assertEquals("REVIEW_REQUIRED",paymentStatus().path("paymentStatus").asText());
        assertEquals("VNPAY_ESCROW",jdbc.queryForObject("SELECT provider FROM payments WHERE booking_id=?",String.class,hold.getBookingId()));
        assertEquals(1,paymentCount());assertEquals(0,journals());verifyNoInteractions(transport);
    }

    @Test void aNoteCannotResolveAnUnallocatedFinancialReceipt() throws Exception {
        start(hold.getDepositAmount());var data=event(current(),"NOTE");data.put("amount",1);hook(data).andExpect(status().isOk());
        String id=jdbc.queryForObject("SELECT id::text FROM payos_webhook_events WHERE reservation_id=?",String.class,hold.getReservationId());
        String path="/api/v1/payments/payos/review/"+id;
        mvc.perform(patch(path).header("Authorization",token).contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Customer review\"}"))
                .andExpect(status().isForbidden());
        String finance=actor(owner,"ACCOUNTANT");
        mvc.perform(patch(path).header("Authorization",finance).contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"\"}"))
                .andExpect(status().isBadRequest());
        mvc.perform(patch(path).header("Authorization",finance).contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Reviewed against bank statement; no balance adjustment\"}"))
                .andExpect(status().isConflict());
        assertNull(jdbc.queryForObject("SELECT resolved_at FROM payos_webhook_events WHERE id=?",Timestamp.class,UUID.fromString(id)));
        assertEquals(0,journals());assertEquals(0,paymentStatus().path("paidAmount").asLong());
        assertEquals("PENDING",jdbc.queryForObject("SELECT status FROM payments WHERE id=?",String.class,current().paymentId()));
    }

    @Test void additionalTransferStaysInReviewUntilFinanciallyResolved() throws Exception {
        start(hold.getDepositAmount());hook(event(current(),"FIRST-TRANSFER")).andExpect(status().isOk());
        var extra=event(current(),"EXTRA-TRANSFER");hook(extra).andExpect(status().isOk());hook(extra).andExpect(status().isOk());
        var id=jdbc.queryForObject("SELECT id FROM payos_webhook_events WHERE reservation_id=? AND reference=?",UUID.class,hold.getReservationId(),extra.path("reference").asText());
        mvc.perform(patch("/api/v1/payments/payos/review/"+id).header("Authorization",actor(owner,"ACCOUNTANT"))
                .contentType(MediaType.APPLICATION_JSON).content("{\"note\":\"Read bank statement\"}"))
                .andExpect(status().isConflict());
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM payos_webhook_events WHERE id=? AND outcome='REVIEW_REQUIRED' AND resolved_at IS NULL",Integer.class,id));
        assertTrue(links.reviewQueue().stream().anyMatch(r->r.id().equals(id)));assertTrue(links.pendingReviewCount()>0);
        assertEquals(1,paymentCount());assertEquals(1,journals());assertEquals(hold.getDepositAmount(),paymentStatus().path("paidAmount").asLong());
    }

    @Test void commissionDebtUsesPayOsAndARepeatedWebhookRepaysOnlyOnce() throws Exception {
        UUID tenant=debtor();var qr=debt.issue(tenant);assertEquals(30_000L,qr.amount());
        assertEquals(qr.reference(),debt.issue(tenant).reference());assertEquals(1,posts.get());
        var link=links.pendingDebt(tenant).orElseThrow();var data=event(link,"DEBT");
        hook(data).andExpect(status().isOk());hook(data).andExpect(status().isOk());
        assertEquals(0,settlements.balance(tenant).debt());assertEquals(0,settlements.balance(tenant).net());
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM ledger_journals WHERE idempotency_key=?",Integer.class,"COMMISSION_DEBT:"+qr.reference()));
        assertThrows(com.yieldengine.exception.BusinessConflictException.class,()->debt.issue(tenant));
    }

    @Test void commissionDebtMismatchCannotReduceOutstandingFees() throws Exception {
        UUID tenant=debtor();debt.issue(tenant);var data=event(links.pendingDebt(tenant).orElseThrow(),"DEBT-SHORT");data.put("amount",29_000);
        hook(data).andExpect(status().isOk());assertEquals(30_000,settlements.balance(tenant).debt());
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM ledger_journals WHERE tenant_id=? AND idempotency_key LIKE 'COMMISSION_DEBT:%'",Integer.class,tenant));
    }

    @Test void commissionDebtLinkNeedsAuthenticatedProofOfNoCollectionBeforeReplacement() throws Exception {
        UUID tenant=debtor();debt.issue(tenant);var prior=links.pendingDebt(tenant).orElseThrow();
        jdbc.update("UPDATE payos_payment_links SET expires_at=now()-interval '30 seconds' WHERE order_code=?",prior.orderCode());
        remote.get(prior.orderCode()).put("status","PAID").put("amountPaid",prior.amount());
        assertThrows(com.yieldengine.exception.AppException.class,()->debt.issue(tenant));assertEquals(1,posts.get());
        remote.get(prior.orderCode()).put("status","EXPIRED").put("amountPaid",0);
        debt.issue(tenant);assertNotEquals(prior.orderCode(),links.pendingDebt(tenant).orElseThrow().orderCode());
        assertEquals("REJECTED",links.find(prior.orderCode()).orElseThrow().state());assertEquals(2,posts.get());assertEquals(30_000,settlements.balance(tenant).debt());
    }

    private UUID debtor() {
        UUID tenant=UUID.randomUUID();
        jdbc.update("INSERT INTO tenants(id,code,name,status,bank_code,bank_account_number,bank_account_holder,bank_verified) VALUES(?,?,?,'ACTIVE','MB','10000001','FIXTURE',true)",tenant,"DEBT_"+tenant.toString().substring(0,8),"Isolated fee debtor");
        ledger.postBalancedJournal("DEBT_FIXTURE:"+tenant,tenant,null,null,"MANUAL_ADJUSTMENT","Isolated commission debt",List.of(
                new com.yieldengine.record.finance.JournalLeg("VENUE_PAYABLE","ADJUSTMENT","DEBIT",30_000L),
                new com.yieldengine.record.finance.JournalLeg("PLATFORM_COMMISSION_REVENUE","ADJUSTMENT","CREDIT",30_000L)));
        return tenant;
    }

    private org.springframework.test.web.servlet.ResultActions createBalance() throws Exception {
        return mvc.perform(post("/api/v1/payments/balance/" + hold.getReservationId() + "/payos").header("Authorization", token));
    }

    private void expire(long order) {
        jdbc.update("UPDATE payos_payment_links SET expires_at=now()-interval '30 seconds' WHERE order_code=?", order);
        jdbc.update("UPDATE payments SET checkout_qr_expires_at=now()-interval '30 seconds' WHERE id=?", current().paymentId());
    }

    private JsonNode start(long amount) throws Exception {
        MvcResult result = create(amount);
        assertEquals(201, result.getResponse().getStatus(), result.getResponse().getContentAsString());
        return json.readTree(result.getResponse().getContentAsString());
    }
    private MvcResult create(long amount) throws Exception {
        return mvc.perform(post("/api/v1/payments/payos/create").header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON).content(contact(amount))).andReturn();
    }
    private String contact(long amount) throws Exception {
        return json.writeValueAsString(Map.of("reservationId", hold.getReservationId(), "amount", amount,
                "customerName", "Nguyen Van An", "customerPhone", "+84912345678", "customerEmail", email));
    }
    private JsonNode paymentStatus() throws Exception {
        return json.readTree(mvc.perform(get("/api/v1/bookings/" + hold.getReservationId() + "/payment-status")
                .header("Authorization", token)).andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }
    private PayOsPaymentRepository.Link current() {
        Long order = jdbc.queryForObject("SELECT max(order_code) FROM payos_payment_links WHERE reservation_id=?", Long.class, hold.getReservationId());
        return links.find(order).orElseThrow();
    }
    private ObjectNode event(PayOsPaymentRepository.Link link, String reference) {
        var data = json.createObjectNode(); ObjectNode registered = remote.get(link.orderCode());
        data.put("orderCode", link.orderCode()); data.put("amount", link.amount()); data.put("description", link.description());
        data.put("accountNumber", ACCOUNT); data.put("reference", reference + "-" + hold.getReservationId());
        data.put("transactionDateTime", LocalDateTime.now(ZoneId.of("Asia/Ho_Chi_Minh")).format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
        data.put("currency", "VND"); data.put("paymentLinkId", registered.path("paymentLinkId").asText());
        data.put("code", "00"); data.put("desc", "success"); data.put("counterAccountName", "TEST A&B");
        return data;
    }
    private String envelope(JsonNode data) throws Exception {
        return json.writeValueAsString(Map.of("code", "00", "desc", "success", "success", true, "data", data, "signature", codec.sign(data, KEY)));
    }
    private PayOsHttpTransport.Reply signedReply(JsonNode data) throws Exception {
        return new PayOsHttpTransport.Reply(200, envelope(data));
    }
    private org.springframework.test.web.servlet.ResultActions hook(JsonNode data) throws Exception {
        return mvc.perform(post("/api/v1/payments/payos/webhook").contentType(MediaType.APPLICATION_JSON).content(envelope(data)));
    }
    private String actor(UUID id, String role) {
        String key = "fixture-" + UUID.randomUUID(); Instant now = Instant.now();
        actors.put(key, new SessionPrincipal(id, "fixture", List.of(new RoleGrant(role, "PLATFORM", null)), now, now.plusSeconds(3600)));
        return "Bearer " + key;
    }
    private long paymentCount() {
        return jdbc.queryForObject("SELECT count(*) FROM payments p JOIN reservations r ON r.booking_id=p.booking_id WHERE r.id=?", Long.class, hold.getReservationId());
    }
    private long eventCount() {
        return jdbc.queryForObject("SELECT count(*) FROM payos_webhook_events WHERE reservation_id=?", Long.class, hold.getReservationId());
    }
    private long journals() {
        return jdbc.queryForObject("SELECT count(*) FROM ledger_journals WHERE reservation_id=?", Long.class, hold.getReservationId());
    }
    private String outcome(String ref) {
        return jdbc.queryForObject("SELECT outcome FROM payos_webhook_events WHERE reference=?", String.class, ref + "-" + hold.getReservationId());
    }
}
