package com.yieldengine.security.turnstile;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.TurnstileProperties;
import com.yieldengine.exception.AppException;
import com.yieldengine.utils.CryptoHashUtils;
import org.junit.jupiter.api.Test;
import java.time.Instant;
import java.util.UUID;
import static org.junit.jupiter.api.Assertions.*;

class RegistrationProofIsolationTest {
    final TurnstileProperties props=new TurnstileProperties(true,"fixture-site","fixture-secret","arenapulse.online","https://arenapulse.online",1000,"memory",true);
    final ObjectMapper json=new ObjectMapper().findAndRegisterModules();
    @Test void wrongPurposeCannotConsumeNativeProofAndReplayFails() {
        var store=new TurnstileStateStore(props,null,json);
        var id=UUID.randomUUID();
        store.saveVerified(id,new TurnstileStateStore.NativeState(CryptoHashUtils.sha256Hex("private-proof"),CryptoHashUtils.sha256Hex("player"),Instant.now().plusSeconds(60),true,"register"));
        assertThrows(AppException.class,()->store.consumeVerified(id,"private-proof","player",TurnstileAction.LOGIN));
        store.consumeVerified(id,"private-proof","player",TurnstileAction.REGISTER);
        assertThrows(AppException.class,()->store.consumeVerified(id,"private-proof","player",TurnstileAction.REGISTER));
    }
    @Test void signedPurposeCannotBeTamperedAndUrlFormatRemainsCompatible() throws Exception {
        var tickets=new TurnstileNativeTickets(props,json);var issued=tickets.issue("player",TurnstileAction.REGISTER);
        assertEquals("register",tickets.validate(issued.ticket().id(),issued.encoded()).action());
        var pieces=issued.encoded().split("\\.");
        var altered=java.util.Base64.getUrlEncoder().withoutPadding().encodeToString(new String(java.util.Base64.getUrlDecoder().decode(pieces[0]),java.nio.charset.StandardCharsets.UTF_8).replace("register","login").getBytes(java.nio.charset.StandardCharsets.UTF_8));
        assertThrows(AppException.class,()->tickets.validate(issued.ticket().id(),altered+"."+pieces[1]));
    }
}
