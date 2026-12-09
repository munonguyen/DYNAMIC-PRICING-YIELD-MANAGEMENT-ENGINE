package com.yieldengine.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.dto.request.CreateTimeSlotRequest;
import com.yieldengine.dto.request.HoldSlotRequest;
import com.yieldengine.dto.response.HoldSlotResponse;
import com.yieldengine.fixtures.VerifiedContactFixtures;
import com.yieldengine.record.ops.CreateQrPaymentRequest;
import com.yieldengine.record.ops.PaymentWebhookRequest;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.custom.DbClockRepositoryCustom;
import com.yieldengine.security.AuthContext;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.*;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/** Real quote/hold/payment-domain/QR/START/STOP/inventory SQL; a controlled server clock and actors only. */
@SpringBootTest(properties={
        "spring.config.import=optional:file:/tmp/arena-metered-no-env.properties", "payos.enabled=false",
        "elasticsearch.enabled=false", "app.mongodb.enabled=false", "management.health.mail.enabled=false",
        "spring.mail.username=", "spring.mail.password="
})
@ActiveProfiles("test")
@AutoConfigureMockMvc
class MeteredRentalPostgresIntegrationTest {
    static final UUID GROUP=UUID.fromString("a0000000-0000-0000-0000-000000000001");
    static final UUID TENANT=UUID.fromString("00000000-0000-0000-0000-000000000001");
    static final AtomicInteger SLOT=new AtomicInteger();
    static final String ROOT="/api/v1/ops/metered-rentals";
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired InventoryService inventory;
    @Autowired PricingEngineService pricing;
    @Autowired BookingOrchestratorService bookings;
    @Autowired CheckInService checkins;
    @Autowired PriceLockTokenService tokens;
    @MockBean DbClockRepositoryCustom clock;
    @MockBean SessionStorePort sessions;
    @MockBean ContactOtpDeliveryService otp;
    @MockBean JavaMailSender mail;
    final AtomicReference<Instant> now=new AtomicReference<>();
    final Map<String,SessionPrincipal> actors=new ConcurrentHashMap<>();
    UUID owner,staff,secondStaff;
    String ownerToken,staffToken,otherStaffToken,outsiderToken,foreignStaffToken,email,qr;
    Map<String,Object> original;
    HoldSlotResponse hold;
    List<Integer> initialConfirmedCounts;

