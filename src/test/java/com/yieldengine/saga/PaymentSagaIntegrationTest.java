package com.yieldengine.saga;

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
        "pricing.payment-saga.enabled=true", "pricing.payment-saga.poll-ms=3600000",
        "elasticsearch.enabled=false", "app.mongodb.enabled=false",
        "management.health.mail.enabled=false", "spring.mail.password=", "spring.mail.username="
})
@ActiveProfiles("test")
@AutoConfigureMockMvc
class PaymentSagaIntegrationTest {
    static final String KEY = "fixture-payos-signing-key-not-a-real-credential";
    static final String ACCOUNT = "10000001";
    static final UUID GROUP = UUID.fromString("a0000000-0000-0000-0000-000000000001");
    static final UUID TENANT = UUID.fromString("00000000-0000-0000-0000-000000000001");
    static final AtomicInteger SLOT = new AtomicInteger();
    @Autowired com.yieldengine.service.saga.PaymentSagaWorker worker;
    @Autowired com.yieldengine.service.saga.PaymentInboxService inbox;
    @Autowired com.yieldengine.repository.saga.PaymentSagaRepository sagas;
    @Autowired com.yieldengine.repository.OutboxEventRepository outboxEvents;
    @Autowired org.springframework.transaction.PlatformTransactionManager manager;
    @Autowired com.yieldengine.service.worker.HoldExpirySweeper sweeper;
    @org.springframework.boot.test.mock.mockito.SpyBean com.yieldengine.service.saga.PaymentReceiptTransactions receiptTransactions;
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
            if("POST".equals(method) && path.endsWith("/cancel")) {
                long order=Long.parseLong(path.split("/")[3]);
                remote.get(order).put("status","CANCELLED");
                return signedReply(remote.get(order));
            }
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
        Instant start = LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(1 + n / 3)
                .atTime(8 + (n % 3)*4, 0).atZone(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();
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

    @RepeatedTest(5) void eightSimultaneousDeliveriesAllocateExactlyOnce() throws Exception {
        start(hold.getDepositAmount());var event=event(current(),"SAGA-RACE");
        var pool=Executors.newFixedThreadPool(8);var gate=new CountDownLatch(1);
        try {
            var tasks=new ArrayList<Future<Integer>>();
            for(int i=0;i<8;i++)tasks.add(pool.submit(()->{gate.await();return hook(event).andReturn().getResponse().getStatus();}));
            gate.countDown();for(var task:tasks)assertEquals(200,task.get(30,TimeUnit.SECONDS));
        } finally {pool.shutdownNow();}
        worker.drain(current().orderCode(),10);
        assertEquals(1,receiptCount());assertEquals(2,journals());
        assertEquals("CONFIRMED",rentalStatus());assertEquals("BOOKING_CONFIRMED",sagaState());
        assertMoney(hold.getDepositAmount(),hold.getDepositAmount(),0);
    }

    @RepeatedTest(3) void missingCourtLockCannotConfirmAnAlreadyPaidRental() throws Exception {
        start(hold.getDepositAmount());jdbc.update("DELETE FROM unit_time_locks WHERE reservation_id=?",hold.getReservationId());
        hook(event(current(),"MISSING-LOCK")).andExpect(status().isOk());
        assertEquals(1,receiptCount());assertEquals("REFUND_PENDING",sagaState());
        assertEquals("HELD",rentalStatus());assertEquals(1,refundCount());
        assertMoney(hold.getDepositAmount(),0,hold.getDepositAmount());
        assertNull(jdbc.queryForObject("SELECT qr_jti FROM reservations WHERE id=?",UUID.class,hold.getReservationId()));
    }

    @RepeatedTest(3) void aMissingHeldCounterRollsBackAllocationBeforeRefunding() throws Exception {
        start(hold.getDepositAmount());
        jdbc.update("UPDATE slot_inventory SET held_count=0 WHERE group_id=? AND slot_start=?",GROUP,Timestamp.from(hold.getSlotStart()));
        hook(event(current(),"MISSING-COUNTER")).andExpect(status().isOk());
        assertEquals("REFUND_PENDING",sagaState());assertEquals("HELD",rentalStatus());assertEquals(1,refundCount());
        assertEquals("HOLD",jdbc.queryForObject("SELECT kind FROM unit_time_locks WHERE reservation_id=?",String.class,hold.getReservationId()));
        assertMoney(hold.getDepositAmount(),0,hold.getDepositAmount());
    }

    @RepeatedTest(3) void finalizerFailureCannotRollBackDurableReceiptAndCanResume() throws Exception {
        start(hold.getDepositAmount());
        doThrow(new org.springframework.dao.TransientDataAccessResourceException("Injected after receipt commit"))
                .when(receiptTransactions).finalizeReceipt(anyLong(),any(UUID.class));
        hook(event(current(),"CRASH")).andExpect(status().isOk());
        assertEquals(1,receiptCount());assertEquals("PAID_FINALIZING",sagaState());assertEquals("HELD",rentalStatus());
        assertMoney(hold.getDepositAmount(),0,0);
        doCallRealMethod().when(receiptTransactions).finalizeReceipt(anyLong(),any(UUID.class));
        jdbc.update("UPDATE payment_saga_commands SET next_attempt_at=clock_timestamp() WHERE order_code=? AND state='READY'",current().orderCode());
        worker.drain(current().orderCode(),10);
        assertEquals("CONFIRMED",rentalStatus());assertEquals(1,receiptCount());assertMoney(hold.getDepositAmount(),hold.getDepositAmount(),0);
    }

    /** The QA runner invokes this factory twice in separate JVMs against the same disposable DB. */
    @TestFactory java.util.stream.Stream<DynamicTest> processRestart() {
        String phase=System.getProperty("arena.saga.crash.phase", "");
        if(phase.isEmpty()) return java.util.stream.Stream.empty();
        return java.util.stream.Stream.of(DynamicTest.dynamicTest("durable receipt survives JVM halt: "+phase,()->{
            var checkpoint=java.nio.file.Path.of(System.getProperty("arena.saga.crash.checkpoint"));
            if("prepare".equals(phase)) {
                start(hold.getDepositAmount());
                doAnswer(call->{
                    assertEquals(1,receiptCount());
                    assertEquals("PAID_FINALIZING",sagaState());
                    java.nio.file.Files.writeString(checkpoint,json.writeValueAsString(Map.of(
                            "reservation",hold.getReservationId(),"order",current().orderCode(),"amount",hold.getDepositAmount())));
                    Runtime.getRuntime().halt(74);
                    throw new AssertionError("JVM halt returned");
                }).when(receiptTransactions).finalizeReceipt(anyLong(),any(UUID.class));
                hook(event(current(),"JVM-HALT"));
                fail("Expected the first JVM to halt before acknowledging the webhook");
            } else {
                assertEquals("resume",phase);
                JsonNode saved=json.readTree(java.nio.file.Files.readString(checkpoint));
                long order=saved.path("order").asLong(),amount=saved.path("amount").asLong();
                UUID reservation=UUID.fromString(saved.path("reservation").asText());
                assertEquals("HELD",jdbc.queryForObject("SELECT status FROM reservations WHERE id=?",String.class,reservation));
                assertEquals(1L,jdbc.queryForObject("SELECT count(*) FROM payment_collection_receipts WHERE order_code=?",Long.class,order));
                assertEquals("RUNNING",jdbc.queryForObject("SELECT state FROM payment_saga_commands WHERE order_code=? AND kind='FINALIZE'",String.class,order));
                // Advance the persisted lease deadline instead of waiting 45 seconds in a test.
                jdbc.update("UPDATE payment_saga_commands SET lease_until=clock_timestamp()-interval '1 second' WHERE order_code=? AND state='RUNNING'",order);
                worker.drain(order,10);
                assertEquals("CONFIRMED",jdbc.queryForObject("SELECT status FROM reservations WHERE id=?",String.class,reservation));
                assertEquals("BOOKING_CONFIRMED",jdbc.queryForObject("SELECT state FROM payment_sagas WHERE order_code=?",String.class,order));
                assertEquals(amount,jdbc.queryForObject("SELECT sum(amount) FROM payment_collection_receipts WHERE order_code=? AND disposition='ALLOCATED'",Long.class,order));
                assertEquals(2L,jdbc.queryForObject("SELECT count(*) FROM ledger_journals WHERE reservation_id=?",Long.class,reservation));
                assertEquals(1L,jdbc.queryForObject("SELECT count(*) FROM unit_time_locks WHERE reservation_id=? AND kind='BOOKING'",Long.class,reservation));
                assertTrue(ledger.reconcile(TENANT,null,null).doubleEntryBalanced());
            }
        }));
    }

    @Test void expiredWorkerCannotAcknowledgeACommandOwnedByAnotherWorker() {
        var tx=new org.springframework.transaction.support.TransactionTemplate(manager);
        // Use an actual enrollment/command instead of manufacturing a lease in memory.
        AuthContext.set(new SessionPrincipal(owner,"fixture",List.of(new RoleGrant("USER","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(600)),"fixture");
        var request=new com.yieldengine.record.ops.CreateQrPaymentRequest(hold.getReservationId(),hold.getDepositAmount(),"Nguyen Van An","+84912345678",email,false,null,null,null);
        // Preparation must use the Spring proxy so the command is committed before it is claimed.
        var proxy=(com.yieldengine.service.payos.PayOsPaymentTransactions)org.springframework.test.util.ReflectionTestUtils.getField(worker,"payments");
        var link=proxy.prepare(request,owner);
        var first=tx.execute(s->sagas.claim(link.orderCode()).orElseThrow());
        jdbc.update("UPDATE payment_saga_commands SET lease_until=clock_timestamp()-interval '1 second' WHERE id=?",first.id());
        var second=tx.execute(s->sagas.claim(link.orderCode()).orElseThrow());
        assertNotEquals(first.token(),second.token());assertFalse(Boolean.TRUE.equals(tx.execute(s->sagas.lockLease(first))));
        tx.executeWithoutResult(s->sagas.done(first));
        assertEquals("RUNNING",jdbc.queryForObject("SELECT state FROM payment_saga_commands WHERE id=?",String.class,first.id()));
    }

    @Test void expiredOutboxLeaseCannotAcknowledgeTheReclaimedEvent() {
        var event=outboxEvents.save(com.yieldengine.entity.OutboxEvent.ofBookingQrEmailRequested(
                TENANT,UUID.randomUUID(),"fixture@example.test","Fixture"));
        UUID stale=UUID.randomUUID(),current=UUID.randomUUID();
        jdbc.update("UPDATE outbox_events SET lease_token=?,next_attempt_at=clock_timestamp()+interval '30 seconds' WHERE id=?",stale,event.getId());
        assertTrue(outboxEvents.lockByLease(event.getId(),stale).isPresent());
        jdbc.update("UPDATE outbox_events SET lease_token=?,next_attempt_at=clock_timestamp()+interval '30 seconds' WHERE id=?",current,event.getId());
        assertTrue(outboxEvents.lockByLease(event.getId(),stale).isEmpty());
        assertTrue(outboxEvents.lockByLease(event.getId(),current).isPresent());
    }

    @Test void changedReferenceReplayAndForgedSignatureCannotChangeMoney() throws Exception {
        start(hold.getDepositAmount());var e=event(current(),"REPLAY");hook(e).andExpect(status().isOk());
        var changed=e.deepCopy();changed.put("amount",current().amount()+1);hook(changed).andExpect(status().isConflict());
        mvc.perform(post("/api/v1/payments/payos/webhook").contentType("application/json").content(envelope(e).replace(KEY,"wrong").replace("\"signature\":\"","\"signature\":\"0")))
                .andExpect(status().isBadRequest());
        assertEquals(1,receiptCount());assertMoney(hold.getDepositAmount(),hold.getDepositAmount(),0);
    }

    @ParameterizedTest @ValueSource(longs={0,-1}) void signedZeroOrNegativeTransferAmountIsRejectedBeforeTheInboxOrLedger(long amount) throws Exception {
        start(hold.getDepositAmount());var event=event(current(),"INVALID-AMOUNT-"+amount);event.put("amount",amount);
        hook(event).andExpect(status().isBadRequest());
        assertEquals("AWAITING_PAYMENT",sagaState());assertEquals(0,eventCount());
        assertEquals(0,receiptCount());assertMoney(0,0,0);assertEquals(0,refundCount());
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM payment_saga_commands WHERE order_code=? AND kind='VERIFY' AND state IN ('READY','RUNNING')",Integer.class,current().orderCode()));
    }

    @ParameterizedTest @ValueSource(strings={"future","before-link"}) void signedButImplausibleBankTimestampCannotCreateAReceipt(String offset) throws Exception {
        start(hold.getDepositAmount());var link=current();var event=event(link,"INVALID-BANK-TIME-"+offset);
        Instant invalid=offset.equals("future")?Instant.now().plusSeconds(600):link.createdAt().minusSeconds(30);
        event.put("transactionDateTime",LocalDateTime.ofInstant(invalid,ZoneId.of("Asia/Ho_Chi_Minh"))
                .format(DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
        hook(event).andExpect(status().isOk());
        assertEquals("MANUAL_REVIEW",sagaState());assertEquals(0,receiptCount());assertMoney(0,0,0);
        assertEquals("INVALID_BANK_TIME",jdbc.queryForObject("SELECT reason FROM payos_webhook_events WHERE reference=?",String.class,
                "INVALID-BANK-TIME-"+offset+"-"+hold.getReservationId()));
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM payment_saga_commands WHERE order_code=? AND kind='VERIFY' AND state IN ('READY','RUNNING')",Integer.class,link.orderCode()));
    }

    @Test void anAdditionalTransferCreatesItsOwnRefundWithoutCancellingTheBooking() throws Exception {
        start(hold.getDepositAmount());hook(event(current(),"FIRST")).andExpect(status().isOk());
        hook(event(current(),"SECOND")).andExpect(status().isOk());
        assertEquals("CONFIRMED",rentalStatus());assertEquals(2,receiptCount());assertEquals(1,refundCount());
        assertMoney(hold.getDepositAmount()*2,hold.getDepositAmount(),hold.getDepositAmount());
    }

    @Test void wrongAmountIsRetainedAndCannotCreateAnotherChargeAttempt() throws Exception {
        start(hold.getDepositAmount());var e=event(current(),"WRONG-AMOUNT");e.put("amount",current().amount()-1);
        hook(e).andExpect(status().isOk());assertEquals("REFUND_PENDING",sagaState());assertEquals(1,refundCount());
        assertEquals(409,create(hold.getDepositAmount()).getResponse().getStatus());assertMoney(current().amount()-1,0,current().amount()-1);
    }

    @Test void statusEnforcesOwnerAndGetDoesNotCallTheBank() throws Exception {
        start(hold.getDepositAmount());int before=gets.get();
        mvc.perform(get("/api/v1/payments/saga/"+hold.getReservationId()).header("Authorization",token))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control",org.hamcrest.Matchers.containsString("no-store")));
        mvc.perform(get("/api/v1/payments/saga/"+hold.getReservationId()).header("Authorization",actor(UUID.randomUUID(),"USER")))
                .andExpect(status().isForbidden());
        assertEquals(before,gets.get());
    }

    @RepeatedTest(3) void twoFinanceWritersCannotRefundTheSameMoneyTwice() throws Exception {
        start(hold.getDepositAmount());jdbc.update("DELETE FROM unit_time_locks WHERE reservation_id=?",hold.getReservationId());
        hook(event(current(),"REFUND-RACE")).andExpect(status().isOk());
        UUID obligation=jdbc.queryForObject("SELECT refund_obligation_id FROM payment_collection_receipts WHERE reservation_id=?",UUID.class,hold.getReservationId());
        var body=json.writeValueAsString(Map.of("amount",hold.getDepositAmount(),"bankCode","TCB","transferReference","RF-"+UUID.randomUUID(),
                "recipientAccount","190012345678","recipientName","NGUYEN VAN AN","evidenceReference","fixture-bank-proof","evidenceSha256","a".repeat(64),
                "transferredAt",Instant.now().toString(),"reconciliationNote","Isolated finance evidence"));
        String accountant=actor(owner,"ACCOUNTANT");var pool=Executors.newFixedThreadPool(2);var gate=new CountDownLatch(1);
        try {
            var tasks=new ArrayList<Future<Integer>>();
            for(int i=0;i<2;i++)tasks.add(pool.submit(()->{gate.await();return mvc.perform(post("/api/v1/finance/refunds/"+obligation+"/receipts")
                    .header("Authorization",accountant).contentType("application/json").content(body)).andReturn().getResponse().getStatus();}));
            gate.countDown();for(var task:tasks)assertEquals(200,task.get(30,TimeUnit.SECONDS));
        } finally {pool.shutdownNow();}
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM customer_refund_receipts WHERE obligation_id=?",Integer.class,obligation));
        assertEquals("REFUNDED",sagaState());assertEquals("REFUNDED",jdbc.queryForObject("SELECT status FROM payments WHERE id=?",String.class,obligation));
        mvc.perform(get("/api/v1/payments/saga/"+hold.getReservationId()).header("Authorization",token)).andExpect(status().isOk())
                .andExpect(jsonPath("$.refundDue").value(0)).andExpect(jsonPath("$.refundedAmount").value(hold.getDepositAmount()));
        assertTrue(ledger.reconcile(TENANT,null,null).doubleEntryBalanced());
    }

    @Test void lookupRecoversAReceivedTransferWhenNoWebhookWasDelivered() throws Exception {
        start(hold.getDepositAmount());var link=current();var e=event(link,"LOOKUP");
        var transfer=json.createObjectNode();transfer.put("reference",e.path("reference").asText());transfer.put("amount",link.amount());
        transfer.put("accountNumber",ACCOUNT);transfer.put("transactionDateTime",e.path("transactionDateTime").asText());
        remoteTransactions.put(link.orderCode(),List.of(transfer));remote.get(link.orderCode()).put("amountPaid",link.amount()).put("status","PAID");
        var tx=new org.springframework.transaction.support.TransactionTemplate(manager);
        tx.executeWithoutResult(s->sagas.enqueue(link.orderCode(),null,"RECONCILE","TEST_LOOKUP:"+link.orderCode()));
        worker.drain(link.orderCode(),10);assertEquals("CONFIRMED",rentalStatus());assertEquals(1,receiptCount());
        hook(e).andExpect(status().isOk());assertEquals(1,receiptCount());assertMoney(link.amount(),link.amount(),0);
    }

    @Test void latePaymentAfterReleaseCannotTakeAnotherRentersCourt() throws Exception {
        start(hold.getDepositAmount());var link=current();
        jdbc.update("UPDATE reservations SET status='EXPIRED',hold_expires_at=clock_timestamp()-interval '30 minutes' WHERE id=?",hold.getReservationId());
        jdbc.update("UPDATE unit_time_locks SET reservation_id=?,kind='BOOKING',expires_at=NULL WHERE reservation_id=?",UUID.randomUUID(),hold.getReservationId());
        jdbc.update("UPDATE slot_inventory SET held_count=GREATEST(0,held_count-1),confirmed_count=confirmed_count+1 WHERE group_id=? AND slot_start=?",GROUP,Timestamp.from(hold.getSlotStart()));
        int before=jdbc.queryForObject("SELECT confirmed_count FROM slot_inventory WHERE group_id=? AND slot_start=?",Integer.class,GROUP,Timestamp.from(hold.getSlotStart()));
        hook(event(link,"LATE")).andExpect(status().isOk());assertEquals("EXPIRED",rentalStatus());assertEquals("REFUND_PENDING",sagaState());
        assertEquals(before,jdbc.queryForObject("SELECT confirmed_count FROM slot_inventory WHERE group_id=? AND slot_start=?",Integer.class,GROUP,Timestamp.from(hold.getSlotStart())));
        assertMoney(link.amount(),0,link.amount());
    }

    @Test void signedPaymentAfterRemoteExpiryCreatesAnEvidencedRefundObligation() throws Exception {
        start(hold.getDepositAmount());expire(current().orderCode());hook(event(current(),"PAID-AFTER-EXPIRY")).andExpect(status().isOk());
        assertEquals("REFUND_PENDING",sagaState());assertEquals(1,receiptCount());assertMoney(hold.getDepositAmount(),0,hold.getDepositAmount());
    }

    @Test void wrongAccountIsQuarantinedWithoutPretendingMoneyWasCollected() throws Exception {
        start(hold.getDepositAmount());var e=event(current(),"WRONG-ACCOUNT");e.put("accountNumber","9999999999");
        hook(e).andExpect(status().isOk());assertEquals("MANUAL_REVIEW",sagaState());assertEquals(0,receiptCount());assertEquals(0,journals());
        assertEquals(409,create(hold.getDepositAmount()).getResponse().getStatus());
    }

    @Test void receiptAmountAndIdentityCannotBeEditedOrDeleted() throws Exception {
        start(hold.getDepositAmount());hook(event(current(),"IMMUTABLE")).andExpect(status().isOk());
        assertThrows(org.springframework.dao.DataAccessException.class,()->jdbc.update("UPDATE payment_collection_receipts SET amount=amount+1 WHERE reservation_id=?",hold.getReservationId()));
        assertThrows(org.springframework.dao.DataAccessException.class,()->jdbc.update("DELETE FROM payment_collection_receipts WHERE reservation_id=?",hold.getReservationId()));
        assertEquals(1,receiptCount());
    }

    @Test void lossOfContactProofRetainsReceiptAndNeverIssuesATicket() throws Exception {
        start(hold.getDepositAmount());jdbc.update("UPDATE users SET phone_verified_at=NULL WHERE id=?",owner);
        hook(event(current(),"CONTACT-CHANGED")).andExpect(status().isOk());
        assertEquals(1,receiptCount());assertEquals("HELD",rentalStatus());assertEquals("PAID_FINALIZING",sagaState());
        assertNull(jdbc.queryForObject("SELECT qr_jti FROM reservations WHERE id=?",UUID.class,hold.getReservationId()));
        assertMoney(hold.getDepositAmount(),0,0);
    }

    @Test void cancellationOfAnOpenAttemptIsQueuedAndDirectReleaseIsBlocked() throws Exception {
        start(hold.getDepositAmount());
        mvc.perform(post("/api/v1/payments/saga/"+hold.getReservationId()+"/cancel").header("Authorization",token)).andExpect(status().isAccepted());
        assertEquals("CANCEL_REQUESTED",sagaState());
        assertThrows(com.yieldengine.exception.BusinessConflictException.class,()->bookings.cancelReservation(hold.getReservationId()));
        assertEquals("HELD",rentalStatus());
    }

    @Test void missingCreateReplyAndRestartReuseTheOriginalNumericOrder() throws Exception {
        timeout.set(true);assertEquals(503,create(hold.getDepositAmount()).getResponse().getStatus());var prior=current();
        assertEquals("PAYMENT_UNKNOWN",sagaState());assertEquals(1,posts.get());
        jdbc.update("UPDATE payment_saga_commands SET next_attempt_at=clock_timestamp() WHERE order_code=? AND state='READY'",prior.orderCode());
        worker.drain(prior.orderCode(),5);assertEquals(prior.orderCode(),current().orderCode());assertEquals(1,posts.get());
        assertEquals("AWAITING_PAYMENT",sagaState());
    }

    @Test void remoteCancellationIsReconciledBeforeReleasingTheHold() throws Exception {
        start(hold.getDepositAmount());long order=current().orderCode();
        mvc.perform(post("/api/v1/payments/saga/"+hold.getReservationId()+"/cancel").header("Authorization",token)).andExpect(status().isAccepted());
        worker.drain(order,6);
        assertEquals("CANCELLED_UNPAID",sagaState());assertEquals(0,receiptCount());
        mvc.perform(post("/api/v1/payments/saga/"+hold.getReservationId()+"/cancel").header("Authorization",token)).andExpect(status().isAccepted());
        bookings.cancelReservation(hold.getReservationId());assertEquals("CANCELLED",rentalStatus());
        // An authenticated delayed transfer to the old QR still creates a refund, never a new ticket.
        hook(event(current(),"AFTER-CANCEL")).andExpect(status().isOk());
        assertEquals("CANCELLED",rentalStatus());assertEquals("REFUND_PENDING",sagaState());
        assertMoney(hold.getDepositAmount(),0,hold.getDepositAmount());
    }

    @Test void expiredUnpaidBalanceCanBeReplacedButAnUnprocessedInboxPreventsReplacement() throws Exception {
        start(hold.getDepositAmount());hook(event(current(),"DEPOSIT")).andExpect(status().isOk());
        createBalance().andExpect(status().isOk());var prior=current();
        expire(prior.orderCode());remote.get(prior.orderCode()).put("status","EXPIRED");
        createBalance().andExpect(status().isOk());assertNotEquals(prior.orderCode(),current().orderCode());
        assertEquals("EXPIRED_UNPAID",jdbc.queryForObject("SELECT state FROM payment_sagas WHERE order_code=?",String.class,prior.orderCode()));
        var live=current();var pending=event(live,"DURABLE-INBOX");
        inbox.persist(pending,codec.digest(pending),com.yieldengine.service.saga.PaymentSagaWorker.bankTime(pending.path("transactionDateTime").asText()));
        expire(live.orderCode());remote.get(live.orderCode()).put("status","EXPIRED");
        createBalance().andExpect(status().isServiceUnavailable());assertEquals(live.orderCode(),current().orderCode());
        worker.drain(live.orderCode(),6);assertEquals(1L,jdbc.queryForObject("SELECT count(*) FROM payment_collection_receipts WHERE order_code=?",Long.class,live.orderCode()));
    }

    @Test void paidLookupWithoutTransactionsRequiresReviewAndCannotOfferANewCharge() throws Exception {
        start(hold.getDepositAmount());long order=current().orderCode();
        remote.get(order).put("amountPaid",current().amount()).put("status","PAID");
        var tx=new org.springframework.transaction.support.TransactionTemplate(manager);
        tx.executeWithoutResult(s->sagas.enqueue(order,null,"RECONCILE","MISSING-TX:"+order));worker.drain(order,5);
        assertEquals("MANUAL_REVIEW",sagaState());assertEquals(0,receiptCount());
        JsonNode status=paymentStatus();assertEquals("MANUAL_REVIEW",status.path("saga").path("state").asText());
        assertTrue(status.path("qrPayload").isNull() || status.path("qrPayload").isMissingNode());
        assertEquals(409,create(hold.getDepositAmount()).getResponse().getStatus());
    }

    @Test void aSignedLookupForAnotherLinkCannotCloseTheCurrentAttempt() throws Exception {
        start(hold.getDepositAmount());long order=current().orderCode();
        remote.get(order).put("paymentLinkId","ffffffffffffffffffffffffffffffff").put("status","EXPIRED");
        var tx=new org.springframework.transaction.support.TransactionTemplate(manager);
        tx.executeWithoutResult(s->sagas.enqueue(order,null,"RECONCILE","WRONG-LINK:"+order));worker.drain(order,1);
        assertEquals("AWAITING_PAYMENT",sagaState());assertEquals("PENDING",jdbc.queryForObject("SELECT status FROM payments WHERE id=?",String.class,current().paymentId()));
        assertEquals(1L,jdbc.queryForObject("SELECT count(*) FROM payment_saga_commands WHERE order_code=? AND kind='RECONCILE' AND state='READY'",Long.class,order));
    }

    @Test void eightFailuresStopAutomaticRetryAndOnlyFinanceCanResumeTheCommand() throws Exception {
        start(hold.getDepositAmount());
        doThrow(new org.springframework.dao.TransientDataAccessResourceException("Injected recurring failure"))
                .when(receiptTransactions).finalizeReceipt(anyLong(),any(UUID.class));
        hook(event(current(),"RETRY-LIMIT")).andExpect(status().isOk());long order=current().orderCode();
        for(int i=1;i<8;i++) {
            jdbc.update("UPDATE payment_saga_commands SET next_attempt_at=clock_timestamp() WHERE order_code=? AND kind='FINALIZE'",order);
            worker.drain(order,1);
        }
        assertEquals("MANUAL_REVIEW",sagaState());assertEquals(1,receiptCount());
        assertEquals("REVIEW_REQUIRED",outcome("RETRY-LIMIT"));
        assertTrue(links.reviewQueue().stream().anyMatch(item->item.orderCode()==order && "RETRY_EXHAUSTED".equals(item.reason())));
        assertEquals(8,jdbc.queryForObject("SELECT attempts FROM payment_saga_commands WHERE order_code=? AND kind='FINALIZE'",Integer.class,order));
        UUID saga=jdbc.queryForObject("SELECT id FROM payment_sagas WHERE order_code=?",UUID.class,order);
        String path="/api/v1/finance/payment-sagas/"+saga+"/retry";
        mvc.perform(post(path).header("Authorization",token).contentType("application/json").content("{\"note\":\"Checked durable receipt\"}")).andExpect(status().isForbidden());
        mvc.perform(post(path).header("Authorization",actor(owner,"ACCOUNTANT")).contentType("application/json").content("{\"note\":\"Checked durable receipt\"}")).andExpect(status().isAccepted());
        doCallRealMethod().when(receiptTransactions).finalizeReceipt(anyLong(),any(UUID.class));worker.drain(order,4);
        assertEquals("CONFIRMED",rentalStatus());assertEquals("BOOKING_CONFIRMED",sagaState());
        assertMoney(hold.getDepositAmount(),hold.getDepositAmount(),0);
    }

    @Test void recentlyVerifiedFundsTemporarilyProtectTheHoldFromExpiry() throws Exception {
        start(hold.getDepositAmount());
        doThrow(new org.springframework.dao.TransientDataAccessResourceException("Pause finalizer"))
                .when(receiptTransactions).finalizeReceipt(anyLong(),any(UUID.class));
        hook(event(current(),"SWEEPER-GRACE")).andExpect(status().isOk());
        jdbc.update("UPDATE reservations SET hold_expires_at=clock_timestamp()-interval '1 second' WHERE id=?",hold.getReservationId());
        // Retain the original paid-before-expiry condition while making the hold eligible for the sweeper.
        jdbc.update("UPDATE reservations SET hold_expires_at=(SELECT bank_time+interval '1 millisecond' FROM payment_collection_receipts WHERE order_code=?) WHERE id=?",current().orderCode(),hold.getReservationId());
        sweeper.sweepExpiredHolds();assertEquals("HELD",rentalStatus());
        doCallRealMethod().when(receiptTransactions).finalizeReceipt(anyLong(),any(UUID.class));
        jdbc.update("UPDATE payment_saga_commands SET next_attempt_at=clock_timestamp() WHERE order_code=?",current().orderCode());
        worker.drain(current().orderCode(),5);assertEquals("CONFIRMED",rentalStatus());
    }

    @RepeatedTest(3) void aFailureInTheMiddleOfThreeSlotsCannotPartiallyConfirm() throws Exception {
        bookings.cancelReservation(hold.getReservationId());
        for(int i=1;i<3;i++) {
            Instant at=hold.getSlotStart().plusSeconds(i*3600L);
            jdbc.update("INSERT INTO time_slots(group_id,slot_start,tenant_id,slot_end,total_capacity,status) VALUES(?,?,?,?,4,'OPEN') ON CONFLICT DO NOTHING",GROUP,Timestamp.from(at),TENANT,Timestamp.from(at.plusSeconds(3600)));
            jdbc.update("INSERT INTO slot_inventory(group_id,slot_start,tenant_id,held_count,confirmed_count,total_capacity) VALUES(?,?,?,0,0,4) ON CONFLICT DO NOTHING",GROUP,Timestamp.from(at),TENANT);
        }
        var quote=pricing.getPriceQuote(GROUP,hold.getSlotStart(),owner.toString(),3);
        hold=bookings.holdSlot(HoldSlotRequest.builder().groupId(GROUP).slotStart(hold.getSlotStart()).durationSlots(3).userId(owner.toString())
                .priceLockToken(quote.getPriceLockToken()).build(),"three-slot-"+UUID.randomUUID());
        start(hold.getDepositAmount());
        var before=jdbc.queryForList("SELECT confirmed_count FROM slot_inventory WHERE group_id=? AND slot_start>=? AND slot_start<? ORDER BY slot_start",Integer.class,GROUP,Timestamp.from(hold.getSlotStart()),Timestamp.from(hold.getSlotEnd()));
        jdbc.update("UPDATE slot_inventory SET held_count=0 WHERE group_id=? AND slot_start=?",GROUP,Timestamp.from(hold.getSlotStart().plusSeconds(3600)));
        hook(event(current(),"MIDDLE-SLOT")).andExpect(status().isOk());
        assertEquals("HELD",rentalStatus());assertEquals("REFUND_PENDING",sagaState());
        assertEquals(before,jdbc.queryForList("SELECT confirmed_count FROM slot_inventory WHERE group_id=? AND slot_start>=? AND slot_start<? ORDER BY slot_start",Integer.class,GROUP,Timestamp.from(hold.getSlotStart()),Timestamp.from(hold.getSlotEnd())));
        assertEquals("HOLD",jdbc.queryForObject("SELECT kind FROM unit_time_locks WHERE reservation_id=?",String.class,hold.getReservationId()));
        assertMoney(hold.getDepositAmount(),0,hold.getDepositAmount());
    }

    @RepeatedTest(5) void sweeperAndCallbackRaceNeverLoseMoneyOrOverbook() throws Exception {
        start(hold.getDepositAmount());
        jdbc.update("UPDATE reservations SET hold_expires_at=clock_timestamp()-interval '1 second' WHERE id=?",hold.getReservationId());
        jdbc.update("UPDATE unit_time_locks SET expires_at=clock_timestamp()-interval '1 second' WHERE reservation_id=?",hold.getReservationId());
        var pool=Executors.newFixedThreadPool(2);var gate=new CountDownLatch(1);var event=event(current(),"SWEEP-RACE");
        try {
            Future<Integer> callback=pool.submit(()->{gate.await();return hook(event).andReturn().getResponse().getStatus();});
            Future<Integer> sweep=pool.submit(()->{gate.await();return sweeper.sweepExpiredHolds();});
            gate.countDown();assertEquals(200,callback.get(30,TimeUnit.SECONDS));sweep.get(30,TimeUnit.SECONDS);
        } finally {pool.shutdownNow();}
        worker.drain(current().orderCode(),10);assertEquals(1,receiptCount());
        assertTrue(Set.of("BOOKING_CONFIRMED","REFUND_PENDING").contains(sagaState()));
        long allocated="BOOKING_CONFIRMED".equals(sagaState())?hold.getDepositAmount():0;
        assertMoney(hold.getDepositAmount(),allocated,hold.getDepositAmount()-allocated);
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM slot_inventory WHERE held_count<0 OR confirmed_count<0 OR held_count+confirmed_count>total_capacity",Integer.class));
    }

    @Test void callbackBeforeTheCreateResponseCannotBeOverwrittenByTheLateCreateWorker() throws Exception {
        created=new CountDownLatch(1);release=new CountDownLatch(1);var pool=Executors.newFixedThreadPool(2);
        try {
            var create=pool.submit(()->create(hold.getDepositAmount()).getResponse().getStatus());
            assertTrue(created.await(10,TimeUnit.SECONDS));var link=current();var event=event(link,"EARLY-CALLBACK");
            var transfer=json.createObjectNode();transfer.put("reference",event.path("reference").asText());transfer.put("amount",link.amount());transfer.put("accountNumber",ACCOUNT);
            remoteTransactions.put(link.orderCode(),List.of(transfer));
            hook(event).andExpect(status().isOk());assertEquals("BOOKING_CONFIRMED",sagaState());
            release.countDown();assertEquals(201,create.get(30,TimeUnit.SECONDS));
            assertEquals("BOOKING_CONFIRMED",sagaState());assertEquals(1,posts.get());assertEquals(1,receiptCount());
        } finally {release.countDown();pool.shutdownNow();}
    }

    @Test void balanceCollectionRetainsConfirmedCourtAndDoesNotDebitCashTwice() throws Exception {
        start(hold.getDepositAmount());hook(event(current(),"DEPOSIT")).andExpect(status().isOk());
        mvc.perform(post("/api/v1/payments/balance/"+hold.getReservationId()+"/payos").header("Authorization",token)).andExpect(status().isOk());
        var balance=current();hook(event(balance,"BALANCE")).andExpect(status().isOk());
        assertEquals("CONFIRMED",rentalStatus());assertEquals(2,receiptCount());assertMoney(hold.getLockedPrice(),hold.getLockedPrice(),0);
        assertEquals(0,paymentStatus().path("remainingAtVenue").asLong());
    }

    @Test void debtCollectionUsesDurableReceiptAndRemainsIdempotent() throws Exception {
        UUID tenant=debtor();debt.issue(tenant);var link=links.pendingDebt(tenant).orElseThrow();
        var event=event(link,"DEBT");hook(event).andExpect(status().isOk());hook(event).andExpect(status().isOk());
        assertEquals(0,settlements.balance(tenant).debt());
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM payment_collection_receipts WHERE order_code=?",Integer.class,link.orderCode()));
        assertTrue(ledger.reconcile(tenant,null,null).doubleEntryBalanced());
    }

    private long receiptCount(){return jdbc.queryForObject("SELECT count(*) FROM payment_collection_receipts WHERE reservation_id=?",Long.class,hold.getReservationId());}
    private long refundCount(){return jdbc.queryForObject("SELECT count(*) FROM payment_collection_receipts WHERE reservation_id=? AND refund_obligation_id IS NOT NULL",Long.class,hold.getReservationId());}
    private String sagaState(){return jdbc.queryForObject("SELECT s.state FROM payment_sagas s JOIN payos_payment_links l USING(order_code) WHERE l.reservation_id=? ORDER BY s.created_at DESC LIMIT 1",String.class,hold.getReservationId());}
    private String rentalStatus(){return jdbc.queryForObject("SELECT status FROM reservations WHERE id=?",String.class,hold.getReservationId());}
    private void assertMoney(long received,long allocated,long refund){
        assertEquals(received,jdbc.queryForObject("SELECT COALESCE(sum(amount),0) FROM ledger_entries WHERE reservation_id=? AND account_code='GATEWAY_CLEARING' AND direction='DEBIT'",Long.class,hold.getReservationId()));
        assertEquals(allocated,jdbc.queryForObject("SELECT COALESCE(sum(amount),0) FROM payment_collection_receipts WHERE reservation_id=? AND disposition='ALLOCATED'",Long.class,hold.getReservationId()));
        assertEquals(refund,jdbc.queryForObject("SELECT COALESCE(sum(amount),0) FROM payment_collection_receipts WHERE reservation_id=? AND disposition='REFUND_REQUIRED'",Long.class,hold.getReservationId()));
        assertTrue(ledger.reconcile(TENANT,null,null).doubleEntryBalanced());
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
