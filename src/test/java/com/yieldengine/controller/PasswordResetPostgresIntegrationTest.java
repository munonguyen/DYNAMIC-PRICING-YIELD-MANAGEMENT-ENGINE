package com.yieldengine.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.exception.OtpDeliveryException;
import com.yieldengine.record.auth.LoginRequest;
import com.yieldengine.record.auth.RegisterRequest;
import com.yieldengine.security.AuthContext;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.AuthService;
import com.yieldengine.service.ContactOtpDeliveryService;
import org.junit.jupiter.api.*;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import java.sql.Timestamp;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;

/** Actual HTTP/auth/BCrypt/session adapter and PostgreSQL; email delivery is an in-process fixture. */
@SpringBootTest(properties={
        "spring.config.import=optional:file:/tmp/arena-reset-no-env.properties",
        "payos.enabled=false", "elasticsearch.enabled=false", "app.mongodb.enabled=false",
        "management.health.mail.enabled=false", "spring.mail.username=", "spring.mail.password="
})
@ActiveProfiles("test")
@AutoConfigureMockMvc
class PasswordResetPostgresIntegrationTest {
    private static final String ROOT="/api/v1/auth/password-reset";
    private static final String OLD="FixtureOldPassword123!", NEXT="FixtureNewPassword456!";
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired AuthService auth;
    @Autowired PasswordEncoder encoder;
    @Autowired SessionStorePort sessions;
    @MockBean ContactOtpDeliveryService delivery;
    @MockBean JavaMailSender mail;
    final Map<String,String> codes=new ConcurrentHashMap<>();
    final AtomicInteger sent=new AtomicInteger();
    UUID owner;
    String email,username,firstToken,secondToken;

    @BeforeEach void setup() {
        codes.clear();sent.set(0);
        when(delivery.available("EMAIL")).thenReturn(true);
        doAnswer(call->{
            assertEquals("PASSWORD_RESET",call.getArgument(3));
            codes.put(call.getArgument(1),call.getArgument(2));sent.incrementAndGet();return null;
        }).when(delivery).send(eq("EMAIL"),anyString(),anyString(),eq("PASSWORD_RESET"));
        username="reset_"+UUID.randomUUID().toString().substring(0,8);email=username+"@example.test";
        var user=auth.register(new RegisterRequest(username,email,OLD,"Reset","Fixture",null));owner=user.id();
        jdbc.update("UPDATE users SET status='ACTIVE' WHERE id=?",owner);
        firstToken=auth.login(new LoginRequest(username,OLD)).accessToken();
        secondToken=auth.login(new LoginRequest(username,OLD)).accessToken();
        AuthContext.clear();
    }
    @AfterEach void clear(){sessions.revokeAllUserSessions(owner);AuthContext.clear();}

    @Test void successfulResetPersistsPasswordAndRevokesBothActualSessions() throws Exception {
        UUID id=request(email);
        String hash=jdbc.queryForObject("SELECT otp_sha256 FROM account_verification_challenges WHERE id=?",String.class,id);
        assertNotEquals(codes.get(email),hash);assertTrue(encoder.matches(codes.get(email),hash));
        jdbc.update("UPDATE users SET failed_login_attempts=5,locked_until=now()+interval '15 minutes' WHERE id=?",owner);
        assertEquals(204,complete(id,codes.get(email),NEXT));
        assertPassword(NEXT);assertFalse(encoder.matches(OLD,passwordHash()));
        assertEquals(0,jdbc.queryForObject("SELECT failed_login_attempts FROM users WHERE id=?",Integer.class,owner));
        assertNull(jdbc.queryForObject("SELECT locked_until FROM users WHERE id=?",Timestamp.class,owner));
        assertTrue(sessions.findSession(firstToken).isEmpty());assertTrue(sessions.findSession(secondToken).isEmpty());
        assertEquals(401,mvc.perform(get("/api/v1/account/checkout-contact").header("Authorization","Bearer "+firstToken)).andReturn().getResponse().getStatus());
        assertEquals(401,login(OLD));assertEquals(200,login(NEXT));
        assertNotNull(jdbc.queryForObject("SELECT verified_at FROM account_verification_challenges WHERE id=?",Timestamp.class,id));
    }

    @Test void wrongCodesCommitAttemptCountsAndFiveAttemptsBlockTheCorrectCode() throws Exception {
        UUID id=request(email);String valid=codes.get(email),wrong="000000".equals(valid)?"111111":"000000";
        for(int n=1;n<=5;n++){
            assertEquals(400,complete(id,wrong,NEXT));
            assertEquals(n,jdbc.queryForObject("SELECT attempts FROM account_verification_challenges WHERE id=?",Integer.class,id));
        }
        assertEquals(400,complete(id,valid,NEXT));assertPassword(OLD);assertTrue(sessions.findSession(firstToken).isPresent());
    }

