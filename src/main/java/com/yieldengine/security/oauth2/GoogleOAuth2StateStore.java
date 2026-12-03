package com.yieldengine.security.oauth2;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.record.auth.GoogleOAuthRecords.PendingOAuthState;
import com.yieldengine.record.auth.GoogleOAuthRecords.VerifiedGoogleTicket;
import lombok.extern.slf4j.Slf4j;
import org.springframework.lang.Nullable;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/** Stores one-time authorization states and proof-bound session exchange tickets. */
@Slf4j
@Component
public class GoogleOAuth2StateStore {

    public static final Duration STATE_TTL = Duration.ofMinutes(10);
    public static final Duration TICKET_TTL = Duration.ofMinutes(2);
    private static final String STATE_KEY_PREFIX = "auth:google:state:";
    private static final String TICKET_KEY_PREFIX = "auth:google:ticket:";

    private final StringRedisTemplate redisTemplate;
    private final ObjectMapper objectMapper;
    private final Map<String, PendingOAuthState> fallbackStates = new ConcurrentHashMap<>();
    private final Map<String, VerifiedGoogleTicket> fallbackTickets = new ConcurrentHashMap<>();

    public GoogleOAuth2StateStore(
            @Nullable StringRedisTemplate redisTemplate,
            ObjectMapper objectMapper
    ) {
        this.redisTemplate = redisTemplate;
        this.objectMapper = objectMapper;
    }

    public void saveState(String state, PendingOAuthState payload) {
        saveEphemeral(STATE_KEY_PREFIX + state, payload, STATE_TTL, fallbackStates, state);
    }

    public PendingOAuthState consumeState(String state) {
        return consumeEphemeral(STATE_KEY_PREFIX + state, PendingOAuthState.class, fallbackStates, state);
    }

    public void saveTicket(String ticket, VerifiedGoogleTicket payload) {
        saveEphemeral(TICKET_KEY_PREFIX + ticket, payload, TICKET_TTL, fallbackTickets, ticket);
    }

    public VerifiedGoogleTicket consumeTicket(String ticket) {
        return consumeEphemeral(TICKET_KEY_PREFIX + ticket, VerifiedGoogleTicket.class, fallbackTickets, ticket);
    }

    private <T> void saveEphemeral(String redisKey, T payload, Duration ttl, Map<String, T> fallbackMap, String mapKey) {
        if (redisTemplate != null) {
            try {
                redisTemplate.opsForValue().set(redisKey, objectMapper.writeValueAsString(payload), ttl);
                return;
            } catch (Exception ex) {
                log.debug("Redis unavailable during Google OAuth state save, using memory fallback ({})", ex.getClass().getSimpleName());
            }
        }
        if (fallbackMap.size() > 256) {
            pruneExpired(fallbackMap);
        }
        fallbackMap.put(mapKey, payload);
    }

    private <T> T consumeEphemeral(String redisKey, Class<T> type, Map<String, T> fallbackMap, String mapKey) {
        if (redisTemplate != null) {
            try {
                String json = redisTemplate.opsForValue().getAndDelete(redisKey);
                if (json != null) {
                    return objectMapper.readValue(json, type);
                }
            } catch (Exception ex) {
                log.debug("Redis unavailable during Google OAuth state consume, checking memory fallback ({})", ex.getClass().getSimpleName());
            }
        }
        return fallbackMap.remove(mapKey);
    }

    private static <T> void pruneExpired(Map<String, T> map) {
        Instant now = Instant.now();
        map.entrySet().removeIf(entry -> {
            T val = entry.getValue();
            if (val instanceof PendingOAuthState s) {
                return s.expiresAt().isBefore(now);
            }
            if (val instanceof VerifiedGoogleTicket t) {
                return t.expiresAt().isBefore(now);
            }
            return false;
        });
    }}