    @BeforeEach void setup() {
        now.set(Instant.now().truncatedTo(java.time.temporal.ChronoUnit.MILLIS));
        when(clock.now()).thenAnswer(call->now.get());
        when(sessions.findSession(anyString())).thenAnswer(call->Optional.ofNullable(actors.get(call.getArgument(0))));
        original=jdbc.queryForMap("SELECT rental_mode,metered_hourly_rate_vnd,metered_billing_increment_minutes,metered_minimum_billable_minutes,max_duration_hours,deposit_percent,balance_payment_mode,slot_minutes,checkin_mode FROM resource_groups WHERE id=?",GROUP);
        jdbc.update("UPDATE resource_groups SET rental_mode='METERED',metered_hourly_rate_vnd=100000,metered_billing_increment_minutes=15,metered_minimum_billable_minutes=15,max_duration_hours=3,deposit_percent=35,balance_payment_mode='DIRECT_OPTIONAL',slot_minutes=60 WHERE id=?",GROUP);
        owner=user();staff=user();secondStaff=user();email=owner+"@example.test";
        ownerToken=actor(owner,"USER",null);staffToken=actor(staff,"STAFF",TENANT);otherStaffToken=actor(secondStaff,"STAFF",TENANT);
        outsiderToken=actor(user(),"USER",null);foreignStaffToken=actor(user(),"STAFF",UUID.randomUUID());
        VerifiedContactFixtures.profileEmail(jdbc,owner);VerifiedContactFixtures.profilePhone(jdbc,owner);
        int n=SLOT.getAndIncrement();Instant start=LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(1+n/3)
                .atTime(7+(n%3)*4,0).atZone(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();
        for(int i=0;i<3;i++){
            Instant at=start.plusSeconds(i*3600L);
            if(jdbc.queryForObject("SELECT count(*) FROM time_slots WHERE group_id=? AND slot_start=?",Integer.class,GROUP,Timestamp.from(at))==0)
                inventory.createTimeSlot(CreateTimeSlotRequest.builder().groupId(GROUP).slotStart(at)
                        .slotEnd(at.plusSeconds(3600)).totalCapacity(4).contextMultiplier(BigDecimal.ONE).build());
        }
        asOwner();var quote=pricing.getPriceQuote(GROUP,start,owner.toString(),1);
        assertEquals(300_000L,quote.getCurrentPrice());
        hold=bookings.holdSlot(HoldSlotRequest.builder().groupId(GROUP).slotStart(start).userId(owner.toString()).durationSlots(1)
                .priceLockToken(quote.getPriceLockToken()).build(),"metered-"+UUID.randomUUID());
        assertEquals(7,hold.getReservationId().version());
        // Other integration fixtures may already own capacity in these slots. Assert this rental's delta.
        initialConfirmedCounts=rawConfirmedCounts();
        AuthContext.clear();
    }
    @AfterEach void restore(){
        // Every case owns a separate reservation; discard only its transient meter rows so
        // an intentionally unfinished START cannot occupy a unit in the next fixture.
        if(hold!=null){
            jdbc.update("DELETE FROM metered_rental_session_events WHERE session_id IN (SELECT id FROM metered_rental_sessions WHERE reservation_id=?)",hold.getReservationId());
            jdbc.update("DELETE FROM metered_rental_sessions WHERE reservation_id=?",hold.getReservationId());
        }
        if(original!=null)jdbc.update("UPDATE resource_groups SET rental_mode=?,metered_hourly_rate_vnd=?,metered_billing_increment_minutes=?,metered_minimum_billable_minutes=?,max_duration_hours=?,deposit_percent=?,balance_payment_mode=?,slot_minutes=?,checkin_mode=? WHERE id=?",
                original.get("rental_mode"),original.get("metered_hourly_rate_vnd"),original.get("metered_billing_increment_minutes"),original.get("metered_minimum_billable_minutes"),original.get("max_duration_hours"),original.get("deposit_percent"),original.get("balance_payment_mode"),original.get("slot_minutes"),original.get("checkin_mode"),GROUP);
        AuthContext.clear();
    }

    @Test void quoteAndHoldFreezeTheFullCapAndCannotChooseDirectPayment() throws Exception {
        assertEquals(3,hold.getDurationSlots());assertEquals(300_000L,hold.getLockedPrice());assertEquals(hold.getLockedPrice(),hold.getDepositAmount());
        assertEquals("FULL_PREPAY",hold.getBalancePaymentMode());assertEquals(hold.getSlotStart().plusSeconds(10800),hold.getSlotEnd());
        JsonNode snapshot=json.readTree(jdbc.queryForObject("SELECT policy_snapshot::text FROM reservations WHERE id=?",String.class,hold.getReservationId()));
        assertEquals("METERED",snapshot.path("rentalMode").asText());assertEquals(100000,snapshot.path("meteredHourlyRateVnd").asLong());
        var response=mvc.perform(post("/api/v1/bookings/"+hold.getReservationId()+"/confirm-at-venue").header("Authorization",ownerToken)
                .contentType("application/json").content(json.writeValueAsString(contact()))).andReturn().getResponse();
        assertEquals(409,response.getStatus());assertEquals("HELD",reservationStatus());assertEquals(0,paymentCount());
    }

    @Test void confirmedFlagAndAnOldQrCannotReplaceVerifiedCapFunding() throws Exception {
        fund();jdbc.update("UPDATE payments SET gateway_verified_at=NULL,status='PENDING' WHERE booking_id=?",hold.getBookingId());
        now.set(hold.getSlotStart());var result=scan("start",staffToken,"funding-guard",qr);
        assertEquals(409,result.status());assertEquals("METERED_PREPAYMENT_REQUIRED",result.body().path("code").asText());assertEquals(0,sessionCount());assertEquals(0,checkInCount());
    }

    @Test void onlyTheOwnerCanReadAndOnlyCorrectTenantStaffCanStart() throws Exception {
        fund();now.set(hold.getSlotStart());
        assertEquals(200,state(ownerToken).status());assertEquals(403,state(outsiderToken).status());
        assertEquals(403,scan("start",ownerToken,"user-start",qr).status());
        assertEquals(403,scan("start",foreignStaffToken,"foreign-start",qr).status());
        assertEquals(401,mvc.perform(post(ROOT+"/start").contentType("application/json").content(json.writeValueAsString(Map.of("qrToken",qr,"idempotencyKey","anon")))).andReturn().getResponse().getStatus());
        assertEquals(0,sessionCount());
    }

    @Test void revokedQrAndMissingIdempotencyKeyNeverCreateASession() throws Exception {
        fund();now.set(hold.getSlotStart());assertEquals(400,scan("start",staffToken,"",qr).status());
        jdbc.update("UPDATE reservations SET qr_jti=gen_random_uuid() WHERE id=?",hold.getReservationId());
        assertEquals(409,scan("start",staffToken,"revoked",qr).status());assertEquals(0,sessionCount());assertEquals(0,checkInCount());
    }

    @Test void eightIdenticalStartsCreateOneSessionCheckInAndEvent() throws Exception {
        fund();now.set(hold.getSlotStart());var results=concurrent("start",false);
        var ids=new HashSet<String>();for(var r:results){assertEquals(200,r.status());ids.add(r.body().path("sessionId").asText());}
        assertEquals(1,ids.size());assertEquals(1,sessionCount());assertEquals(1,checkInCount());assertEquals(1,eventCount("STARTED"));
    }

    @Test void differentStartKeysOrActorsCannotClaimAnExistingStart() throws Exception {
        fund();now.set(hold.getSlotStart());var results=concurrent("start",true);
        assertEquals(1,results.stream().filter(r->r.status()==200).count());assertEquals(7,results.stream().filter(r->r.status()==409).count());
        String startKey=jdbc.queryForObject("SELECT e.idempotency_key FROM metered_rental_session_events e JOIN metered_rental_sessions s ON s.id=e.session_id WHERE s.reservation_id=? AND e.event_type='STARTED'",String.class,hold.getReservationId());
        assertEquals(409,scan("start",otherStaffToken,startKey,qr).status());assertEquals(1,checkInCount());
    }

    @Test void stopRoundsTheFrozenRateAndOnlyRecordsRefundDue() throws Exception {
        fund();long journals=journals();
        jdbc.update("UPDATE resource_groups SET metered_hourly_rate_vnd=900000,metered_billing_increment_minutes=60,metered_minimum_billable_minutes=60 WHERE id=?",GROUP);
        now.set(hold.getSlotStart());assertEquals(200,scan("start",staffToken,"start-frozen",qr).status());
        now.set(hold.getSlotStart().plusSeconds(31*60));var stopped=scan("stop",staffToken,"stop-frozen",qr);
        assertEquals(200,stopped.status());assertEquals("STOPPED",stopped.body().path("status").asText());
        assertEquals(45,stopped.body().path("billableMinutes").asInt());assertEquals(75000,stopped.body().path("grossRentalAmountVnd").asLong());
        assertEquals(225000,stopped.body().path("refundDueVnd").asLong());assertEquals("PENDING",stopped.body().path("settlementStatus").asText());
        assertEquals(journals,journals());assertEquals(1,paymentCount());
        assertEquals(now.get(),jdbc.queryForObject("SELECT max(upper(period)) FROM unit_time_locks WHERE reservation_id=? AND kind='BOOKING'",Timestamp.class,hold.getReservationId()).toInstant());
        assertEquals(List.of(1,0,0),confirmedCounts());
    }

    @Test void stopAtTheExactStartReleasesEveryFutureLockWithoutDoubleDecrement() throws Exception {
        fund();now.set(hold.getSlotStart());assertEquals(200,scan("start",staffToken,"start-zero",qr).status());
        var first=scan("stop",staffToken,"stop-zero",qr);assertEquals(200,first.status());assertEquals(15,first.body().path("billableMinutes").asInt());
        assertEquals(25000,first.body().path("grossRentalAmountVnd").asLong());assertEquals(275000,first.body().path("refundDueVnd").asLong());
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM unit_time_locks WHERE reservation_id=? AND kind='BOOKING'",Integer.class,hold.getReservationId()));
        assertEquals(List.of(0,0,0),confirmedCounts());
        now.set(hold.getSlotStart().plusSeconds(60));var replay=scan("stop",staffToken,"stop-zero",qr);
        assertEquals(200,replay.status());assertEquals(first.body().path("stoppedAt"),replay.body().path("stoppedAt"));assertEquals(1,eventCount("STOPPED"));assertEquals(List.of(0,0,0),confirmedCounts());
    }

    @Test void concurrentStopsWriteOneFrozenStatementAndReleaseFutureCapacityOnce() throws Exception {
        fund();now.set(hold.getSlotStart());assertEquals(200,scan("start",staffToken,"start-stop-race",qr).status());
        now.set(hold.getSlotStart().plusSeconds(3600));var results=concurrent("stop",false);
        for(var r:results){assertEquals(200,r.status());assertEquals(100000,r.body().path("grossRentalAmountVnd").asLong());assertEquals(200000,r.body().path("refundDueVnd").asLong());}
        assertEquals(1,eventCount("STOPPED"));assertEquals(List.of(1,0,0),confirmedCounts());
        assertEquals(409,scan("stop",staffToken,"different-stop-key",qr).status());
    }

    @Test void serverCapPreventsBillingBeyondTheReservedWindow() throws Exception {
        fund();now.set(hold.getSlotStart());assertEquals(200,scan("start",staffToken,"start-cap",qr).status());
        now.set(hold.getSlotEnd().plusSeconds(60));var result=scan("stop",staffToken,"stop-cap",qr);
        assertEquals(200,result.status());assertEquals(180,result.body().path("billableMinutes").asInt());assertEquals(300000,result.body().path("grossRentalAmountVnd").asLong());
        assertEquals(0,result.body().path("refundDueVnd").asLong());assertEquals(hold.getSlotEnd(),Instant.parse(result.body().path("stoppedAt").asText()));
    }

    @Test void startOutsideTheWindowAndStopBeforeStartDoNotConsumeThePass() throws Exception {
        fund();assertEquals(409,scan("start",staffToken,"too-early",qr).status());
        assertEquals(409,scan("stop",staffToken,"before-start",qr).status());
        now.set(hold.getSlotEnd().minusSeconds(60));assertEquals(409,scan("start",staffToken,"too-late",qr).status());
        assertEquals(0,sessionCount());assertEquals(0,checkInCount());
    }

    @Test void databaseStillRejectsDigitalCheckInsWithoutAStoredQrNonce() {
        for(String method:List.of("QR_SCAN","METERED_START")){
            assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->jdbc.update(
                    "INSERT INTO check_ins(id,tenant_id,reservation_id,slot_start,scanned_by,method) VALUES(gen_random_uuid(),?,?,?,?,?)",
                    TENANT,hold.getReservationId(),Timestamp.from(hold.getSlotStart()),staff,method));
        }
        assertEquals(0,checkInCount());
    }

