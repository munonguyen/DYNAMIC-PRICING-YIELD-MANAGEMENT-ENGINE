package com.yieldengine.security.turnstile;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.TurnstileProperties;
import com.yieldengine.utils.CryptoHashUtils;
import jakarta.annotation.PreDestroy;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Component;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** Atomic replay/native-proof persistence. Redis setup and registration continuation have separate owners. */
@Component
public class TurnstileStateStore {
    public static final int NATIVE_TTL_SECONDS = 300;
    private static final int CAPACITY = 4096;
    private static final Duration REPLAY_TTL = Duration.ofMinutes(6);
    private static final DefaultRedisScript<Long> SAVE_NATIVE = new DefaultRedisScript<>(
            "if redis.call('EXISTS',KEYS[2])==1 then return 0 end; "
            + "if redis.call('SET',KEYS[1],ARGV[1],'PX',ARGV[2],'NX') then return 1 else return 0 end", Long.class);
    private static final DefaultRedisScript<Long> CONSUME_NATIVE = new DefaultRedisScript<>(
            "local v=redis.call('GET',KEYS[1]); if not v or redis.call('EXISTS',KEYS[2])==1 then return 0 end; "
            + "local s=cjson.decode(v); if not s.verified or s.proofHash~=ARGV[1] or s.usernameHash~=ARGV[2] "
            + "or (s.action or 'login')~=ARGV[3] then return 0 end; "
            + "redis.call('SET',KEYS[2],'1','EX',360); redis.call('DEL',KEYS[1]); return 1", Long.class);
    private final TurnstileProperties properties;
    private final TurnstileRedisAccess redis;
    private final ObjectMapper json;
    private final Clock clock;
    private final RegistrationEmailApprovalStore emailApprovals;
    private final Map<String, Instant> usedTokens = new HashMap<>();
    private final Map<UUID, NativeState> nativeStates = new HashMap<>();
    private final Map<UUID, Instant> usedNative = new HashMap<>();

    public record NativeState(String proofHash, String usernameHash, Instant expiresAt,
                              boolean verified, String action) {
        public NativeState {
            action = TurnstileAction.fromValue(action).value();
        }
        public NativeState(String proofHash, String usernameHash, Instant expiresAt, boolean verified) {
            this(proofHash, usernameHash, expiresAt, verified, "login");
        }
    }

    @Autowired
    public TurnstileStateStore(TurnstileProperties properties, @Nullable StringRedisTemplate shared,
                               ObjectMapper json, @Value("${TURNSTILE_REDIS_HOST:}") String host,
                               @Value("${TURNSTILE_REDIS_PORT:0}") int port) {
        this(properties, new TurnstileRedisAccess(shared, host, port,
                (properties.isEnabled() || properties.isRegistrationEnabled()) && properties.isRedisStore()), json, Clock.systemUTC());
    }
    public TurnstileStateStore(TurnstileProperties properties, @Nullable StringRedisTemplate redis, ObjectMapper json) {
        this(properties, redis, json, Clock.systemUTC());
    }
    TurnstileStateStore(TurnstileProperties properties, StringRedisTemplate redis, ObjectMapper json, Clock clock) {
        this(properties, new TurnstileRedisAccess(redis), json, clock);
    }
    private TurnstileStateStore(TurnstileProperties properties, TurnstileRedisAccess redis, ObjectMapper json, Clock clock) {
        this.properties = properties;
        this.redis = redis;
        this.json = json;
        this.clock = clock;
        this.emailApprovals = new RegistrationEmailApprovalStore(properties, redis, clock);
    }

    public boolean isTokenUsed(String token) {
        String hash = CryptoHashUtils.sha256Hex(token);
        if (properties.isRedisStore()) return redis.execute(store -> {
            Boolean used = store.hasKey(TurnstileStateKeys.token(hash));
            if (used == null) throw TurnstileErrors.unavailable();
            return used;
        });
        synchronized (this) { prune(); return usedTokens.containsKey(hash); }
    }

    public void reserveValidatedToken(String token) {
        String hash = CryptoHashUtils.sha256Hex(token);
        if (properties.isRedisStore()) {
            redis.execute(store -> {
                Boolean saved = store.opsForValue().setIfAbsent(TurnstileStateKeys.token(hash), "1", REPLAY_TTL);
                if (saved == null) throw TurnstileErrors.unavailable();
                if (!saved) throw TurnstileErrors.invalid();
                return true;
            });
            return;
        }
        synchronized (this) {
            prune();
            if (usedTokens.containsKey(hash)) throw TurnstileErrors.invalid();
            if (usedTokens.size() >= CAPACITY) throw TurnstileErrors.unavailable();
            usedTokens.put(hash, clock.instant().plus(REPLAY_TTL));
        }
    }

