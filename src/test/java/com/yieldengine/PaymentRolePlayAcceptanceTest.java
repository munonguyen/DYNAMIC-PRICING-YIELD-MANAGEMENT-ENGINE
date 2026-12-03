package com.yieldengine;

import com.fasterxml.jackson.databind.*;
import com.yieldengine.service.payos.PayOsHttpTransport;
import com.yieldengine.service.payos.PayOsSignature;
import com.yieldengine.repository.PayOsPaymentRepository;
import org.springframework.boot.test.mock.mockito.MockBean;
import static org.mockito.Mockito.*;
import static org.mockito.ArgumentMatchers.*;
import com.yieldengine.dto.request.*;
import com.yieldengine.dto.response.*;
import com.yieldengine.fixtures.VerifiedContactFixtures;
import com.yieldengine.record.auth.*;
import com.yieldengine.record.ops.*;
import com.yieldengine.record.security.*;
import com.yieldengine.security.*;
import com.yieldengine.service.*;

import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.*;
import org.springframework.test.web.servlet.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.math.BigDecimal;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/** Acceptance against real controllers, PostgreSQL transactions and production QR signatures.
 * Only external banks are loopback fixtures. No calls to a public payment system. */
@SpringBootTest(webEnvironment=SpringBootTest.WebEnvironment.RANDOM_PORT, properties={
    "spring.config.import=optional:file:/tmp/arenapulse-roleplay-no-env.properties", "server.address=127.0.0.1",
    "pricing.token.secret-key=RoleplayPriceSecretKeyHMAC256TestingOnlyNeverForProduction!",
    "pricing.token.qr-secret-key=RoleplayQrSecretKeyDistinctHMAC256TestingOnlyNeverForProduction!",
    "payos.enabled=true", "payos.client-id=roleplay-fixture-channel", "payos.api-key=roleplay-fixture-api",
    "payos.checksum-key=roleplay-signing-key-never-for-production", "elasticsearch.enabled=false",
    "spring.mail.host=127.0.0.1", "spring.mail.port=1", "spring.mail.username=", "spring.mail.password="
})
@AutoConfigureMockMvc
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class PaymentRolePlayAcceptanceTest {
    static final UUID TENANT=UUID.fromString("00000000-0000-0000-0000-000000000001");
    static final UUID GROUP=UUID.fromString("a0000000-0000-0000-0000-000000000001");
    static final String PASSWORD="RoleplayFixture123!";
    static final ZoneId VN_ZONE=ZoneId.of("Asia/Ho_Chi_Minh");
    static final List<Map<String,Object>> evidence=new ArrayList<>();
    static final List<Map<String,Object>> checks=new ArrayList<>();
    String currentTest;
    static final String PAYOS_KEY="roleplay-signing-key-never-for-production";
    @MockBean PayOsHttpTransport transport;
    @Autowired PayOsSignature signatures;
    @Autowired PayOsPaymentRepository links;
    static final ObjectMapper BANK_JSON=new ObjectMapper();
    @Autowired ObjectMapper json;
    @Autowired MockMvc mvc;
    @Autowired AuthService auth;
    @Autowired SessionStorePort sessions;
    @Autowired InventoryService inventory;
    @Autowired PricingEngineService pricing;
    @Autowired BookingOrchestratorService bookings;
    @Autowired CheckInService checkins;
    @Autowired CheckoutPaymentService payments;
    @Autowired PriceLockTokenService tokens;
    @Autowired JdbcTemplate jdbc;
    @Autowired FinanceLedgerService ledger;
    @LocalServerPort int port;
    String staffToken;
    UUID staffId;
    static int sequence;

    static String tlv(String k,String v){return k+String.format("%02d",v.length())+v;}
    static String bankQrFixture(long amount,String content){
        String beneficiary=tlv("00","970422")+tlv("01","10000001");
        String merchant=tlv("00","A000000727")+tlv("01",beneficiary)+tlv("02","QRIBFTTA");
        String data="000201010212"+tlv("38",merchant)+tlv("53","704")+tlv("54",""+amount)+tlv("58","VN")+tlv("62",tlv("08",content))+"6304";
        int crc=0xffff;for(byte b:data.getBytes(StandardCharsets.UTF_8)){crc^=(b&255)<<8;for(int i=0;i<8;i++)crc=(crc&0x8000)!=0?(crc<<1)^0x1021:crc<<1;crc&=65535;}
        return data+String.format("%04X",crc);
    }
    @BeforeEach void staff(TestInfo info) throws Exception {
        when(transport.exchange(anyString(), anyString(), nullable(String.class), any())).thenAnswer(call -> {
            assertFalse(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive());
            String method=call.getArgument(0), path=call.getArgument(1);
            if (!"POST".equals(method)) return new PayOsHttpTransport.Reply(503,"{}");
            var request=json.readTree((String)call.getArgument(2));
            long code=request.path("orderCode").asLong();
            var data=json.createObjectNode(); String id=UUID.nameUUIDFromBytes(("roleplay-"+code).getBytes(StandardCharsets.UTF_8)).toString().replace("-","");
            data.put("paymentLinkId",id);data.put("orderCode",code);data.put("amount",request.path("amount").asLong());
            data.put("currency","VND");data.put("bin","970422");data.put("accountNumber","10000001");data.put("accountName","FIXTURE");
            data.put("description",request.path("description").asText());data.put("checkoutUrl","https://pay.payos.vn/web/"+id);
            data.put("qrCode",bankQrFixture(request.path("amount").asLong(),request.path("description").asText()));
            data.put("status","PENDING");
            return new PayOsHttpTransport.Reply(200,signed(data));
        });
        currentTest=info.getTestMethod().orElseThrow().getName();
        var user=register("staff");staffId=user.userId();
        var admin=new SessionPrincipal(staffId,"test-bootstrap",List.of(new RoleGrant("ADMIN","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(3600));
        auth.assignRole(staffId,new AssignRoleRequest("STAFF",TENANT),admin);
        staffToken=auth.login(new LoginRequest(user.username(),PASSWORD)).accessToken();
        jdbc.update("UPDATE tenants SET bank_verified=true,bank_code='VCB',bank_account_number='9990001122',bank_account_holder='VENUE FIXTURE',accepted_payment_providers='[\"PAYOS\"]'::jsonb WHERE id=?",TENANT);
    }
    AuthResponse register(String prefix){
        String n=prefix+"_"+UUID.randomUUID().toString().substring(0,8);
        var u=auth.register(new RegisterRequest(n,n+"@example.test",PASSWORD,"Nguyen","Van An",null));
        VerifiedContactFixtures.activateAccount(jdbc,u.id());VerifiedContactFixtures.profilePhone(jdbc,u.id());return auth.login(new LoginRequest(n,PASSWORD));
    }
    record Rental(AuthResponse user,HoldSlotResponse hold,int percent,String mode){}
    Rental hold(int percent,String mode){
        jdbc.update("UPDATE resource_groups SET base_price=300000,min_price=300000,max_price=300000,deposit_percent=?,balance_payment_mode=?,checkin_mode='QR_STAFF' WHERE id=?",percent,mode,GROUP);
        var user=register("user");as(user.accessToken());
        int slotNo=++sequence;
        LocalDate bookDate=LocalDate.now(VN_ZONE).plusDays(1+(slotNo-1)/8);
        Instant start=bookDate.atTime(7+(slotNo-1)%8,0).atZone(VN_ZONE).toInstant();
        if(jdbc.queryForObject("SELECT count(*) FROM time_slots WHERE group_id=? AND slot_start=?",Integer.class,GROUP,java.sql.Timestamp.from(start))==0){
            inventory.createTimeSlot(CreateTimeSlotRequest.builder().groupId(GROUP).slotStart(start).slotEnd(start.plusSeconds(3600)).totalCapacity(10).contextMultiplier(BigDecimal.ONE).build());
        }
        var quote=pricing.getPriceQuote(GROUP,start,user.userId().toString());
        var h=bookings.holdSlot(HoldSlotRequest.builder().groupId(GROUP).slotStart(start).userId(user.userId().toString()).priceLockToken(quote.getPriceLockToken()).build());
        assertEquals(300000,h.getLockedPrice());assertEquals("HELD",h.getStatus());
        VerifiedContactFixtures.bookingContact(jdbc,h.getBookingId());return new Rental(user,h,percent,mode);
    }
    void as(String token){AuthContext.set(sessions.findSession(token).orElseThrow(),token);}
    JsonNode call(String token,String path,Map<String,?> body,int code)throws Exception{
        AuthContext.clear();var b=post(path).contentType("application/json").content(json.writeValueAsBytes(body));
        if(token!=null)b.header("Authorization",token.startsWith("Basic ")?token:"Bearer "+token);
        var r=mvc.perform(b).andReturn().getResponse();
        checks.add(Map.of("test",currentTest,"path",path,"expectedHttp",code,"actualHttp",r.getStatus(),
                "counterAmount",body.getOrDefault("counterAmount",null)==null?"not-supplied":body.get("counterAmount").toString(),
                "result",code==r.getStatus()?"PASS":"FAIL"));
        assertEquals(code,r.getStatus(),path+": "+r.getContentAsString());
        return r.getContentAsString().isBlank()?json.createObjectNode():json.readTree(r.getContentAsString());
    }
    Map<String,Object> contact(Rental r,long amount){return Map.of("reservationId",r.hold.getReservationId(),"amount",amount,"customerName","Nguyen Van An","customerPhone","+84912345678","customerEmail",r.user.email());}
    JsonNode begin(Rental r,long amount,String provider)throws Exception {
        assertEquals("PAYOS",provider);
        return call(r.user.accessToken(),"/api/v1/payments/payos/create",contact(r,amount),201);
    }
    void bankCredit(Rental r,BookingPaymentStatus status,long amount,String reference)throws Exception {
        signedCredit(status.providerReference(),amount,reference);
    }
    String signed(JsonNode data)throws Exception {
        return json.writeValueAsString(Map.of("code","00","success",true,"data",data,"signature",signatures.sign(data,PAYOS_KEY)));
    }
    void signedCredit(String providerRef,long amount,String reference)throws Exception {
        long order=jdbc.queryForObject("SELECT l.order_code FROM payos_payment_links l JOIN payments p ON p.id=l.payment_id WHERE p.provider_ref=?",Long.class,providerRef);
        var link=links.find(order).orElseThrow();var data=json.createObjectNode();
        data.put("orderCode",order);data.put("paymentLinkId",link.linkId());data.put("amount",amount);data.put("accountNumber",link.account());
        data.put("currency","VND");data.put("reference",reference);data.put("description",link.description());data.put("code","00");data.put("desc","success");
        data.put("transactionDateTime",LocalDateTime.now(VN_ZONE).format(java.time.format.DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss")));
        var response=mvc.perform(post("/api/v1/payments/payos/webhook").contentType("application/json").content(signed(data))).andReturn().getResponse();
        assertEquals(200,response.getStatus(),response.getContentAsString());
    }
    BookingPaymentStatus status(Rental r){return payments.getStatus(r.hold.getReservationId(),r.user.userId());}
    String ticket(Rental r){as(r.user.accessToken());return checkins.issueOrGetQrCode(r.hold.getReservationId()).qrToken();}
    JsonNode scan(String token,String qr,Long amount,int expected)throws Exception{
        var b=new HashMap<String,Object>();b.put("qrToken",qr);b.put("phoneLast4","5678");if(amount!=null)b.put("counterAmount",amount);
        return call(token,"/api/v1/checkins/scan",b,expected);
    }
    void payPayOs(Rental r,long amount)throws Exception{
        begin(r,amount,"PAYOS");var pending=status(r);assertEquals(0,pending.paidAmount());assertEquals("HELD",pending.reservationStatus());
        bankCredit(r,pending,amount,"fixture-"+UUID.randomUUID());assertEquals(amount,status(r).paidAmount());
    }
    void evidence(String id,Rental r,long online,long counter)throws Exception{
        var s=status(r);assertEquals("COMPLETED",s.reservationStatus());assertEquals(0,s.remainingAtVenue());
        assertEquals(online,s.paidAmount());assertEquals(300000L,s.lockedPrice());assertEquals(counter,s.paidAtVenue());
        Long cash=jdbc.queryForObject("SELECT COALESCE(sum(amount),0) FROM counter_rental_receipts WHERE reservation_id=?",Long.class,r.hold.getReservationId());assertEquals(counter,cash);
        Long fee=jdbc.queryForObject("SELECT COALESCE(sum(amount),0) FROM ledger_entries WHERE reservation_id=? AND account_code='PLATFORM_COMMISSION_REVENUE' AND direction='CREDIT'",Long.class,r.hold.getReservationId());assertEquals(30000L,fee);
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM check_ins WHERE reservation_id=?",Integer.class,r.hold.getReservationId()));
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM (SELECT journal_id FROM ledger_entries WHERE reservation_id=? GROUP BY journal_id HAVING sum(CASE WHEN direction='DEBIT' THEN amount ELSE -amount END)<>0) x",Integer.class,r.hold.getReservationId()));
        evidence.add(Map.of("case",id,"reservationId",r.hold.getReservationId().toString(),"lockedPrice",300000,"online",online,"counter",counter,"commission",fee,"ownerNet",online-fee,"result","PASS"));
    }
    @AfterEach void clear(){AuthContext.clear();}
    @AfterAll static void finish()throws Exception{
        Path p=Path.of("target/payment-roleplay-api-evidence.json");Files.createDirectories(p.getParent());Files.writeString(p,BANK_JSON.writerWithDefaultPrettyPrinter().writeValueAsString(Map.of("completedRentals",evidence,"httpChecks",checks)));
    }
    @Test @Order(1) void deposit40AndAllTwoConditionCombinations()throws Exception{
        var r=hold(40,"DIRECT_OPTIONAL");payPayOs(r,120000);String qr=ticket(r);
        call(staffToken,"/api/v1/checkins/scan",Map.of("qrToken","","counterAmount",180000),400);
        scan(staffToken,qr,null,409);scan(staffToken,qr,179999L,409);scan(staffToken,qr,180001L,409);
        scan(staffToken,qr.substring(0,qr.length()-3)+"bad",180000L,400);
        scan(r.user.accessToken(),qr,180000L,403);
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM check_ins WHERE reservation_id=?",Integer.class,r.hold.getReservationId()));
        scan(staffToken,qr,180000L,200);scan(staffToken,qr,180000L,409);evidence("DEPOSIT_40_COUNTER",r,120000,180000);
    }
    @Test @Order(2) void directCounterStillNeedsPassAndReceipt()throws Exception{
        var r=hold(40,"DIRECT_OPTIONAL");call(r.user.accessToken(),"/api/v1/bookings/"+r.hold.getReservationId()+"/confirm-at-venue",contact(r,0),204);
        assertEquals(0,status(r).paidAmount());String qr=ticket(r);scan(staffToken,qr,null,409);scan(staffToken,qr,300000L,200);evidence("DIRECT_COUNTER",r,0,300000);
    }
    @Test @Order(3) void configuredDeposit35Small5AndEqual10()throws Exception{
        for(int pct:List.of(35,5,10)){var r=hold(pct,"DIRECT_OPTIONAL");long online=3000L*pct;payPayOs(r,online);String qr=ticket(r);
            scan(staffToken,qr,300000-online,200);evidence("DEPOSIT_"+pct+"_COUNTER",r,online,300000-online);}
    }
    @Test @Order(4) void revokedTicketIsRejectedWithoutConsumingPass()throws Exception{
        var r=hold(40,"DIRECT_OPTIONAL");payPayOs(r,120000);String old=ticket(r);
        jdbc.update("UPDATE reservations SET qr_jti=? WHERE id=?",UUID.randomUUID(),r.hold.getReservationId());
        var inspect=call(staffToken,"/api/v1/checkins/inspect",Map.of("qrToken",old),200);assertFalse(inspect.path("valid").asBoolean(),inspect.toPrettyString());
        scan(staffToken,old,180000L,409);assertEquals("CONFIRMED",status(r).reservationStatus());
        scan(staffToken,ticket(r),180000L,200);evidence("ROTATED_QR",r,120000,180000);
    }
    @Test @Order(5) void legacyReservationCannotSkipReceipt()throws Exception{
        var r=hold(40,"DIRECT_OPTIONAL");payPayOs(r,120000);String qr=ticket(r);
        jdbc.update("UPDATE reservations SET policy_snapshot=policy_snapshot-'rentalCommissionPct' WHERE id=?",r.hold.getReservationId());
        scan(staffToken,qr,null,409);
        assertEquals("CONFIRMED",status(r).reservationStatus());scan(staffToken,qr,180000L,200);
        assertEquals(180000L,jdbc.queryForObject("SELECT amount FROM counter_rental_receipts WHERE reservation_id=?",Long.class,r.hold.getReservationId()));
    }
    @Test @Order(6) void wrongVenueExpiredCancelledAndPhoneCannotOpenCourt()throws Exception{
        var r=hold(40,"DIRECT_OPTIONAL");payPayOs(r,120000);String qr=ticket(r);
        var other=register("otherstaff");var admin=new SessionPrincipal(staffId,"fixture-admin",List.of(new RoleGrant("ADMIN","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(3600));
        UUID otherTenant=jdbc.queryForObject("SELECT id FROM tenants WHERE id<>? LIMIT 1",UUID.class,TENANT);
        auth.assignRole(other.userId(),new AssignRoleRequest("STAFF",otherTenant),admin);String otherToken=auth.login(new LoginRequest(other.username(),PASSWORD)).accessToken();
        scan(otherToken,qr,180000L,403);
        call(staffToken,"/api/v1/checkins/scan",Map.of("qrToken",qr,"phoneLast4","0000","counterAmount",180000),409);
        var payload=tokens.verifyAndExtractQrToken(qr);String expired=tokens.generateQrToken(payload.getKid(),payload.getQrJti(),TENANT,r.hold.getReservationId(),payload.getSlotStart(),Instant.now().minusSeconds(1));
        scan(staffToken,expired,180000L,410);
        jdbc.update("UPDATE reservations SET status='CANCELLED' WHERE id=?",r.hold.getReservationId());scan(staffToken,qr,180000L,409);
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM counter_rental_receipts WHERE reservation_id=?",Integer.class,r.hold.getReservationId()));
    }
    @Test @Order(7) void crossTenantSignedPayloadCannotSubstituteStoredTenant()throws Exception{
        var r=hold(40,"DIRECT_OPTIONAL");payPayOs(r,120000);String qr=ticket(r);var p=tokens.verifyAndExtractQrToken(qr);
        UUID other=jdbc.queryForObject("SELECT id FROM tenants WHERE id<>? LIMIT 1",UUID.class,TENANT);
        String wrong=tokens.generateQrToken(p.getKid(),p.getQrJti(),other,p.getReservationId(),p.getSlotStart(),p.getExpiresAt());
        var admin=new SessionPrincipal(staffId,"fixture-admin",List.of(new RoleGrant("ADMIN","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(3600));
        var badStaff=register("badstaff");auth.assignRole(badStaff.userId(),new AssignRoleRequest("STAFF",other),admin);
        String badToken=auth.login(new LoginRequest(badStaff.username(),PASSWORD)).accessToken();
        scan(badToken,wrong,180000L,409);assertEquals("CONFIRMED",status(r).reservationStatus());
    }
    @Test @Order(8) void simultaneousScansWriteOneCheckinReceiptAndJournal()throws Exception {
        var r=hold(40,"DIRECT_OPTIONAL");payPayOs(r,120000);String qr=ticket(r);
        String body=json.writeValueAsString(Map.of("qrToken",qr,"phoneLast4","5678","counterAmount",180000));
        var client=java.net.http.HttpClient.newHttpClient();
        var request=java.net.http.HttpRequest.newBuilder(URI.create("http://127.0.0.1:"+port+"/api/v1/checkins/scan"))
                .header("Authorization","Bearer "+staffToken).header("Content-Type","application/json")
                .POST(java.net.http.HttpRequest.BodyPublishers.ofString(body)).build();
        var one=client.sendAsync(request,java.net.http.HttpResponse.BodyHandlers.ofString());
        var two=client.sendAsync(request,java.net.http.HttpResponse.BodyHandlers.ofString());
        var statuses=new ArrayList<>(List.of(one.get(15,TimeUnit.SECONDS).statusCode(),two.get(15,TimeUnit.SECONDS).statusCode()));
        Collections.sort(statuses);assertEquals(List.of(200,409),statuses);
        assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM ledger_journals WHERE reservation_id=? AND event_type='RENTAL_COMPLETED'",Integer.class,r.hold.getReservationId()));
        evidence("CONCURRENT_SCANS",r,120000,180000);
    }
    @Test @Order(9) void ambiguousExpiredBalanceCannotAlsoBeCollectedInCash()throws Exception {
        var r=hold(40,"DIRECT_OPTIONAL");payPayOs(r,120000);String qr=ticket(r);
        call(r.user.accessToken(),"/api/v1/payments/balance/"+r.hold.getReservationId()+"/payos",Map.of(),200);
        var balance=status(r).balancePayment();assertNotNull(balance.qr());
        scan(staffToken,qr,180000L,409);
        jdbc.update("UPDATE payments SET checkout_qr_expires_at=now()-interval '1 second' WHERE provider_ref=?",balance.reference());
        scan(staffToken,qr,180000L,409);
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM counter_rental_receipts WHERE reservation_id=?",Integer.class,r.hold.getReservationId()));
        assertEquals(120000,status(r).paidAmount());
    }
    @Test @Order(10) void zeroDepositAndFrozenPolicyAreEnforced()throws Exception {
        var zero=hold(0,"AT_VENUE");
        assertEquals("NOT_STARTED",status(zero).paymentStatus().name());
        call(zero.user.accessToken(),"/api/v1/bookings/"+zero.hold.getReservationId()+"/confirm-at-venue",contact(zero,0),204);
        String qr=ticket(zero);scan(staffToken,qr,null,409);scan(staffToken,qr,300000L,200);evidence("ZERO_DEPOSIT_COUNTER",zero,0,300000);
        var frozen=hold(40,"DIRECT_OPTIONAL");
        jdbc.update("UPDATE resource_groups SET base_price=900000,min_price=900000,max_price=900000,deposit_percent=90,balance_payment_mode='FULL_PREPAY' WHERE id=?",GROUP);
        payPayOs(frozen,120000);String pass=ticket(frozen);scan(staffToken,pass,180000L,200);evidence("FROZEN_PRICE_AND_POLICY",frozen,120000,180000);
    }
    @Test @Order(11) void commissionRateFrozenBeforeNewRule()throws Exception {
        var r=hold(40,"DIRECT_OPTIONAL");
        var rule=ledger.createCommissionRule(new com.yieldengine.record.finance.CreateCommissionRuleRequest(
                TENANT,null,new BigDecimal("25.00"),"COLLECTED_DEPOSIT",true,
                Instant.now().minusSeconds(3600),Instant.now().plusSeconds(86400)),staffId);
        try {
            assertEquals(new BigDecimal("25.00"),ledger.resolveCommissionRate(TENANT,null,Instant.now(),false));
            payPayOs(r,120000);String pass=ticket(r);scan(staffToken,pass,180000L,200);
            evidence("FROZEN_COMMISSION_10_DESPITE_NEW_RULE_25",r,120000,180000);
        } finally { jdbc.update("DELETE FROM commission_rules WHERE id=?",rule.getId()); }
    }
    @Test @Order(12) void commissionAuditReadsBalancedLedgerAndWithholdsTaxInvoiceUntilConfigured()throws Exception {
        long amount=12345L;
        ledger.postBalancedJournal("AUDIT_FIXTURE:"+UUID.randomUUID(),TENANT,null,null,"MANUAL_ADJUSTMENT",
                "Commission audit integration fixture",List.of(
                        new com.yieldengine.record.finance.JournalLeg("GATEWAY_CLEARING","ADJUSTMENT","DEBIT",amount),
                        new com.yieldengine.record.finance.JournalLeg("PLATFORM_COMMISSION_REVENUE","COMMISSION","CREDIT",amount)));
        var forfeited=hold(40,"DIRECT_OPTIONAL");
        jdbc.update("UPDATE reservations SET forfeited_amount=?, policy_snapshot=jsonb_set(jsonb_set(policy_snapshot,'{rentalCommissionPct}','30'::jsonb),'{forfeitCommissionPct}','20'::jsonb) WHERE id=?",
                50_000L,forfeited.hold.getReservationId());
        ledger.postBalancedJournal("FORFEIT_AUDIT:"+UUID.randomUUID(),TENANT,forfeited.hold.getReservationId(),null,"DEPOSIT_FORFEITED",
                "Forfeit commission audit fixture",List.of(
                        new com.yieldengine.record.finance.JournalLeg("GATEWAY_CLEARING","FORFEITED_DEPOSIT","DEBIT",50_000L),
                        new com.yieldengine.record.finance.JournalLeg("PLATFORM_COMMISSION_REVENUE","COMMISSION","CREDIT",10_000L),
                        new com.yieldengine.record.finance.JournalLeg("VENUE_PAYABLE","FORFEITED_DEPOSIT","CREDIT",40_000L)));
        var malformed=hold(40,"DIRECT_OPTIONAL");
        jdbc.update("UPDATE reservations SET policy_snapshot=jsonb_set('{}'::jsonb,'{rentalCommissionPct}','\"not-a-number\"'::jsonb) WHERE id=?",
                malformed.hold.getReservationId());
        ledger.postBalancedJournal("MALFORMED_AUDIT:"+UUID.randomUUID(),TENANT,malformed.hold.getReservationId(),null,"MANUAL_ADJUSTMENT",
                "Malformed legacy commission audit fixture",List.of(
                        new com.yieldengine.record.finance.JournalLeg("GATEWAY_CLEARING","ADJUSTMENT","DEBIT",7_000L),
                        new com.yieldengine.record.finance.JournalLeg("PLATFORM_COMMISSION_REVENUE","COMMISSION","CREDIT",7_000L)));
        Instant from=Instant.now().minusSeconds(120),to=Instant.now().plusSeconds(120);
        String accountantToken=sessions.createSession(new SessionPrincipal(staffId,"commission-audit-test",
                List.of(new RoleGrant("ACCOUNTANT","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(300)),Duration.ofMinutes(5));
        var auditResponse=mvc.perform(get("/api/v1/finance/commission-audit")
                        .header("Authorization","Bearer "+accountantToken)
                        .param("tenantId",TENANT.toString()).param("from",from.toString()).param("to",to.toString())
                        .param("page","0").param("size","200"))
                .andReturn().getResponse();
        assertEquals(200,auditResponse.getStatus(),auditResponse.getContentAsString());
        JsonNode audit=json.readTree(auditResponse.getContentAsByteArray());
        assertEquals("NOT_CONFIGURED_REVIEW_REQUIRED",audit.path("taxTreatmentStatus").asText());
        assertTrue(audit.path("totalEntries").asLong()>=1);
        assertTrue(audit.path("commissionCredits").asLong()>=amount);
        assertEquals(0,audit.path("unbalancedJournalCount").asLong());
        JsonNode fixtureEntry=null;
        for(JsonNode entry:audit.path("entries"))if(entry.path("idempotencyKey").asText().startsWith("AUDIT_FIXTURE:"))fixtureEntry=entry;
        assertNotNull(fixtureEntry,"Expected the source-ledger audit to include the fixture journal");
        assertEquals(amount,fixtureEntry.path("amount").asLong());
        assertEquals("LEGACY_JOURNAL_ONLY",fixtureEntry.path("commissionSnapshotStatus").asText());
        assertEquals("UNCONFIGURED",fixtureEntry.path("taxTreatmentCode").asText());
        JsonNode forfeitEntry=null, malformedEntry=null;
        for(JsonNode entry:audit.path("entries")) {
            if(entry.path("idempotencyKey").asText().startsWith("FORFEIT_AUDIT:")) forfeitEntry=entry;
            if(entry.path("idempotencyKey").asText().startsWith("MALFORMED_AUDIT:")) malformedEntry=entry;
        }
        assertNotNull(forfeitEntry,"Expected forfeit commission audit row");
        assertEquals(50_000L,forfeitEntry.path("commissionBasisAmount").asLong());
        assertEquals(0,new BigDecimal("20.00").compareTo(forfeitEntry.path("commissionRatePct").decimalValue()));
        assertEquals("FROZEN_BOOKING_SNAPSHOT",forfeitEntry.path("commissionSnapshotStatus").asText());
        assertNotNull(malformedEntry,"Expected malformed legacy commission audit row");
        assertTrue(malformedEntry.path("commissionBasisAmount").isNull());
        assertTrue(malformedEntry.path("commissionRatePct").isNull());
        assertEquals("LEGACY_JOURNAL_ONLY",malformedEntry.path("commissionSnapshotStatus").asText());

        var invoiceResponse=mvc.perform(post("/api/v1/finance/vat-invoices/"+UUID.randomUUID()+"/issue")
                        .header("Authorization","Bearer "+accountantToken)
                        .contentType("application/json")
                        .content(json.writeValueAsBytes(Map.of("invoiceNumber","TAX-PENDING-1"))))
                .andReturn().getResponse();
        assertEquals(409,invoiceResponse.getStatus(),invoiceResponse.getContentAsString());
        assertEquals("TAX_TREATMENT_NOT_CONFIGURED",json.readTree(invoiceResponse.getContentAsByteArray()).path("code").asText());
    }
    @Test @Order(13) void configuredVenueHoursFilterListingsAndRejectDirectHoldsWithoutCancellingOldHolds()throws Exception {
        LocalDate targetDate=LocalDate.now(ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(2);
        Instant closedHour=targetDate.atTime(10,0).atZone(ZoneId.of("Asia/Ho_Chi_Minh")).toInstant();
        if(jdbc.queryForObject("SELECT count(*) FROM time_slots WHERE group_id=? AND slot_start=?",Integer.class,GROUP,java.sql.Timestamp.from(closedHour))==0){
            inventory.createTimeSlot(CreateTimeSlotRequest.builder().groupId(GROUP).slotStart(closedHour)
                    .slotEnd(closedHour.plusSeconds(3600)).totalCapacity(10).contextMultiplier(BigDecimal.ONE).build());
        }
        var originalCustomer=register("hours_existing");as(originalCustomer.accessToken());
        var originalQuote=pricing.getPriceQuote(GROUP,closedHour,originalCustomer.userId().toString());
        var existing=bookings.holdSlot(HoldSlotRequest.builder().groupId(GROUP).slotStart(closedHour)
                .userId(originalCustomer.userId().toString()).priceLockToken(originalQuote.getPriceLockToken()).build());
        assertEquals("HELD",existing.getStatus());

        String adminToken=sessions.createSession(new SessionPrincipal(staffId,"hours-admin",
                List.of(new RoleGrant("ADMIN","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(300)),Duration.ofMinutes(5));
        List<Map<String,Object>> hours=java.util.stream.IntStream.rangeClosed(1,7)
                .mapToObj(day->Map.<String,Object>of("dayOfWeek",day,"opensAt","20:00:00","closesAt","23:00:00","closesNextDay",false))
                .toList();
        var settingsResponse=mvc.perform(patch("/api/v1/inventory/groups/"+GROUP+"/settings")
                        .header("Authorization","Bearer "+adminToken).contentType("application/json")
                        .content(json.writeValueAsBytes(Map.of("operatingHours",hours))))
                .andReturn().getResponse();
        assertEquals(204,settingsResponse.getStatus(),settingsResponse.getContentAsString());
        assertEquals("HELD",jdbc.queryForObject("SELECT status FROM reservations WHERE id=?",String.class,existing.getReservationId()));

        var freshCustomer=register("hours_closed");
        as(freshCustomer.accessToken());
        var closedQuote=pricing.getPriceQuote(GROUP,closedHour,freshCustomer.userId().toString());
        var rejected=call(freshCustomer.accessToken(),"/api/v1/bookings/hold",Map.of(
                "groupId",GROUP,"slotStart",closedHour.toString(),"userId",freshCustomer.userId().toString(),
                "priceLockToken",closedQuote.getPriceLockToken()),409);
        assertEquals("VENUE_CLOSED",rejected.path("code").asText());

        var eveningResponse=mvc.perform(get("/api/v1/listings/"+GROUP+"/slots")
                        .param("date",targetDate.toString()).param("durationSlots","1"))
                .andReturn().getResponse();
        assertEquals(200,eveningResponse.getStatus(),eveningResponse.getContentAsString());
        JsonNode evening=json.readTree(eveningResponse.getContentAsByteArray());
        assertTrue(evening.size()>0,"Configured evening slots should remain bookable");
        assertTrue(java.util.stream.StreamSupport.stream(evening.spliterator(),false)
                .allMatch(row->Instant.parse(row.path("slotStart").asText()).atZone(ZoneId.of("Asia/Ho_Chi_Minh")).getHour()>=20));
    }
    @Test @Order(100) void realBrowserCheckoutAndStaffScanner()throws Exception{
        Assumptions.assumeTrue(Boolean.getBoolean("roleplay.browser"),"Enable -Droleplay.browser=true for browser role-play");
        var cases=new ArrayList<Map<String,Object>>();
        for(String[] c:new String[][]{{"deposit40","40","DIRECT_OPTIONAL","PAYOS"},{"deposit35","35","DIRECT_OPTIONAL","PAYOS"},{"full","40","FULL_PREPAY","PAYOS"},{"direct","40","DIRECT_OPTIONAL","DIRECT"},{"onlineBalance","40","ONLINE_REQUIRED","PAYOS"}}){
            String selected = System.getProperty("roleplay.cases", "");
            if (!selected.isBlank() && !Arrays.asList(selected.split(",")).contains(c[0])) continue;
            var r=hold(Integer.parseInt(c[1]),c[2]);cases.add(Map.of("id",c[0],"percent",r.percent,"mode",r.mode,"provider",c[3],"hold",r.hold,"user",r.user));
        }
        Path fixture=Path.of("target/payment-roleplay-browser-fixture.json").toAbsolutePath();
        Files.writeString(fixture,json.writeValueAsString(Map.of("api","http://127.0.0.1:"+port,"staffToken",staffToken,"cases",cases)));
        var process = new ProcessBuilder("node","scripts/qa/payment-roleplay-browser.mjs",fixture.toString()).inheritIO();
        if (Boolean.getBoolean("roleplay.resume-results")) process.environment().put("ARENA_ROLEPLAY_RESUME_RESULTS", "1");
        var p=process.start();
        boolean finished=p.waitFor(240,TimeUnit.SECONDS);
        if (!finished) { p.descendants().forEach(ProcessHandle::destroy);p.destroyForcibly(); }
        assertTrue(finished,"Browser exceeded four-minute budget");assertEquals(0,p.exitValue(),"See browser output in Maven log");
        for(var c:cases){HoldSlotResponse h=(HoldSlotResponse)c.get("hold");AuthResponse u=(AuthResponse)c.get("user");
            long online=c.get("id").equals("direct")?0:c.get("id").equals("full")||c.get("id").equals("onlineBalance")?300000:3000L*(int)c.get("percent");
            evidence("BROWSER_"+c.get("id"),new Rental(u,h,(int)c.get("percent"),(String)c.get("mode")),online,300000-online);}
    }
}