    @Test void migrationKeepsTheFixedSlotPinCounterFlowWorking() throws Exception {
        jdbc.update("UPDATE resource_groups SET rental_mode='FIXED_SLOT',checkin_mode='PIN_COUNTER',deposit_percent=100,balance_payment_mode='FULL_PREPAY' WHERE id=?",GROUP);
        Instant at=hold.getSlotEnd().plusSeconds(3600);
        if(jdbc.queryForObject("SELECT count(*) FROM time_slots WHERE group_id=? AND slot_start=?",Integer.class,GROUP,Timestamp.from(at))==0)
            inventory.createTimeSlot(CreateTimeSlotRequest.builder().groupId(GROUP).slotStart(at).slotEnd(at.plusSeconds(3600)).totalCapacity(4).contextMultiplier(BigDecimal.ONE).build());
        asOwner();var quote=pricing.getPriceQuote(GROUP,at,owner.toString());
        var fixed=bookings.holdSlot(HoldSlotRequest.builder().groupId(GROUP).slotStart(at).userId(owner.toString()).priceLockToken(quote.getPriceLockToken()).build(),"pin-"+UUID.randomUUID());
        String reference="PY_PIN_"+UUID.randomUUID();
        bookings.beginQrPayment(new CreateQrPaymentRequest(fixed.getReservationId(),fixed.getLockedPrice(),"PIN Fixture","+84912345678",email,false,null,null,null),owner,"PAYOS",reference);
        bookings.processPaymentWebhook(new PaymentWebhookRequest("PAYOS",reference,fixed.getReservationId(),at,fixed.getLockedPrice(),"SUCCESS"));
        var pass=checkins.issueOrGetQrCode(fixed.getReservationId());String pin=tokens.deriveCheckInPin(fixed.getReservationId(),pass.qrJti());AuthContext.clear();
        var body=json.writeValueAsString(Map.of("reservationId",fixed.getReservationId(),"pinCode",pin,"phoneLast4","5678"));
        var response=mvc.perform(post("/api/v1/checkins/verify-pin").header("Authorization",staffToken).contentType("application/json").content(body)).andReturn().getResponse();
        assertEquals(200,response.getStatus());assertEquals("PIN_COUNTER",json.readTree(response.getContentAsString()).path("method").asText());
        assertEquals("PIN_COUNTER",jdbc.queryForObject("SELECT method FROM check_ins WHERE reservation_id=?",String.class,fixed.getReservationId()));
        assertEquals(409,mvc.perform(post("/api/v1/checkins/verify-pin").header("Authorization",staffToken).contentType("application/json").content(body)).andReturn().getResponse().getStatus());
    }

