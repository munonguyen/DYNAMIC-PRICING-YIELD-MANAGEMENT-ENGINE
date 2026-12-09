package com.yieldengine.utils;

import com.yieldengine.exception.ErrorCode;
import com.yieldengine.exception.BusinessConflictException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ClassPathResource;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.ArrayDeque;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.LongSupplier;

/**
 * Atomic Redis sorted-set sliding windows; bounded, per-instance fallback during an outage.
 */
@Slf4j
@Component
public class CommunityRateLimiter {

    // Versioned namespace avoids WRONGTYPE against the previous fixed-window string counters.
    static final String KEY_PREFIX = "rl:comm:v2:";
    private static final int MAX_LOCAL_BUCKETS = 10_000;
    private static final DefaultRedisScript<Long> SLIDING_WINDOW = slidingWindowScript();

    private static DefaultRedisScript<Long> slidingWindowScript() {
        var script = new DefaultRedisScript<Long>();
        script.setLocation(new ClassPathResource("redis/community-sliding-window.lua"));
        script.setResultType(Long.class);
        return script;
    }

    private static final class LocalBucket {
        private final ArrayDeque<Long> acceptedAt = new ArrayDeque<>();
        private final long windowNanos;

        private LocalBucket(long windowNanos) {
            this.windowNanos = windowNanos;
        }

        private void prune(long now) {
            while (!acceptedAt.isEmpty() && now - acceptedAt.peekFirst() >= windowNanos) {
                acceptedAt.removeFirst();
            }
        }
    }

    private final StringRedisTemplate redisTemplate;
    private final LongSupplier ticker;
    private final int maxLocalBuckets;
    private final Map<String, LocalBucket> fallbackBuckets = new HashMap<>();

    @Autowired
    public CommunityRateLimiter(@Autowired(required = false) StringRedisTemplate redisTemplate) {
        this(redisTemplate, System::nanoTime, MAX_LOCAL_BUCKETS);
    }

    CommunityRateLimiter(StringRedisTemplate redisTemplate, LongSupplier ticker, int maxLocalBuckets) {
        if (maxLocalBuckets < 1) throw new IllegalArgumentException("Local bucket capacity must be positive");
        this.redisTemplate = redisTemplate;
        this.ticker = Objects.requireNonNull(ticker);
        this.maxLocalBuckets = maxLocalBuckets;
    }

    public void checkAllowed(UUID userId, String action, int maxRequests, Duration window) {
        if (userId == null) return;
        Objects.requireNonNull(action, "action");
        Objects.requireNonNull(window, "window");
        // Bound per-bucket work as well as the number of local buckets. Current actions use 6..60.
        if (action.isBlank() || maxRequests < 1 || maxRequests > 10_000 || window.toMillis() < 1) {
            throw new IllegalArgumentException("A named action, 1..10000 requests and a positive millisecond window are required");
        }
        long windowNanos = window.toNanos();
        String key = KEY_PREFIX + action + ":" + userId;
        Boolean allowed = checkRedis(key, maxRequests, window);
        if (allowed == null) allowed = checkLocal(key, maxRequests, windowNanos);
        if (!allowed) throw new BusinessConflictException(ErrorCode.COMMUNITY_RATE_LIMITED);
    }

    private synchronized boolean checkLocal(String key, int maxRequests, long windowNanos) {
        long now = ticker.getAsLong();
        LocalBucket bucket = fallbackBuckets.get(key);
        if (bucket == null) {
            if (fallbackBuckets.size() >= maxLocalBuckets) {
                fallbackBuckets.values().removeIf(existing -> {
                    existing.prune(now);
                    return existing.acceptedAt.isEmpty();
                });
                // Active throttles are never LRU-evicted: that would reset an attacker's allowance.
                if (fallbackBuckets.size() >= maxLocalBuckets) return false;
            }
            bucket = new LocalBucket(windowNanos);
            fallbackBuckets.put(key, bucket);
        }
        bucket.prune(now);
        if (bucket.acceptedAt.size() >= maxRequests) return false;
        bucket.acceptedAt.addLast(now);
        return true;
    }

    private Boolean checkRedis(String key, int maxRequests, Duration window) {
        if (redisTemplate == null) return null;
        try {
            Long result = redisTemplate.execute(SLIDING_WINDOW, List.of(key),
                    Long.toString(window.toMillis()), Integer.toString(maxRequests), UUID.randomUUID().toString());
            return result == null ? null : result == 1L;
        } catch (Exception ex) {
            log.debug("Redis community limiter unavailable; using per-instance fallback ({})", ex.getClass().getSimpleName());
            return null;
        }
    }
}

