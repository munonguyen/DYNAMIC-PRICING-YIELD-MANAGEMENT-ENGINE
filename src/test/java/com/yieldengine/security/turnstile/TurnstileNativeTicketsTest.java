package com.yieldengine.security.turnstile;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.exception.AppException;
import org.junit.jupiter.api.Test;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;

class TurnstileNativeTicketsTest {
    final TurnstileNativeTickets tickets=new TurnstileNativeTickets(TurnstileVerifierTest.properties("memory"),new ObjectMapper().findAndRegisterModules());
    @Test void signedTicketBindsIdProofAndUsernameWithoutStoringPendingState(){
        var issued=tickets.issue(" player ");var value=tickets.validate(issued.ticket().id(),issued.encoded());
        assertEquals(issued.ticket(),value);assertEquals(TurnstileNativeTickets.usernameHash("player"),value.usernameHash());
        assertFalse(issued.encoded().contains(issued.proof()));assertFalse(issued.toString().contains(issued.proof()));
        assertThrows(AppException.class,()->tickets.validate(UUID.randomUUID(),issued.encoded()));
    }
    @Test void modifiedPayloadOrSignatureNeverValidates(){
        var issued=tickets.issue("player");String[] parts=issued.encoded().split("\\.");
        assertThrows(AppException.class,()->tickets.validate(issued.ticket().id(),"e30."+parts[1]));
        assertThrows(AppException.class,()->tickets.validate(issued.ticket().id(),parts[0]+".invalid-signature"));
        assertThrows(AppException.class,()->tickets.validate(issued.ticket().id(),issued.encoded()+".extra"));
    }
    @Test void malformedAndOversizedTicketsFailClosed(){
        for(String malformed:List.of("", "unsigned", "a.", ".b", "a=.b", "a.b.c", "a".repeat(2049)))
            assertThrows(AppException.class,()->tickets.validate(UUID.randomUUID(),malformed));
        assertThrows(AppException.class,()->tickets.issue(" "));
    }
}