    void fund(){
        asOwner();String reference="PY_METERED_"+UUID.randomUUID();
        bookings.beginQrPayment(new CreateQrPaymentRequest(hold.getReservationId(),hold.getLockedPrice(),"Metered Fixture","+84912345678",email,false,null,null,null),owner,"PAYOS",reference);
        // Trusted in-process bank fixture; payOS HTTP/signature acceptance is covered separately.
        bookings.processPaymentWebhook(new PaymentWebhookRequest("PAYOS",reference,hold.getReservationId(),hold.getSlotStart(),hold.getLockedPrice(),"SUCCESS"));
        qr=checkins.issueOrGetQrCode(hold.getReservationId()).qrToken();AuthContext.clear();
        assertEquals("CONFIRMED",reservationStatus());assertEquals(List.of(1,1,1),confirmedCounts());
    }
    UUID user(){UUID id=UUID.randomUUID();jdbc.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,status) VALUES(?,?,?,'fixture-only','Metered','Fixture','ACTIVE')",id,"mt_"+id.toString().substring(0,8),id+"@example.test");return id;}
    String actor(UUID id,String role,UUID tenant){String key="metered-"+UUID.randomUUID();actors.put(key,new SessionPrincipal(id,"fixture",List.of(new RoleGrant(role,tenant==null?"PLATFORM":"TENANT",tenant)),Instant.now(),Instant.now().plusSeconds(3600)));return "Bearer "+key;}
    void asOwner(){AuthContext.set(actors.get(ownerToken.substring(7)),ownerToken.substring(7));}
    Map<String,Object> contact(){return Map.of("customerName","Metered Fixture","customerPhone","+84912345678","customerEmail",email);}
    Result scan(String action,String token,String key,String value)throws Exception{
        var r=mvc.perform(post(ROOT+"/"+action).header("Authorization",token).contentType("application/json").content(json.writeValueAsString(Map.of("qrToken",value,"idempotencyKey",key)))).andReturn().getResponse();
        JsonNode body=r.getContentAsString().isBlank()?json.createObjectNode():json.readTree(r.getContentAsString());
        return new Result(r.getStatus(),body);
    }
    Result state(String token)throws Exception{var r=mvc.perform(get("/api/v1/metered-rentals/reservations/"+hold.getReservationId()).header("Authorization",token)).andReturn().getResponse();return new Result(r.getStatus(),json.readTree(r.getContentAsString()));}
    List<Result> concurrent(String action,boolean distinct)throws Exception{
        var pool=Executors.newFixedThreadPool(8);var gate=new CountDownLatch(1);var results=new ArrayList<Future<Result>>();
        try{for(int i=0;i<8;i++){final int n=i;results.add(pool.submit(()->{gate.await();return scan(action,staffToken,action+"-race"+(distinct?n:""),qr);}));}gate.countDown();var done=new ArrayList<Result>();for(var f:results)done.add(f.get(30,TimeUnit.SECONDS));return done;}finally{pool.shutdownNow();}
    }
    String reservationStatus(){return jdbc.queryForObject("SELECT status FROM reservations WHERE id=?",String.class,hold.getReservationId());}
    int paymentCount(){return jdbc.queryForObject("SELECT count(*) FROM payments WHERE booking_id=?",Integer.class,hold.getBookingId());}
    int sessionCount(){return jdbc.queryForObject("SELECT count(*) FROM metered_rental_sessions WHERE reservation_id=?",Integer.class,hold.getReservationId());}
    int checkInCount(){return jdbc.queryForObject("SELECT count(*) FROM check_ins WHERE reservation_id=?",Integer.class,hold.getReservationId());}
    int eventCount(String type){return jdbc.queryForObject("SELECT count(*) FROM metered_rental_session_events e JOIN metered_rental_sessions s ON s.id=e.session_id WHERE s.reservation_id=? AND e.event_type=?",Integer.class,hold.getReservationId(),type);}
    long journals(){return jdbc.queryForObject("SELECT count(*) FROM ledger_journals WHERE reservation_id=?",Long.class,hold.getReservationId());}
    List<Integer> rawConfirmedCounts(){return jdbc.queryForList("SELECT confirmed_count FROM slot_inventory WHERE group_id=? AND slot_start>=? AND slot_start<? ORDER BY slot_start",Integer.class,GROUP,Timestamp.from(hold.getSlotStart()),Timestamp.from(hold.getSlotEnd()));}
    List<Integer> confirmedCounts(){
        var actual=rawConfirmedCounts();assertEquals(initialConfirmedCounts.size(),actual.size());
        return java.util.stream.IntStream.range(0,actual.size()).mapToObj(i->actual.get(i)-initialConfirmedCounts.get(i)).toList();
    }
    record Result(int status,JsonNode body){}
}