    public void saveVerified(UUID id, NativeState state) {
        Duration ttl = Duration.between(clock.instant(), state.expiresAt());
        if (id == null || !state.verified() || ttl.isNegative() || ttl.isZero()
                || ttl.compareTo(Duration.ofSeconds(NATIVE_TTL_SECONDS)) > 0) throw TurnstileErrors.invalid();
        if (properties.isRedisStore()) {
            String value = encode(state);
            redis.execute(store -> {
                Long saved = store.execute(SAVE_NATIVE,
                        List.of(TurnstileStateKeys.nativeProof(id), TurnstileStateKeys.usedNative(id)),
                        value, String.valueOf(Math.max(1, ttl.toMillis())));
                if (!Long.valueOf(1).equals(saved)) throw TurnstileErrors.invalid();
                return true;
            });
            return;
        }
        synchronized (this) {
            prune();
            if (nativeStates.containsKey(id) || usedNative.containsKey(id)) throw TurnstileErrors.invalid();
            if (nativeStates.size() >= CAPACITY) throw TurnstileErrors.unavailable();
            nativeStates.put(id, state);
        }
    }

    public NativeState pollVerified(UUID id, String proof) {
        if (id == null || proof == null) return null;
        NativeState state;
        if (properties.isRedisStore()) state = redis.execute(store -> decode(
                store.opsForValue().get(TurnstileStateKeys.nativeProof(id))));
        else { synchronized (this) { state = nativeStates.get(id); } }
        return state != null && state.expiresAt().isAfter(clock.instant())
                && CryptoHashUtils.constantTimeEquals(state.proofHash(), CryptoHashUtils.sha256Hex(proof)) ? state : null;
    }

    public void consumeVerified(UUID id, String proof, String username) {
        consumeVerified(id, proof, username, TurnstileAction.LOGIN);
    }
    public void consumeVerified(UUID id, String proof, String username, TurnstileAction action) {
        String userHash = TurnstileNativeTickets.usernameHash(username);
        NativeState state = pollVerified(id, proof);
        if (!matches(state, userHash, action)) throw TurnstileErrors.invalid();
        if (properties.isRedisStore()) {
            redis.execute(store -> {
                Long consumed = store.execute(CONSUME_NATIVE,
                        List.of(TurnstileStateKeys.nativeProof(id), TurnstileStateKeys.usedNative(id)),
                        state.proofHash(), userHash, action.value());
                if (!Long.valueOf(1).equals(consumed)) throw TurnstileErrors.invalid();
                return true;
            });
            return;
        }
        synchronized (this) {
            prune();
            if (!matches(pollVerified(id, proof), userHash, action)) throw TurnstileErrors.invalid();
            if (usedNative.size() >= CAPACITY) throw TurnstileErrors.unavailable();
            usedNative.put(id, clock.instant().plus(REPLAY_TTL));
            nativeStates.remove(id);
        }
    }

    public void authorizeRegistrationEmail(String username, String password) { emailApprovals.authorize(username, password); }
    public boolean consumeRegistrationEmailApproval(String username, String password) { return emailApprovals.consume(username, password); }
    private boolean matches(NativeState state, String userHash, TurnstileAction action) {
        return state != null && state.verified() && action.value().equals(state.action())
                && CryptoHashUtils.constantTimeEquals(state.usernameHash(), userHash);
    }
    private String encode(NativeState state) {
        try { return json.writeValueAsString(state); }
        catch (JsonProcessingException failure) { throw TurnstileErrors.unavailable(); }
    }
    private NativeState decode(String value) {
        if (value == null) return null;
        try { return json.readValue(value, NativeState.class); }
        catch (JsonProcessingException failure) { throw TurnstileErrors.unavailable(); }
    }
    private void prune() {
        Instant now = clock.instant();
        usedTokens.entrySet().removeIf(entry -> !entry.getValue().isAfter(now));
        nativeStates.entrySet().removeIf(entry -> !entry.getValue().expiresAt().isAfter(now));
        usedNative.entrySet().removeIf(entry -> !entry.getValue().isAfter(now));
    }
    @PreDestroy void close() { redis.close(); }
}