    @Test void expiredAndAlreadyConsumedCodesCannotChangePasswordAgain() throws Exception {
        UUID id=request(email);String code=codes.get(email);
        jdbc.update("UPDATE account_verification_challenges SET expires_at=now()-interval '1 second' WHERE id=?",id);
        assertEquals(400,complete(id,code,NEXT));assertPassword(OLD);
        jdbc.update("UPDATE account_verification_challenges SET expires_at=now()+interval '60 seconds' WHERE id=?",id);
        assertEquals(204,complete(id,code,NEXT));
        assertTrue(complete(id,code,"FixtureDifferentPassword789!")>=400);assertPassword(NEXT);
    }

    @Test void concurrentCompletionUsesTheChallengeOnlyOnce() throws Exception {
        UUID id=request(email);String code=codes.get(email);int count=8;
        var pool=Executors.newFixedThreadPool(count);var start=new CountDownLatch(1);
        var results=new ArrayList<Future<Integer>>();
        try{
            for(int n=0;n<count;n++){final int attempt=n;results.add(pool.submit(()->{start.await();return complete(id,code,NEXT+attempt);}));}
            start.countDown();int successes=0;String winner=null;
            for(int n=0;n<count;n++){int status=results.get(n).get(30,TimeUnit.SECONDS);if(status==204){successes++;winner=NEXT+n;}else assertTrue(status==400||status==409,"Unexpected reset HTTP status "+status);}
            assertEquals(1,successes,"One delivered OTP must permit only one password change");assertPassword(winner);
        }finally{pool.shutdownNow();}
        assertEquals(1,jdbc.queryForObject("SELECT attempts FROM account_verification_challenges WHERE id=?",Integer.class,id));
        assertTrue(sessions.findSession(firstToken).isEmpty());
    }

    @Test void knownUnknownInactiveAndThrottledRequestsKeepTheSameEnvelope() throws Exception {
        JsonNode known=requestBody(email),unknown=requestBody("missing-"+UUID.randomUUID()+"@example.test");
        JsonNode throttled=requestBody(email);
        jdbc.update("UPDATE users SET status='INACTIVE',deactivated_at=now() WHERE id=?",owner);JsonNode inactive=requestBody(email);
        for(JsonNode response:List.of(known,unknown,throttled,inactive)){
            var fields=new HashSet<String>();response.fieldNames().forEachRemaining(fields::add);
            assertEquals(Set.of("challengeId","expiresInSeconds"),fields);UUID.fromString(response.path("challengeId").asText());assertEquals(300,response.path("expiresInSeconds").asInt());
        }
        assertEquals(1,sent.get());assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM account_verification_challenges WHERE user_id=?",Integer.class,owner));
    }

    @Test void unavailableOrFailedDeliveryNeverCreatesAUsableReset() throws Exception {
        when(delivery.available("EMAIL")).thenReturn(false);request(email);assertEquals(0,sent.get());
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM account_verification_challenges WHERE user_id=?",Integer.class,owner));
        when(delivery.available("EMAIL")).thenReturn(true);
        doThrow(new OtpDeliveryException()).when(delivery).send(eq("EMAIL"),eq(email),anyString(),eq("PASSWORD_RESET"));
        UUID publicId=request(email);
        UUID actualId=jdbc.queryForObject("SELECT id FROM account_verification_challenges WHERE user_id=?",UUID.class,owner);
        assertNotEquals(publicId,actualId);
        assertEquals(Boolean.FALSE,jdbc.queryForObject("SELECT externally_delivered FROM account_verification_challenges WHERE id=?",Boolean.class,actualId));
        assertTrue(complete(actualId,"123456",NEXT)>=400);assertPassword(OLD);
    }

    @Test void resendingInvalidatesTheFirstChallenge() throws Exception {
        UUID first=request(email);String oldCode=codes.get(email);
        jdbc.update("UPDATE account_verification_challenges SET created_at=now()-interval '61 seconds' WHERE id=?",first);
        UUID second=request(email);assertNotEquals(first,second);assertEquals(2,sent.get());
        assertEquals(400,complete(first,oldCode,NEXT));assertPassword(OLD);
        assertEquals(204,complete(second,codes.get(email),NEXT));assertPassword(NEXT);
    }

    @Test void changedEmailAndDeactivatedAccountInvalidateAnOutstandingChallenge() throws Exception {
        UUID id=request(email);String code=codes.get(email);
        jdbc.update("UPDATE users SET email=? WHERE id=?","changed-"+UUID.randomUUID()+"@example.test",owner);
        assertEquals(400,complete(id,code,NEXT));assertPassword(OLD);
        jdbc.update("UPDATE users SET email=?,status='INACTIVE',deactivated_at=now() WHERE id=?",email,owner);
        assertEquals(400,complete(id,code,NEXT));assertPassword(OLD);
    }

