package com.yieldengine.security.oauth2;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.record.auth.GoogleOAuthRecords.VerifiedGoogleTicket;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.RedisConnectionFailureException;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.time.Instant;
import java.util.ArrayList;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class GoogleOAuth2StateStoreTest {

    @Test
    void onlyOneConcurrentConsumerCanRedeemAMemoryTicket() throws Exception {
        var store = new GoogleOAuth2StateStore(null, new ObjectMapper());
        var ticket = ticket();
        store.saveTicket("fixture-ticket", ticket);
        var pool = Executors.newFixedThreadPool(8);
        try {
            var consumers = new ArrayList<Callable<Boolean>>();
            for (int i = 0; i < 24; i++) consumers.add(() -> store.consumeTicket("fixture-ticket") != null);
            long redeemed = 0;
            for (var result : pool.invokeAll(consumers)) if (result.get()) redeemed++;
            assertEquals(1, redeemed);
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    @SuppressWarnings("unchecked")
    void consumesRedisTicketAtomicallyAndDoesNotKeepAReplayableMemoryCopy() throws Exception {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        ValueOperations<String, String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        var mapper = new ObjectMapper().findAndRegisterModules();
        var ticket = ticket();
        when(values.getAndDelete("auth:google:ticket:fixture-ticket"))
                .thenReturn(mapper.writeValueAsString(ticket)).thenReturn(null);
        var store = new GoogleOAuth2StateStore(redis, mapper);
        store.saveTicket("fixture-ticket", ticket);
        assertEquals(ticket, store.consumeTicket("fixture-ticket"));
        assertNull(store.consumeTicket("fixture-ticket"));
        verify(values, times(2)).getAndDelete("auth:google:ticket:fixture-ticket");
    }

    @Test
    @SuppressWarnings("unchecked")
    void redisOutageFallsBackToSingleUseMemoryTicket() {
        StringRedisTemplate redis = mock(StringRedisTemplate.class);
        ValueOperations<String, String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        doThrow(new RedisConnectionFailureException("fixture outage"))
                .when(values).set(anyString(), anyString(), any(java.time.Duration.class));
        when(values.getAndDelete(anyString())).thenThrow(new RedisConnectionFailureException("fixture outage"));
        var store = new GoogleOAuth2StateStore(redis, new ObjectMapper().findAndRegisterModules());
        var ticket = ticket();
        store.saveTicket("fixture-ticket", ticket);
        assertEquals(ticket, store.consumeTicket("fixture-ticket"));
        assertNull(store.consumeTicket("fixture-ticket"));
    }

    private static VerifiedGoogleTicket ticket() {
        return new VerifiedGoogleTicket("fixture@gmail.com", "Fixture", "Player", "Fixture Player",
                "fixture-proof-hash", Instant.now().plusSeconds(120));
    }
}
