package com.yieldengine.controller;

import com.fasterxml.jackson.databind.*;
import com.yieldengine.dto.request.HoldSlotRequest;
import com.yieldengine.record.security.*;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.*;
import com.yieldengine.service.eotp.EotpClient;
import org.junit.jupiter.api.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties={"SMS_PROVIDER=EOTP","EOTP_ENABLED=true",
        "EASYOTP_API_KEY=eo_live_kkkkkkkkkkkkkkkk","EASYOTP_API_SECRET=eo_sec_ssssssssssssssssssssssssssssssss",
        "EOTP_CALLBACK_SECRET=cccccccccccccccccccccccccccccccc",
        "account.verification.sms.provider=SPEEDSMS","app.mongodb.enabled=false","elasticsearch.enabled=false"})
@ActiveProfiles("test") @AutoConfigureMockMvc
class EotpPhoneVerificationIntegrationTest {
    static final String PHONE="+84912345678", REQUEST="a".repeat(32), CALLBACK="c".repeat(32);
    @Autowired MockMvc mvc;@Autowired ObjectMapper json;@Autowired JdbcTemplate db;
    @Autowired BookingOrchestratorService bookings;@Autowired PricingEngineService pricing;
    @MockBean SessionStorePort sessions;@MockBean EotpClient provider;@MockBean ContactOtpDeliveryService legacy;
    @MockBean UserNotificationService notifications;@MockBean AuditLogService audits;
    final Map<String,SessionPrincipal> actors=new ConcurrentHashMap<>();UUID owner;String auth;
    @BeforeEach void setup(){
        owner=UUID.randomUUID();auth=actor(owner);
        db.update("INSERT INTO users(id,username,email,password_hash,first_name,last_name,phone,status) VALUES(?,?,?,'fixture','SMS','Test',?,'ACTIVE')",owner,"eotp_"+owner,owner+"@example.test",PHONE);
        when(sessions.findSession(anyString())).thenAnswer(c->Optional.ofNullable(actors.get(c.getArgument(0))));
        when(provider.send(PHONE)).thenAnswer(call->{
            assertFalse(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive());
            return new EotpClient.Sent(REQUEST,"queued",300);
        });
        doAnswer(call->{assertFalse(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive());return null;})
                .when(provider).verify(anyString(),anyString(),anyString());
        when(provider.status(REQUEST)).thenReturn(new EotpClient.Delivery(REQUEST,"queued"));
        when(legacy.available(anyString())).thenReturn(true);
    }
    @AfterEach void cleanup(){db.update("DELETE FROM account_verification_challenges WHERE user_id=?",owner);}
    String actor(UUID id){String t="eotp-fixture-"+id;actors.put(t,new SessionPrincipal(id,"fixture",List.of(new RoleGrant("USER","PLATFORM",null)),Instant.now(),Instant.now().plusSeconds(3600)));return "Bearer "+t;}
    JsonNode request() throws Exception{return start("/api/v1/account/verification");}
    JsonNode start(String path) throws Exception {
        return json.readTree(mvc.perform(post(path+"/request").header("Authorization",auth).contentType("application/json")
                .content(json.writeValueAsBytes(Map.of("channel","PHONE","targetValue",PHONE,"phoneCountry","VN"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
    }
    UUID id(JsonNode c){return UUID.fromString(c.path("challengeId").asText());}
    int verify(JsonNode c,String path,String bearer) throws Exception {
        return mvc.perform(post(path+"/verify").header("Authorization",bearer).contentType("application/json")
                .content(json.writeValueAsBytes(Map.of("challengeId",id(c),"otpCode","123456","request_id","untrusted-client-value"))))
                .andReturn().getResponse().getStatus();
    }
    int verify(JsonNode c) throws Exception{return verify(c,"/api/v1/account/verification",auth);}
    String deliveryPath(JsonNode c){return "/api/v1/account/verification/"+id(c)+"/delivery";}

    @Test void queuedIsAcceptedWithoutDeliveryOrVerificationProofAndProviderIdStaysServerSide() throws Exception {
        var c=request();assertEquals("queued",c.path("deliveryStatus").asText());assertFalse(c.has("request_id"));
        assertFalse(db.queryForObject("SELECT externally_delivered FROM account_verification_challenges WHERE id=?",Boolean.class,id(c)));
        assertNull(db.queryForObject("SELECT phone_verified_at FROM users WHERE id=?",Timestamp.class,owner));
        mvc.perform(get(deliveryPath(c))).andExpect(status().isUnauthorized());
        mvc.perform(get(deliveryPath(c)).header("Authorization",actor(UUID.randomUUID()))).andExpect(status().isNotFound());
        mvc.perform(get(deliveryPath(c)).header("Authorization",auth)).andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store")).andExpect(jsonPath("$.status").value("queued"));
    }
    @Test void serverVerificationCreatesExistingTrustedProfileProofAndConsumesOnce() throws Exception {
        var c=request();assertEquals(200,verify(c));
        org.mockito.Mockito.verify(provider).verify(REQUEST,PHONE,"123456");
        assertEquals(1,db.queryForObject("SELECT count(*) FROM users u JOIN account_verification_challenges c ON c.user_id=u.id WHERE u.id=? AND c.externally_delivered AND c.verified_at=u.phone_verified_at",Integer.class,owner));
        mvc.perform(get("/api/v1/account/checkout-contact").header("Authorization",auth)).andExpect(jsonPath("$.phoneVerified").value(true));
        assertEquals(409,verify(c));org.mockito.Mockito.verify(provider,times(1)).verify(anyString(),anyString(),anyString());
    }
    @Test void wrongAttemptsCommitAndStopAfterFiveProviderCalls() throws Exception {
        doThrow(new EotpClient.Failure("wrong_code")).when(provider).verify(anyString(),anyString(),anyString());
        var c=request();for(int i=0;i<6;i++)assertEquals(400,verify(c));
        assertEquals(5,db.queryForObject("SELECT attempts FROM account_verification_challenges WHERE id=?",Integer.class,id(c)));
        org.mockito.Mockito.verify(provider,times(5)).verify(REQUEST,PHONE,"123456");
    }
    @Test void ownershipExpiryAndProfileChangesCannotAcquireProof() throws Exception {
        var c=request();assertEquals(404,verify(c,"/api/v1/account/verification",actor(UUID.randomUUID())));
        db.update("UPDATE account_verification_challenges SET expires_at=now()-interval '1 second' WHERE id=?",id(c));assertEquals(400,verify(c));
        db.update("UPDATE account_verification_challenges SET expires_at=now()+interval '5 minutes' WHERE id=?",id(c));
        db.update("UPDATE users SET phone='+84987654321' WHERE id=?",owner);assertEquals(409,verify(c));
        assertNull(db.queryForObject("SELECT phone_verified_at FROM users WHERE id=?",Timestamp.class,owner));
    }
    @Test void rateLimitsAndFailedSendDoNotFallBackToLegacyProvider() throws Exception {
        when(provider.send(PHONE)).thenThrow(new EotpClient.Failure("insufficient_balance"));
        mvc.perform(post("/api/v1/account/verification/request").header("Authorization",auth).contentType("application/json")
                .content(json.writeValueAsBytes(Map.of("channel","PHONE","targetValue",PHONE)))).andExpect(status().isBadGateway());
        assertEquals(1,db.queryForObject("SELECT count(*) FROM account_verification_challenges WHERE user_id=?",Integer.class,owner));
        assertEquals("failed",db.queryForObject("SELECT p.delivery_status FROM eotp_phone_challenges p JOIN account_verification_challenges c ON c.id=p.challenge_id WHERE c.user_id=?",String.class,owner));
        mvc.perform(post("/api/v1/account/verification/request").header("Authorization",auth).contentType("application/json")
                .content(json.writeValueAsBytes(Map.of("channel","PHONE","targetValue",PHONE)))).andExpect(status().isConflict());
        org.mockito.Mockito.verify(provider,times(1)).send(PHONE);org.mockito.Mockito.verify(legacy,never()).send(eq("PHONE"),anyString(),anyString());
    }
    @Test void concurrentVerifyCallsConsumeProviderCodeExactlyOnce() throws Exception {
        var c=request();var pool=Executors.newFixedThreadPool(2);
        try {var a=pool.submit(()->verify(c));var b=pool.submit(()->verify(c));var values=java.util.stream.Stream.of(a.get(),b.get()).sorted().toList();assertEquals(200,values.get(0));assertTrue(Set.of(400,409).contains(values.get(1)));}
        finally {pool.shutdownNow();}
        org.mockito.Mockito.verify(provider,times(1)).verify(anyString(),anyString(),anyString());
    }
    @Test void sentDeliveryAndValidCallbacksNeverVerifyPhoneAndTerminalReorderingIsIgnored() throws Exception {
        var c=request();String body=callbackBody("sent",PHONE);assertEquals(200,callback(body,0,null,REQUEST));
        assertEquals(200,callback(body,0,null,REQUEST));assertEquals(200,callback(callbackBody("failed",PHONE),0,null,REQUEST));
        assertEquals("sent",db.queryForObject("SELECT delivery_status FROM eotp_phone_challenges WHERE challenge_id=?",String.class,id(c)));
        assertNull(db.queryForObject("SELECT phone_verified_at FROM users WHERE id=?",Timestamp.class,owner));
        assertFalse(db.queryForObject("SELECT externally_delivered FROM account_verification_challenges WHERE id=?",Boolean.class,id(c)));
        mvc.perform(get(deliveryPath(c)).header("Authorization",auth)).andExpect(jsonPath("$.status").value("sent"));
    }
    @Test void forgedOldMismatchedAndWrongPhoneCallbacksCannotChangeDelivery() throws Exception {
        var c=request();assertEquals(401,callback(callbackBody("sent",PHONE),0,"sha256="+"0".repeat(64),REQUEST));
        assertEquals(401,callback(callbackBody("sent",PHONE),-301,null,REQUEST));
        assertEquals(401,callback(callbackBody("sent",PHONE),0,null,"b".repeat(32)));
        assertEquals(200,callback(callbackBody("sent","+84987654321"),0,null,REQUEST));
        assertEquals("queued",db.queryForObject("SELECT delivery_status FROM eotp_phone_challenges WHERE challenge_id=?",String.class,id(c)));
    }
    @Test void deliveryPollingIsCachedAndFailureBlocksVerification() throws Exception {
        var c=request();when(provider.status(REQUEST)).thenReturn(new EotpClient.Delivery(REQUEST,"failed"));
        for(int i=0;i<2;i++)mvc.perform(get(deliveryPath(c)).header("Authorization",auth)).andExpect(jsonPath("$.status").value("failed"));
        org.mockito.Mockito.verify(provider,times(1)).status(REQUEST);assertEquals(400,verify(c));
        org.mockito.Mockito.verify(provider,never()).verify(anyString(),anyString(),anyString());
    }
    @Test void timeoutOrConsumedCodeNeverBecomesProofFromDeliveryStatus() throws Exception {
        var c=request();doThrow(new EotpClient.Failure("unavailable")).when(provider).verify(anyString(),anyString(),anyString());
        assertEquals(400,verify(c));assertEquals(1,db.queryForObject("SELECT attempts FROM account_verification_challenges WHERE id=?",Integer.class,id(c)));
        assertEquals("UNKNOWN",db.queryForObject("SELECT verify_state FROM eotp_phone_challenges WHERE challenge_id=?",String.class,id(c)));
        doThrow(new EotpClient.Failure("expired")).when(provider).verify(anyString(),anyString(),anyString());assertEquals(400,verify(c));
        assertNull(db.queryForObject("SELECT phone_verified_at FROM users WHERE id=?",Timestamp.class,owner));
    }
    @Test void databaseCommitFailureDoesNotEstablishProofAndProviderCodeCannotBeAssumedReusable() throws Exception {
        var c=request();db.execute("CREATE FUNCTION eotp_fixture_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture rollback'; END $$");
        db.execute("CREATE TRIGGER eotp_fixture_fail BEFORE UPDATE OF phone_verified_at ON users FOR EACH ROW EXECUTE FUNCTION eotp_fixture_fail()");
        try {assertTrue(verify(c)>=400);assertNull(db.queryForObject("SELECT provider_verified_at FROM eotp_phone_challenges WHERE challenge_id=?",Timestamp.class,id(c)));
            assertFalse(db.queryForObject("SELECT externally_delivered FROM account_verification_challenges WHERE id=?",Boolean.class,id(c)));}
        finally {db.execute("DROP TRIGGER eotp_fixture_fail ON users");db.execute("DROP FUNCTION eotp_fixture_fail()");}
        assertEquals("VERIFYING",db.queryForObject("SELECT verify_state FROM eotp_phone_challenges WHERE challenge_id=?",String.class,id(c)));
        assertEquals(400,verify(c));org.mockito.Mockito.verify(provider,times(1)).verify(anyString(),anyString(),anyString());
    }
    @Test void profileEmailStillUsesExistingSmtpDelivery() throws Exception {
        mvc.perform(post("/api/v1/account/verification/request").header("Authorization",auth).contentType("application/json")
                .content("{\"channel\":\"EMAIL\"}")).andExpect(status().isOk());
        org.mockito.Mockito.verify(legacy).send(eq("EMAIL"),anyString(),matches("[0-9]{6}"));verifyNoInteractions(provider);
    }
    @Test void checkoutProofIsBoundToReservationAndDoesNotVerifyProfile() throws Exception {
        UUID reservation=hold();String path="/api/v1/bookings/"+reservation+"/contact-verification";var c=start(path);
        assertEquals(403,verify(c));assertEquals(200,verify(c,path,auth));
        mvc.perform(get(path).header("Authorization",auth)).andExpect(jsonPath("$.verification.targetValue").value(PHONE));
        assertNull(db.queryForObject("SELECT phone_verified_at FROM users WHERE id=?",Timestamp.class,owner));
    }
    @Test void expiredHoldAndExpiryDuringProviderCallDoNotAcquireCheckoutProof() throws Exception {
        UUID reservation=hold();String path="/api/v1/bookings/"+reservation+"/contact-verification";var c=start(path);
        doAnswer(call->{db.update("UPDATE reservations SET hold_expires_at=now()-interval '1 second' WHERE id=?",reservation);return null;})
                .when(provider).verify(anyString(),anyString(),anyString());
        assertEquals(409,verify(c,path,auth));assertNull(db.queryForObject("SELECT verified_at FROM account_verification_challenges WHERE id=?",Timestamp.class,id(c)));
    }
    @Test void profileCanChangeDuringProviderHttpWithoutLocksAndLateSuccessIsRejected() throws Exception {
        var c=request();doAnswer(call->{
            assertFalse(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive());
            db.update("UPDATE users SET phone='+84987654321' WHERE id=?",owner);return null;
        }).when(provider).verify(anyString(),anyString(),anyString());
        assertEquals(400,verify(c));assertNull(db.queryForObject("SELECT phone_verified_at FROM users WHERE id=?",Timestamp.class,owner));
        assertEquals("UNKNOWN",db.queryForObject("SELECT verify_state FROM eotp_phone_challenges WHERE challenge_id=?",String.class,id(c)));
    }
    @Test void deadlineChangingDuringProviderHttpIsRecheckedInFinalTransaction() throws Exception {
        var c=request();doAnswer(call->{db.update("UPDATE account_verification_challenges SET expires_at=clock_timestamp()-interval '1 second' WHERE id=?",id(c));return null;})
                .when(provider).verify(anyString(),anyString(),anyString());
        assertEquals(400,verify(c));assertNull(db.queryForObject("SELECT verified_at FROM account_verification_challenges WHERE id=?",Timestamp.class,id(c)));
    }
    @Test void requestIdCannotBeAttachedToAnotherLocalChallenge() throws Exception {
        var c=request();assertEquals(200,verify(c));db.update("UPDATE account_verification_challenges SET created_at=now()-interval '61 seconds' WHERE id=?",id(c));
        mvc.perform(post("/api/v1/account/verification/request").header("Authorization",auth).contentType("application/json")
                .content(json.writeValueAsBytes(Map.of("channel","PHONE","targetValue",PHONE)))).andExpect(status().isConflict());
        assertEquals(1,db.queryForObject("SELECT count(*) FROM eotp_phone_challenges WHERE request_id=?",Integer.class,REQUEST));
        assertEquals(1,db.queryForObject("SELECT count(*) FROM account_verification_challenges WHERE user_id=? AND verified_at IS NOT NULL",Integer.class,owner));
    }
    @Test void latePollCannotDowngradeTerminalCallback() throws Exception {
        var c=request();when(provider.status(REQUEST)).thenAnswer(call->{
            assertFalse(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive());
            assertEquals(200,callback(callbackBody("sent",PHONE),0,null,REQUEST));
            return new EotpClient.Delivery(REQUEST,"queued");
        });
        mvc.perform(get(deliveryPath(c)).header("Authorization",auth)).andExpect(jsonPath("$.status").value("sent"));
    }
    @Test void secondaryNotificationAndAuditFailuresDoNotMisreportCommittedProof() throws Exception {
        var c=request();doThrow(new IllegalStateException("fixture secondary failure")).when(notifications)
                .recordNotification(any(),anyString(),anyString(),anyString(),anyString(),anyString(),nullable(UUID.class),anyString(),anyBoolean());
        doThrow(new IllegalStateException("fixture secondary failure")).when(audits)
                .record(any(),anyString(),nullable(UUID.class),anyString(),anyString(),anyString(),anyMap());
        assertEquals(200,verify(c));assertNotNull(db.queryForObject("SELECT phone_verified_at FROM users WHERE id=?",Timestamp.class,owner));
    }
    @Test void emailProofAlsoSurvivesFailureOfSecondaryNotification() throws Exception {
        final String[] code=new String[1];doAnswer(call->{code[0]=call.getArgument(2);return null;})
                .when(legacy).send(eq("EMAIL"),anyString(),anyString());
        JsonNode c=json.readTree(mvc.perform(post("/api/v1/account/verification/request").header("Authorization",auth).contentType("application/json")
                .content("{\"channel\":\"EMAIL\"}")).andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
        doThrow(new IllegalStateException("fixture secondary failure")).when(notifications)
                .recordNotification(any(),anyString(),anyString(),anyString(),anyString(),anyString(),nullable(UUID.class),anyString(),anyBoolean());
        mvc.perform(post("/api/v1/account/verification/verify").header("Authorization",auth).contentType("application/json")
                .content(json.writeValueAsBytes(Map.of("challengeId",id(c),"otpCode",code[0])))).andExpect(status().isOk());
        assertNotNull(db.queryForObject("SELECT email_verified_at FROM users WHERE id=?",Timestamp.class,owner));verifyNoInteractions(provider);
    }
    @Test void validCallbackDatabaseFailureRemainsRetryableAndDoesNotPartiallyChangeDelivery() throws Exception {
        var c=request();db.execute("CREATE FUNCTION eotp_callback_fail() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture callback retry'; END $$");
        db.execute("CREATE TRIGGER eotp_callback_fail BEFORE UPDATE OF delivery_status ON eotp_phone_challenges FOR EACH ROW EXECUTE FUNCTION eotp_callback_fail()");
        try {assertTrue(callback(callbackBody("sent",PHONE),0,null,REQUEST)>=400);
            assertEquals("queued",db.queryForObject("SELECT delivery_status FROM eotp_phone_challenges WHERE challenge_id=?",String.class,id(c)));}
        finally {db.execute("DROP TRIGGER eotp_callback_fail ON eotp_phone_challenges");db.execute("DROP FUNCTION eotp_callback_fail()");}
        assertEquals(200,callback(callbackBody("sent",PHONE),0,null,REQUEST));
    }

    JsonNode zalo(String path) throws Exception {
        when(provider.send(PHONE,"zalo")).thenAnswer(call->{
            assertFalse(org.springframework.transaction.support.TransactionSynchronizationManager.isActualTransactionActive());
            return new EotpClient.Sent(REQUEST,"queued",300,"zalo");
        });
        return json.readTree(mvc.perform(post(path+"/request").header("Authorization",auth).contentType("application/json")
                .content(json.writeValueAsBytes(Map.of("channel","PHONE","targetValue",PHONE,"phoneCountry","VN","deliveryChannel","zalo"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray());
    }
    @Test void discoveryRequiresAuthenticationAndDoesNotCacheCredentialsOrChannels() throws Exception {
        mvc.perform(get("/api/v1/account/verification/phone-channels")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/account/verification/phone-channels").header("Authorization",auth))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control","no-store"))
                .andExpect(jsonPath("$.enabled").value(true)).andExpect(jsonPath("$.channels[0]").value("sms"))
                .andExpect(jsonPath("$.channels[1]").value("zalo"));verifyNoInteractions(provider);
    }
    @Test void zaloProfilePersistsRouteAndUsesServerVerificationWithoutSms() throws Exception {
        var c=zalo("/api/v1/account/verification");
        assertEquals("zalo",db.queryForObject("SELECT delivery_channel FROM eotp_phone_challenges WHERE challenge_id=?",String.class,id(c)));
        when(provider.status(REQUEST,"zalo")).thenReturn(new EotpClient.Delivery(REQUEST,"sent","zalo"));
        mvc.perform(get(deliveryPath(c)).header("Authorization",auth)).andExpect(jsonPath("$.channel").value("zalo")).andExpect(jsonPath("$.status").value("sent"));
        assertNull(db.queryForObject("SELECT phone_verified_at FROM users WHERE id=?",Timestamp.class,owner));assertEquals(200,verify(c));
        assertNotNull(db.queryForObject("SELECT phone_verified_at FROM users WHERE id=?",Timestamp.class,owner));
        org.mockito.Mockito.verify(provider,never()).send(PHONE);org.mockito.Mockito.verify(provider,never()).status(REQUEST);
    }
    @Test void zaloCheckoutRetainsReservationBoundProof() throws Exception {
        UUID reservation=hold();String path="/api/v1/bookings/"+reservation+"/contact-verification";var c=zalo(path);
        assertEquals(403,verify(c));assertEquals(200,verify(c,path,auth));
        mvc.perform(get(path).header("Authorization",auth)).andExpect(jsonPath("$.verification.targetValue").value(PHONE));
        assertNull(db.queryForObject("SELECT phone_verified_at FROM users WHERE id=?",Timestamp.class,owner));org.mockito.Mockito.verify(provider,never()).send(PHONE);
    }
    @Test void switchingFromFailedZaloToSmsKeepsSharedPhoneCooldownAndNeverSendsFallback() throws Exception {
        when(provider.send(PHONE,"zalo")).thenThrow(new EotpClient.Failure("zalo_failed"));
        mvc.perform(post("/api/v1/account/verification/request").header("Authorization",auth).contentType("application/json")
                .content(json.writeValueAsBytes(Map.of("channel","PHONE","targetValue",PHONE,"deliveryChannel","zalo")))).andExpect(status().isBadGateway());
        mvc.perform(post("/api/v1/account/verification/request").header("Authorization",auth).contentType("application/json")
                .content(json.writeValueAsBytes(Map.of("channel","PHONE","targetValue",PHONE,"deliveryChannel","sms")))).andExpect(status().isConflict());
        org.mockito.Mockito.verify(provider,times(1)).send(PHONE,"zalo");org.mockito.Mockito.verify(provider,never()).send(PHONE);
    }
    @Test void invalidDeliveryChannelsAndEmailWithZaloCannotExpireExistingChallengeOrReachProvider() throws Exception {
        var c=request();clearInvocations(provider);
        for(String route:List.of("both","zalo_then_sms","ZALO","email",""))
            mvc.perform(post("/api/v1/account/verification/request").header("Authorization",auth).contentType("application/json")
                    .content(json.writeValueAsBytes(Map.of("channel","PHONE","targetValue",PHONE,"deliveryChannel",route)))).andExpect(status().isBadRequest());
        mvc.perform(post("/api/v1/account/verification/request").header("Authorization",auth).contentType("application/json")
                .content("{\"channel\":\"EMAIL\",\"deliveryChannel\":\"zalo\"}")).andExpect(status().isBadRequest());
        assertTrue(db.queryForObject("SELECT expires_at>now() FROM account_verification_challenges WHERE id=?",Boolean.class,id(c)));verifyNoInteractions(provider);
    }
    @Test void callbacksAndPollingMustMatchPersistedZaloRoute() throws Exception {
        var c=zalo("/api/v1/account/verification");assertEquals(200,callback(callbackBody("sent",PHONE),0,null,REQUEST));
        assertEquals("queued",db.queryForObject("SELECT delivery_status FROM eotp_phone_challenges WHERE challenge_id=?",String.class,id(c)));
        when(provider.status(REQUEST,"zalo")).thenReturn(new EotpClient.Delivery(REQUEST,"sent","sms"));
        mvc.perform(get(deliveryPath(c)).header("Authorization",auth)).andExpect(jsonPath("$.status").value("queued"));
        assertEquals(200,callback(callbackBody("sent",PHONE).replace("sms","zalo"),0,null,REQUEST));
        assertEquals("sent",db.queryForObject("SELECT delivery_status FROM eotp_phone_challenges WHERE challenge_id=?",String.class,id(c)));
        assertNull(db.queryForObject("SELECT phone_verified_at FROM users WHERE id=?",Timestamp.class,owner));
    }
    @Test void legacyMetadataDefaultsToSmsAndRejectsUnknownStoredRoutes() throws Exception {
        var c=request();assertEquals("sms",db.queryForObject("SELECT delivery_channel FROM eotp_phone_challenges WHERE challenge_id=?",String.class,id(c)));
        db.update("DELETE FROM eotp_phone_challenges WHERE challenge_id=?",id(c));
        db.update("INSERT INTO eotp_phone_challenges(challenge_id,credential_fingerprint) VALUES(?,?)",id(c),"fixture");
        assertEquals("sms",db.queryForObject("SELECT delivery_channel FROM eotp_phone_challenges WHERE challenge_id=?",String.class,id(c)));
        assertThrows(org.springframework.dao.DataIntegrityViolationException.class,()->db.update("UPDATE eotp_phone_challenges SET delivery_channel='both' WHERE challenge_id=?",id(c)));
    }
    private String callbackBody(String status,String phone) throws Exception{return json.writeValueAsString(Map.of("request_id",REQUEST,"status",status,"channel","sms","phone_e164",phone));}
    private int callback(String body,int offset,String sig,String id) throws Exception {
        String ts=Long.toString(Instant.now().getEpochSecond()+offset);
        if(sig==null){Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(CALLBACK.getBytes(StandardCharsets.UTF_8),"HmacSHA256"));sig="sha256="+HexFormat.of().formatHex(mac.doFinal((ts+"."+body).getBytes(StandardCharsets.UTF_8)));}
        return mvc.perform(post("/api/v1/eotp/callback").header("X-Eotp-Timestamp",ts).header("X-Eotp-Signature",sig)
                .header("X-Eotp-Request-Id",id).contentType("application/json").content(body)).andReturn().getResponse().getStatus();
    }
    static final java.util.concurrent.atomic.AtomicInteger SLOTS=new java.util.concurrent.atomic.AtomicInteger();
    private UUID hold(){
        UUID group=UUID.fromString("a0000000-0000-0000-0000-000000000001"),tenant=UUID.fromString("00000000-0000-0000-0000-000000000001");
        Instant start=java.time.ZonedDateTime.now(java.time.ZoneId.of("Asia/Ho_Chi_Minh")).plusDays(35+SLOTS.incrementAndGet()).withHour(12).withMinute(0).withSecond(0).withNano(0).toInstant();
        db.update("INSERT INTO time_slots(group_id,slot_start,tenant_id,slot_end,total_capacity,status) VALUES(?,?,?,?,10,'OPEN')",group,Timestamp.from(start),tenant,Timestamp.from(start.plusSeconds(3600)));
        db.update("INSERT INTO slot_inventory(group_id,slot_start,tenant_id,held_count,confirmed_count,total_capacity) VALUES(?,?,?,0,0,10)",group,Timestamp.from(start),tenant);
        return bookings.holdSlot(HoldSlotRequest.builder().groupId(group).slotStart(start).userId(owner.toString()).priceLockToken(pricing.getPriceQuote(group,start,owner.toString()).getPriceLockToken()).build()).getReservationId();
    }
}
