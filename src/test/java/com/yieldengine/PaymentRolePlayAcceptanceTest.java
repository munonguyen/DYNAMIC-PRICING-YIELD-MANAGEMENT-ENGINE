package com.yieldengine;

import com.fasterxml.jackson.databind.*;
import com.sun.net.httpserver.*;
import com.yieldengine.dto.request.*;
import com.yieldengine.dto.response.*;
import com.yieldengine.fixtures.VerifiedContactFixtures;
import com.yieldengine.record.auth.*;
import com.yieldengine.record.ops.*;
import com.yieldengine.record.security.*;
import com.yieldengine.security.*;
import com.yieldengine.service.*;
import com.yieldengine.utils.CryptoHashUtils;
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
    "vnpay.tmn-code=ARENA_TEST", "vnpay.hash-secret=arena-test-vnpay-fixture-key",
    "momo.gateway.partner-code=ARENA_MOMO_TEST", "momo.gateway.access-key=arena-momo-fixture-access",
    "momo.gateway.secret-key=arena-momo-fixture-secret", "momo.gateway.live-http-enabled=true",
    "momo.gateway.sandbox-host=127.0.0.1", "momo.gateway.ipn-url=https://roleplay.example.test/api/v1/payments/momo/ipn",
    "vietqr.enabled=true", "vietqr.mode=SANDBOX", "vietqr.bank-code=MB", "vietqr.bank-account=10000001",
    "vietqr.account-name=ARENA TEST", "vietqr.merchant-username=fixture-merchant", "vietqr.merchant-password=fixture-secret",
    "vietqr.callback-username=fixture-vietqr-callback", "vietqr.callback-password=fixture-vietqr-callback-secret",
    "vietqr.callback-secret=fixture-vietqr-callback-signing-secret", "elasticsearch.enabled=false",
    "spring.mail.host=127.0.0.1", "spring.mail.port=1", "spring.mail.username=", "spring.mail.password="
})
@AutoConfigureMockMvc
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class PaymentRolePlayAcceptanceTest {
    static final UUID TENANT=UUID.fromString("00000000-0000-0000-0000-000000000001");
    static final UUID GROUP=UUID.fromString("a0000000-0000-0000-0000-000000000001");
    static final String PASSWORD="RoleplayFixture123!";
    static final List<Map<String,Object>> evidence=new ArrayList<>();
    static final List<Map<String,Object>> checks=new ArrayList<>();
    String currentTest;
    static HttpServer bank;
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

    @DynamicPropertySource static void gateways(DynamicPropertyRegistry p) throws Exception {
        bank=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        bank.createContext("/vqr/api/token_generate", e -> {
            String expected="Basic "+Base64.getEncoder().encodeToString("fixture-merchant:fixture-secret".getBytes(StandardCharsets.UTF_8));
            reply(e,expected.equals(e.getRequestHeaders().getFirst("Authorization"))?200:401,Map.of("access_token","fixture-bearer"));
        });
        bank.createContext("/vqr/api/qr/generate-customer",e->{
            var b=BANK_JSON.readTree(e.getRequestBody());
            String order=b.path("orderId").asText(), content="VQR"+order;
            boolean ok="Bearer fixture-bearer".equals(e.getRequestHeaders().getFirst("Authorization"))
                && b.path("bankAccount").asText().equals("10000001") && b.path("bankCode").asText().equals("MB")
                && b.path("qrType").asInt(-1)==0 && b.path("transType").asText().equals("C");
            String qr=vietQr(b.path("amount").asLong(),content);
            reply(e,ok?200:400,Map.of("orderId",order,"amount",b.path("amount").asText(),"content",content,
                "bankCode","MB","bankAccount","10000001","bankName","Fixture Bank","qrCode",qr));
        });
        bank.createContext("/v2/gateway/api/create",e->{
            var b=BANK_JSON.readTree(e.getRequestBody());
            String raw="accessKey=arena-momo-fixture-access&amount="+b.path("amount").asLong()+"&extraData="+b.path("extraData").asText()
                +"&ipnUrl="+b.path("ipnUrl").asText()+"&orderId="+b.path("orderId").asText()+"&orderInfo="+b.path("orderInfo").asText()
                +"&partnerCode=ARENA_MOMO_TEST&redirectUrl="+b.path("redirectUrl").asText()+"&requestId="+b.path("requestId").asText()
                +"&requestType="+b.path("requestType").asText();
            boolean ok=CryptoHashUtils.hmacSha256Hex(raw,"arena-momo-fixture-secret").equals(b.path("signature").asText());
            reply(e,ok?200:400,Map.of("partnerCode","ARENA_MOMO_TEST","amount",b.path("amount").asLong(),
                "orderId",b.path("orderId").asText(),"requestId",b.path("requestId").asText(),"resultCode",ok?0:13,
                "message","Local bank fixture","payUrl","https://roleplay.example.test/momo/"+b.path("orderId").asText(),
                "qrCodeUrl","https://roleplay.example.test/momo/"+b.path("orderId").asText()));
        });
        bank.start();
        p.add("vietqr.sandbox-base-url",()->"http://127.0.0.1:"+bank.getAddress().getPort());
        p.add("momo.gateway.endpoint",()->"http://127.0.0.1:"+bank.getAddress().getPort()+"/v2/gateway/api/create");
    }
    static void reply(HttpExchange e,int code,Map<String,?> body) throws java.io.IOException {
        byte[] bytes=BANK_JSON.writeValueAsBytes(body);e.getResponseHeaders().set("Content-Type","application/json");
        e.sendResponseHeaders(code,bytes.length);try(var out=e.getResponseBody()){out.write(bytes);}
    }
    static String tlv(String k,String v){return k+String.format("%02d",v.length())+v;}
    static String vietQr(long amount,String content){
        String beneficiary=tlv("00","970422")+tlv("01","10000001");
        String merchant=tlv("00","A000000727")+tlv("01",beneficiary)+tlv("02","QRIBFTTA");
        String data="000201010212"+tlv("38",merchant)+tlv("53","704")+tlv("54",""+amount)+tlv("58","VN")+tlv("62",tlv("08",content))+"6304";
        int crc=0xffff;for(byte b:data.getBytes(StandardCharsets.UTF_8)){crc^=(b&255)<<8;for(int i=0;i<8;i++)crc=(crc&0x8000)!=0?(crc<<1)^0x1021:crc<<1;crc&=65535;}
        return data+String.format("%04X",crc);
    }
    @BeforeEach void staff(TestInfo info){
        currentTest=info.getTestMethod().orElseThrow().getName();
        var user=register("staff");staffId=user.userId();
        var admin=new SessionPrincipal(staffId,"test-bootstrap",List.of(new RoleGrant("ADMIN","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(3600));
        auth.assignRole(staffId,new AssignRoleRequest("STAFF",TENANT),admin);
        staffToken=auth.login(new LoginRequest(user.username(),PASSWORD)).accessToken();
        jdbc.update("UPDATE tenants SET bank_verified=true,bank_code='VCB',bank_account_number='9990001122',bank_account_holder='VENUE FIXTURE' WHERE id=?",TENANT);
    }
    AuthResponse register(String prefix){
        String n=prefix+"_"+UUID.randomUUID().toString().substring(0,8);
        var u=auth.register(new RegisterRequest(n,n+"@example.test",PASSWORD,"Nguyen","Van An",null));
        VerifiedContactFixtures.profileEmail(jdbc,u.id());return auth.login(new LoginRequest(n,PASSWORD));
    }
    record Rental(AuthResponse user,HoldSlotResponse hold,int percent,String mode){}
    Rental hold(int percent,String mode){
        jdbc.update("UPDATE resource_groups SET base_price=300000,min_price=300000,max_price=300000,deposit_percent=?,balance_payment_mode=?,checkin_mode='QR_STAFF' WHERE id=?",percent,mode,GROUP);
        var user=register("user");as(user.accessToken());
        Instant start=Instant.now().plusSeconds(18000+(++sequence)*7200L).truncatedTo(ChronoUnit.MILLIS);
        inventory.createTimeSlot(CreateTimeSlotRequest.builder().groupId(GROUP).slotStart(start).slotEnd(start.plusSeconds(3600)).totalCapacity(10).contextMultiplier(BigDecimal.ONE).build());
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
    JsonNode begin(Rental r,long amount,String provider)throws Exception{
        String path=provider.equals("VIETQR_NAPAS")?"vietqr":provider.equals("MOMO_WALLET")?"momo":"vnpay";
        return call(r.user.accessToken(),"/api/v1/payments/"+path+(path.equals("vnpay")?"/create-payment":"/create"),contact(r,amount),201);
    }
    void bankCredit(Rental r,BookingPaymentStatus s,long amount,String suffix)throws Exception{
        String basic="Basic "+Base64.getEncoder().encodeToString("fixture-vietqr-callback:fixture-vietqr-callback-secret".getBytes(StandardCharsets.UTF_8));
        var t=call(basic,"/api/v1/payments/vietqr/api/token_generate",Map.of(),200); // header helper below sets exact auth for Basic
        var notice=Map.of("bankaccount","10000001","amount",amount,"transType","C","content",s.paymentQr().transfer().content(),
            "transactionid",suffix,"transactiontime",Instant.now().toEpochMilli(),"referencenumber",suffix,"orderId",s.providerReference());
        bankPost("Bearer "+t.path("access_token").asText(),notice,200);
    }
    JsonNode bankPost(String authorization,Map<String,?> body,int status)throws Exception{
        var r=mvc.perform(post("/api/v1/payments/vietqr/bank/api/transaction-sync").header("Authorization",authorization)
            .contentType("application/json").content(json.writeValueAsBytes(body))).andReturn().getResponse();
        assertEquals(status,r.getStatus(),r.getContentAsString());return json.readTree(r.getContentAsString());
    }
    BookingPaymentStatus status(Rental r){return payments.getStatus(r.hold.getReservationId(),r.user.userId());}
    String ticket(Rental r){as(r.user.accessToken());return checkins.issueOrGetQrCode(r.hold.getReservationId()).qrToken();}
    JsonNode scan(String token,String qr,Long amount,int expected)throws Exception{
        var b=new HashMap<String,Object>();b.put("qrToken",qr);b.put("phoneLast4","5678");if(amount!=null)b.put("counterAmount",amount);
        return call(token,"/api/v1/checkins/scan",b,expected);
    }
    void payVietQr(Rental r,long amount)throws Exception{
        begin(r,amount,"VIETQR_NAPAS");var pending=status(r);assertEquals(0,pending.paidAmount());assertEquals("HELD",pending.reservationStatus());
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
        if(bank!=null)bank.stop(0);Path p=Path.of("target/payment-roleplay-api-evidence.json");Files.createDirectories(p.getParent());Files.writeString(p,BANK_JSON.writerWithDefaultPrettyPrinter().writeValueAsString(Map.of("completedRentals",evidence,"httpChecks",checks)));
    }
    @Test @Order(1) void deposit40AndAllTwoConditionCombinations()throws Exception{
        var r=hold(40,"DIRECT_OPTIONAL");payVietQr(r,120000);String qr=ticket(r);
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
        for(int pct:List.of(35,5,10)){var r=hold(pct,"DIRECT_OPTIONAL");long online=3000L*pct;payVietQr(r,online);String qr=ticket(r);
            scan(staffToken,qr,300000-online,200);evidence("DEPOSIT_"+pct+"_COUNTER",r,online,300000-online);}
    }
    @Test @Order(4) void revokedTicketIsRejectedWithoutConsumingPass()throws Exception{
        var r=hold(40,"DIRECT_OPTIONAL");payVietQr(r,120000);String old=ticket(r);
        jdbc.update("UPDATE reservations SET qr_jti=? WHERE id=?",UUID.randomUUID(),r.hold.getReservationId());
        var inspect=call(staffToken,"/api/v1/checkins/inspect",Map.of("qrToken",old),200);assertFalse(inspect.path("valid").asBoolean(),inspect.toPrettyString());
        scan(staffToken,old,180000L,409);assertEquals("CONFIRMED",status(r).reservationStatus());
        scan(staffToken,ticket(r),180000L,200);evidence("ROTATED_QR",r,120000,180000);
    }
    @Test @Order(5) void legacyReservationCannotSkipReceipt()throws Exception{
        var r=hold(40,"DIRECT_OPTIONAL");payVietQr(r,120000);String qr=ticket(r);
        jdbc.update("UPDATE reservations SET policy_snapshot=policy_snapshot-'rentalCommissionPct' WHERE id=?",r.hold.getReservationId());
        scan(staffToken,qr,null,409);
        assertEquals("CONFIRMED",status(r).reservationStatus());scan(staffToken,qr,180000L,200);
        assertEquals(180000L,jdbc.queryForObject("SELECT amount FROM counter_rental_receipts WHERE reservation_id=?",Long.class,r.hold.getReservationId()));
    }
    @Test @Order(6) void wrongVenueExpiredCancelledAndPhoneCannotOpenCourt()throws Exception{
        var r=hold(40,"DIRECT_OPTIONAL");payVietQr(r,120000);String qr=ticket(r);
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
        var r=hold(40,"DIRECT_OPTIONAL");payVietQr(r,120000);String qr=ticket(r);var p=tokens.verifyAndExtractQrToken(qr);
        UUID other=jdbc.queryForObject("SELECT id FROM tenants WHERE id<>? LIMIT 1",UUID.class,TENANT);
        String wrong=tokens.generateQrToken(p.getKid(),p.getQrJti(),other,p.getReservationId(),p.getSlotStart(),p.getExpiresAt());
        var admin=new SessionPrincipal(staffId,"fixture-admin",List.of(new RoleGrant("ADMIN","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(3600));
        var badStaff=register("badstaff");auth.assignRole(badStaff.userId(),new AssignRoleRequest("STAFF",other),admin);
        String badToken=auth.login(new LoginRequest(badStaff.username(),PASSWORD)).accessToken();
        scan(badToken,wrong,180000L,409);assertEquals("CONFIRMED",status(r).reservationStatus());
    }
    @Test @Order(8) void simultaneousScansWriteOneCheckinReceiptAndJournal()throws Exception {
        var r=hold(40,"DIRECT_OPTIONAL");payVietQr(r,120000);String qr=ticket(r);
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
    @Test @Order(9) void pendingBalanceAndLateCreditCannotDoubleCollectWithCash()throws Exception {
        var r=hold(40,"DIRECT_OPTIONAL");payVietQr(r,120000);String qr=ticket(r);
        call(r.user.accessToken(),"/api/v1/payments/vietqr/balance/"+r.hold.getReservationId(),Map.of(),200);
        var balance=status(r).balancePayment();assertNotNull(balance.qr());
        scan(staffToken,qr,180000L,409);
        jdbc.update("UPDATE payments SET checkout_qr_expires_at=now()-interval '1 second' WHERE provider_ref=?",balance.reference());
        scan(staffToken,qr,180000L,200);
        String basic="Basic "+Base64.getEncoder().encodeToString("fixture-vietqr-callback:fixture-vietqr-callback-secret".getBytes(StandardCharsets.UTF_8));
        String bankToken=call(basic,"/api/v1/payments/vietqr/api/token_generate",Map.of(),200).path("access_token").asText();
        String tx="late-"+UUID.randomUUID();
        bankPost("Bearer "+bankToken,Map.of("bankaccount","10000001","amount",180000,"transType","C","content",balance.qr().transfer().content(),
                "transactionid",tx,"transactiontime",Instant.now().toEpochMilli(),"referencenumber",tx,"orderId",balance.reference()),200);
        assertEquals("REVIEW_REQUIRED",jdbc.queryForObject("SELECT status FROM vietqr_bank_transfers WHERE transaction_id=?",String.class,tx));
        assertEquals("BOOKING_NOT_AVAILABLE",jdbc.queryForObject("SELECT reason FROM vietqr_bank_transfers WHERE transaction_id=?",String.class,tx));
        assertEquals(120000,status(r).paidAmount());assertEquals(180000,status(r).paidAtVenue());
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM ledger_journals WHERE reservation_id=? AND event_type='BALANCE_COLLECTED'",Integer.class,r.hold.getReservationId()));
        evidence("LATE_BALANCE_AFTER_CASH",r,120000,180000);
    }
    @Test @Order(10) void zeroDepositAndFrozenPolicyAreEnforced()throws Exception {
        var zero=hold(0,"AT_VENUE");
        assertEquals("NOT_STARTED",status(zero).paymentStatus().name());
        call(zero.user.accessToken(),"/api/v1/bookings/"+zero.hold.getReservationId()+"/confirm-at-venue",contact(zero,0),204);
        String qr=ticket(zero);scan(staffToken,qr,null,409);scan(staffToken,qr,300000L,200);evidence("ZERO_DEPOSIT_COUNTER",zero,0,300000);
        var frozen=hold(40,"DIRECT_OPTIONAL");
        jdbc.update("UPDATE resource_groups SET base_price=900000,min_price=900000,max_price=900000,deposit_percent=90,balance_payment_mode='FULL_PREPAY' WHERE id=?",GROUP);
        payVietQr(frozen,120000);String pass=ticket(frozen);scan(staffToken,pass,180000L,200);evidence("FROZEN_PRICE_AND_POLICY",frozen,120000,180000);
    }
    @Test @Order(11) void commissionRateFrozenBeforeNewRule()throws Exception {
        var r=hold(40,"DIRECT_OPTIONAL");
        var rule=ledger.createCommissionRule(new com.yieldengine.record.finance.CreateCommissionRuleRequest(
                TENANT,null,new BigDecimal("25.00"),"COLLECTED_DEPOSIT",true,
                Instant.now().minusSeconds(3600),Instant.now().plusSeconds(86400)),staffId);
        try {
            assertEquals(new BigDecimal("25.00"),ledger.resolveCommissionRate(TENANT,null,Instant.now(),false));
            payVietQr(r,120000);String pass=ticket(r);scan(staffToken,pass,180000L,200);
            evidence("FROZEN_COMMISSION_10_DESPITE_NEW_RULE_25",r,120000,180000);
        } finally { jdbc.update("DELETE FROM commission_rules WHERE id=?",rule.getId()); }
    }
    @Test @Order(100) void realBrowserCheckoutAndStaffScanner()throws Exception{
        Assumptions.assumeTrue(Boolean.getBoolean("roleplay.browser"),"Enable -Droleplay.browser=true for browser role-play");
        var cases=new ArrayList<Map<String,Object>>();
        for(String[] c:new String[][]{{"deposit40","40","DIRECT_OPTIONAL","VIETQR_NAPAS"},{"deposit35","35","DIRECT_OPTIONAL","MOMO_WALLET"},{"full","40","FULL_PREPAY","VNPAY_ESCROW"},{"direct","40","DIRECT_OPTIONAL","DIRECT"},{"onlineBalance","40","ONLINE_REQUIRED","VIETQR_NAPAS"}}){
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
