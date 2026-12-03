package com.yieldengine.security.turnstile;

import com.yieldengine.config.TurnstileProperties;
import com.yieldengine.exception.AppException;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashMap;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;

/** Bounded email-OTP continuation permission; it grants neither identity nor an authenticated session. */
final class RegistrationEmailApprovalStore {
    private static final Duration TTL = Duration.ofMinutes(5);
    private static final int RESENDS = 5;
    private static final int CAPACITY = 4096;
    private static final DefaultRedisScript<Long> CONSUME = new DefaultRedisScript<>(
            "local n=tonumber(redis.call('GET',KEYS[1]) or '0'); "
            + "if n<=0 then return 0 end; redis.call('DECR',KEYS[1]); return 1", Long.class);
    private final TurnstileProperties properties;
    private final TurnstileRedisAccess redis;
    private final Clock clock;
    private final Map<String, Approval> approvals = new HashMap<>();
    private record Approval(Instant expiresAt, int remaining) {}

    RegistrationEmailApprovalStore(TurnstileProperties properties, TurnstileRedisAccess redis, Clock clock) {
        this.properties = properties;
        this.redis = redis;
        this.clock = clock;
    }

    void authorize(String username, String password) {
        String key = fingerprint(username, password);
        if (properties.isRedisStore()) {
            redis.execute(store -> {
                store.opsForValue().set(TurnstileStateKeys.registrationEmail(key), String.valueOf(RESENDS), TTL);
                return true;
            });
            return;
        }
        synchronized (this) {
            approvals.entrySet().removeIf(entry -> !entry.getValue().expiresAt().isAfter(clock.instant()));
            if (approvals.size() >= CAPACITY && !approvals.containsKey(key)) throw TurnstileErrors.unavailable();
            approvals.put(key, new Approval(clock.instant().plus(TTL), RESENDS));
        }
    }

    boolean consume(String username, String password) {
        String key = fingerprint(username, password);
        if (properties.isRedisStore()) {
            return redis.execute(store -> Long.valueOf(1).equals(
                    store.execute(CONSUME, List.of(TurnstileStateKeys.registrationEmail(key)))));
        }
        synchronized (this) {
            Approval approval = approvals.get(key);
            if (approval == null) return false;
            if (!approval.expiresAt().isAfter(clock.instant())) {
                approvals.remove(key);
                return false;
            }
            if (approval.remaining() <= 0) return false;
            approvals.put(key, new Approval(approval.expiresAt(), approval.remaining() - 1));
            return true;
        }
    }

    private String fingerprint(String username, String password) {
        if (password == null || password.isEmpty()) throw TurnstileErrors.required();
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(properties.getSecretKey().getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            String input = "registration-email-v1." + TurnstileNativeTickets.usernameHash(username) + "\u0000" + password;
            return HexFormat.of().formatHex(mac.doFinal(input.getBytes(StandardCharsets.UTF_8)));
        } catch (AppException failure) {
            throw failure;
        } catch (Exception failure) {
            throw TurnstileErrors.unavailable();
        }
    }
}
