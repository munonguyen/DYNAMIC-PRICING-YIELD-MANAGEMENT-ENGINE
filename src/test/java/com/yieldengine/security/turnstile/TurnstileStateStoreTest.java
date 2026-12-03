package com.yieldengine.security.turnstile;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.TurnstileProperties;
import com.yieldengine.exception.AppException;
import com.yieldengine.utils.CryptoHashUtils;
import org.junit.jupiter.api.Test;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.jupiter.api.Assertions.*;

class TurnstileStateStoreTest {
    final ObjectMapper json=new ObjectMapper().findAndRegisterModules();
    final TurnstileProperties props=TurnstileVerifierTest.properties("memory");
    TurnstileStateStore.NativeState verified(String proof,String username,Instant expires){
        return new TurnstileStateStore.NativeState(CryptoHashUtils.sha256Hex(proof),CryptoHashUtils.sha256Hex(username),expires,true);
    }
    @Test void nativeProofRequiresVerifiedStateAndMatchingUsernameAndIsSingleUse(){
        var s=new TurnstileStateStore(props,null,json);var id=UUID.randomUUID();String proof="private-proof";
        assertNull(s.pollVerified(id,proof));
        assertThrows(AppException.class,()->s.consumeVerified(id,proof,"player"));
        s.saveVerified(id,verified(proof,"player",Instant.now().plusSeconds(120)));assertTrue(s.pollVerified(id,proof).verified());
        assertThrows(AppException.class,()->s.consumeVerified(id,"wrong-proof","player"));
        assertThrows(AppException.class,()->s.consumeVerified(id,proof,"another-player"));
        s.consumeVerified(id,proof,"player");assertThrows(AppException.class,()->s.consumeVerified(id,proof,"player"));
        assertThrows(AppException.class,()->s.saveVerified(id,verified(proof,"player",Instant.now().plusSeconds(120))));
    }
    @Test void nativeProofExpiresAndUnknownIdsCannotVerify(){
        var now=new AtomicReference<>(Instant.now());Clock clock=new Clock(){public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now.get();}};
        var s=new TurnstileStateStore(props,null,json,clock);var id=UUID.randomUUID();String proof="private-proof";
        s.saveVerified(id,verified(proof,"player",now.get().plusSeconds(30)));now.set(now.get().plusSeconds(31));
        assertNull(s.pollVerified(id,proof));assertThrows(AppException.class,()->s.consumeVerified(id,proof,"player"));
        assertThrows(AppException.class,()->s.saveVerified(UUID.randomUUID(),verified(proof,"player",now.get().minusSeconds(1))));
        assertThrows(AppException.class,()->s.saveVerified(UUID.randomUUID(),verified(proof,"player",now.get().plusSeconds(302))));
    }
    @Test void concurrentNativeProofConsumptionAllowsOneLogin() throws Exception {
        var s=new TurnstileStateStore(props,null,json);var id=UUID.randomUUID();String proof="private-proof";s.saveVerified(id,verified(proof,"player",Instant.now().plusSeconds(120)));ExecutorService pool=Executors.newFixedThreadPool(8);
        try{List<Callable<Boolean>> jobs=new ArrayList<>();for(int i=0;i<8;i++)jobs.add(()->{try{s.consumeVerified(id,proof,"player");return true;}catch(AppException e){return false;}});int accepted=0;for(var f:pool.invokeAll(jobs))if(f.get())accepted++;assertEquals(1,accepted);}finally{pool.shutdownNow();}
    }
    @Test void redisModeNeverFallsBackToMemoryOnUnavailability(){
        assertThrows(IllegalStateException.class,()->new TurnstileStateStore(TurnstileVerifierTest.properties("redis"),null,json,"",0));
        var s=new TurnstileStateStore(TurnstileVerifierTest.properties("redis"),null,json);
        assertEquals("AUTH_TURNSTILE_UNAVAILABLE",assertThrows(AppException.class,()->s.reserveValidatedToken("a")).getErrorCode());
        assertThrows(AppException.class,()->s.saveVerified(UUID.randomUUID(),verified("proof","player",Instant.now().plusSeconds(120))));
        assertThrows(AppException.class,()->s.authorizeRegistrationEmail("player","password"));
    }
    @Test void pendingRegistrationApprovalBindsCredentialsExpiresAndHasBoundedResends(){
        var now=new AtomicReference<>(Instant.now());Clock clock=new Clock(){public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now.get();}};
        var s=new TurnstileStateStore(props,null,json,clock);
        assertFalse(s.consumeRegistrationEmailApproval("player","password"));s.authorizeRegistrationEmail("player","password");
        assertFalse(s.consumeRegistrationEmailApproval("other","password"));assertFalse(s.consumeRegistrationEmailApproval("player","wrong"));
        for(int i=0;i<5;i++)assertTrue(s.consumeRegistrationEmailApproval("player","password"));
        assertFalse(s.consumeRegistrationEmailApproval("player","password"));s.authorizeRegistrationEmail("player","password");now.set(now.get().plusSeconds(301));
        assertFalse(s.consumeRegistrationEmailApproval("player","password"));
    }
    @Test void enabledConfigurationRejectsMissingKeysDummyKeysAndUnapprovedPublicUrl(){
        assertThrows(IllegalArgumentException.class,()->new TurnstileProperties(true,"","","arenapulse.online","https://arenapulse.online",5000,"redis"));
        assertThrows(IllegalArgumentException.class,()->new TurnstileProperties(true,"1x00000000000000000000AA","fixture-secret","arenapulse.online","https://arenapulse.online",5000,"redis"));
        assertThrows(IllegalArgumentException.class,()->new TurnstileProperties(true,"fixture-site","fixture-secret","arenapulse.online","https://attacker.example",5000,"redis"));
        assertThrows(IllegalArgumentException.class,()->new TurnstileProperties(true,"fixture-site","fixture-secret","localhost","https://localhost",5000,"redis"));
        assertFalse(new TurnstileProperties(false,"","","arenapulse.online","https://arenapulse.online",5000,"redis").isEnabled());
        assertFalse(props.toString().contains("fixture-server-secret"));
    }
}
