package com.yieldengine.security.turnstile;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.exception.AppException;
import com.yieldengine.utils.CryptoHashUtils;
import java.time.Instant;
import org.junit.jupiter.api.*;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import java.util.*;
import java.util.concurrent.*;
import static org.junit.jupiter.api.Assertions.*;

/** Real Redis, always on a disposable loopback port supplied by the isolated runner. */
class TurnstileRedisStoreTest {
    static LettuceConnectionFactory factory;
    static StringRedisTemplate redis;
    TurnstileStateStore a,b;
    @BeforeAll static void connect(){
        int port=Integer.getInteger("turnstile.redis.test.port",0);
        Assumptions.assumeTrue(port>0&&port!=6379,"Use run-backend-tests.py to supply an isolated Redis port");
        factory=new LettuceConnectionFactory("127.0.0.1",port);factory.afterPropertiesSet();factory.start();
        redis=new StringRedisTemplate(factory);redis.afterPropertiesSet();assertEquals("PONG",factory.getConnection().ping());
    }
    @AfterAll static void close(){if(factory!=null)factory.destroy();}
    @BeforeEach void stores(){var mapper=new ObjectMapper().findAndRegisterModules();a=new TurnstileStateStore(TurnstileVerifierTest.properties("redis"),redis,mapper);b=new TurnstileStateStore(TurnstileVerifierTest.properties("redis"),redis,mapper);}
    @Test void twoBackendInstancesReserveExactlyOneToken()throws Exception{
        String token="real-redis-test-"+UUID.randomUUID();ExecutorService pool=Executors.newFixedThreadPool(8);
        try{List<Callable<Boolean>> jobs=new ArrayList<>();for(int i=0;i<8;i++){final var s=i%2==0?a:b;jobs.add(()->{try{s.reserveValidatedToken(token);return true;}catch(AppException e){assertEquals("AUTH_TURNSTILE_INVALID",e.getErrorCode());return false;}});}int accepted=0;for(var f:pool.invokeAll(jobs))if(f.get())accepted++;assertEquals(1,accepted);}finally{pool.shutdownNow();}
    }
    @Test void nativeStateWorksAcrossNodesKeepsTtlAndStoresOnlyHashedProof(){
        var id=UUID.randomUUID();String proof="private-proof";String key="auth:{turnstile}:native:"+id;
        var value=new TurnstileStateStore.NativeState(CryptoHashUtils.sha256Hex(proof),CryptoHashUtils.sha256Hex("private-player"),Instant.now().plusSeconds(30),true);
        assertNull(b.pollVerified(id,proof));a.saveVerified(id,value);String raw=redis.opsForValue().get(key);
        assertNotNull(raw);assertFalse(raw.contains(proof));assertFalse(raw.contains("private-player"));assertTrue(b.pollVerified(id,proof).verified());
        Long ttl=redis.getExpire(key);assertNotNull(ttl);assertTrue(ttl>0&&ttl<=300);
        assertThrows(AppException.class,()->b.consumeVerified(id,"wrong-proof","private-player"));
        assertThrows(AppException.class,()->b.consumeVerified(id,proof,"other-player"));
        b.consumeVerified(id,proof,"private-player");assertThrows(AppException.class,()->a.consumeVerified(id,proof,"private-player"));
        assertThrows(AppException.class,()->a.saveVerified(id,value));
    }
    @Test void concurrentNativeConsumeAcrossNodesIssuesAtMostOneProof()throws Exception{
        var id=UUID.randomUUID();String proof="private-proof";a.saveVerified(id,new TurnstileStateStore.NativeState(CryptoHashUtils.sha256Hex(proof),CryptoHashUtils.sha256Hex("player"),Instant.now().plusSeconds(120),true));ExecutorService pool=Executors.newFixedThreadPool(8);
        try{List<Callable<Boolean>> jobs=new ArrayList<>();for(int i=0;i<8;i++){final var s=i%2==0?a:b;jobs.add(()->{try{s.consumeVerified(id,proof,"player");return true;}catch(AppException e){return false;}});}int accepted=0;for(var f:pool.invokeAll(jobs))if(f.get())accepted++;assertEquals(1,accepted);}finally{pool.shutdownNow();}
    }
    @Test void registrationResendApprovalIsSharedAndLimitedAcrossNodes(){
        String user="pending-"+UUID.randomUUID();a.authorizeRegistrationEmail(user,"password");
        assertFalse(b.consumeRegistrationEmailApproval(user,"wrong"));
        for(int i=0;i<5;i++)assertTrue((i%2==0?a:b).consumeRegistrationEmailApproval(user,"password"));
        assertFalse(b.consumeRegistrationEmailApproval(user,"password"));
    }
    @Test void dedicatedSecurityRedisDoesNotReplaceTheApplicationsSharedConnection(){
        var dedicated=new TurnstileStateStore(TurnstileVerifierTest.properties("redis"),null,new ObjectMapper().findAndRegisterModules(),"127.0.0.1",Integer.getInteger("turnstile.redis.test.port"));
        try{String token="dedicated-"+UUID.randomUUID();dedicated.reserveValidatedToken(token);assertTrue(a.isTokenUsed(token));assertThrows(AppException.class,()->a.reserveValidatedToken(token));}
        finally{dedicated.close();}
    }
}