    @ParameterizedTest @ValueSource(strings={"PROFILE","REGISTRATION"})
    void anotherOtpPurposeCannotAuthorizePasswordReset(String purpose) throws Exception {
        UUID id=request(email);jdbc.update("UPDATE account_verification_challenges SET purpose=? WHERE id=?",purpose,id);
        assertEquals(400,complete(id,codes.get(email),NEXT));assertPassword(OLD);
    }

    @Test void concurrentRequestsDeliverOneCodeAndHideCooldownResponses() throws Exception {
        var pool=Executors.newFixedThreadPool(6);var gate=new CountDownLatch(1);var results=new ArrayList<Future<UUID>>();
        try{
            for(int n=0;n<6;n++)results.add(pool.submit(()->{gate.await();return request(email);}));
            gate.countDown();for(var f:results)assertNotNull(f.get(30,TimeUnit.SECONDS));
        }finally{pool.shutdownNow();}
        assertEquals(1,sent.get());assertEquals(1,jdbc.queryForObject("SELECT count(*) FROM account_verification_challenges WHERE user_id=?",Integer.class,owner));
    }

    @Test void malformedRequestsAndAnUnknownChallengeDoNotChangeCredentials() throws Exception {
        assertEquals(400,mvc.perform(post(ROOT+"/request").contentType("application/json").content("{\"email\":\"invalid\"}")).andReturn().getResponse().getStatus());
        assertEquals(400,complete(UUID.randomUUID(),"123456",NEXT));
        UUID id=request(email);assertEquals(400,complete(id,codes.get(email),"short"));assertPassword(OLD);
    }

    @Test void completionErrorsCannotDistinguishRealAndDummyRequestIds() throws Exception {
        UUID id=request(email);String valid=codes.get(email),wrong="000000".equals(valid)?"111111":"000000";
        JsonNode known=completionError(id,wrong),dummy=completionError(UUID.randomUUID(),wrong);
        for(String key:List.of("status","code","message"))assertEquals(dummy.path(key),known.path(key));
        jdbc.update("UPDATE account_verification_challenges SET expires_at=now()-interval '1 second' WHERE id=?",id);
        JsonNode expired=completionError(id,valid);
        for(String key:List.of("status","code","message"))assertEquals(dummy.path(key),expired.path(key));
        assertPassword(OLD);
    }

    @Test void concurrentWrongAttemptsPersistAndCannotExceedTheAttemptBudget() throws Exception {
        UUID id=request(email);String valid=codes.get(email),wrong="000000".equals(valid)?"111111":"000000";
        var pool=Executors.newFixedThreadPool(8);var gate=new CountDownLatch(1);var results=new ArrayList<Future<Integer>>();
        try{
            for(int n=0;n<8;n++)results.add(pool.submit(()->{gate.await();return complete(id,wrong,NEXT);}));
            gate.countDown();for(var f:results)assertEquals(400,f.get(30,TimeUnit.SECONDS));
        }finally{pool.shutdownNow();}
        assertEquals(5,jdbc.queryForObject("SELECT attempts FROM account_verification_challenges WHERE id=?",Integer.class,id));
        assertEquals(400,complete(id,valid,NEXT));assertPassword(OLD);
    }

    private JsonNode completionError(UUID id,String code)throws Exception {
        var response=mvc.perform(post(ROOT+"/complete").contentType("application/json").content(json.writeValueAsString(Map.of("challengeId",id,"otpCode",code,"newPassword",NEXT)))).andReturn().getResponse();
        assertEquals(400,response.getStatus());return json.readTree(response.getContentAsString());
    }

    private UUID request(String target)throws Exception{return UUID.fromString(requestBody(target).path("challengeId").asText());}
    private JsonNode requestBody(String target)throws Exception{
        var response=mvc.perform(post(ROOT+"/request").contentType("application/json").content(json.writeValueAsString(Map.of("email",target)))).andReturn().getResponse();
        assertEquals(202,response.getStatus());return json.readTree(response.getContentAsString());
    }
    private int complete(UUID id,String code,String password)throws Exception{
        return mvc.perform(post(ROOT+"/complete").contentType("application/json").content(json.writeValueAsString(Map.of("challengeId",id,"otpCode",code,"newPassword",password)))).andReturn().getResponse().getStatus();
    }
    private int login(String password)throws Exception{
        return mvc.perform(post("/api/v1/auth/login").contentType("application/json").content(json.writeValueAsString(Map.of("username",username,"password",password)))).andReturn().getResponse().getStatus();
    }
    private String passwordHash(){return jdbc.queryForObject("SELECT password_hash FROM users WHERE id=?",String.class,owner);}
    private void assertPassword(String password){assertTrue(encoder.matches(password,passwordHash()),"Persisted password differs from the expected result");}
}
