package com.yieldengine.kafka;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Idempotency guard for At-Least-Once Kafka consumers.
 * Prevents duplicate business side-effects if an offset is replayed after crash or rebalance.
 * Uses Redis SETNX with TTL when available, with a bounded in-JVM LRU + TTL fallback.
 */
@Component
public class KafkaEventIdempotencyGuard {

    private static final String REDIS_KEY_PREFIX = "kafka:idem:";
    private static final Duration DEFAULT_TTL = Duration.ofHours(24);
    private static final int LOCAL_CACHE_MAX_ENTRIES = 20_000;

    private final StringRedisTemplate redisTemplate;
    private final Map<String, Long> localCache = new LinkedHashMap<>(256, 0.75f, true) {
        @Override
        protected boolean removeEldestEntry(Map.Entry<String, Long> eldest) {
            return size() > LOCAL_CACHE_MAX_ENTRIES;
        }
    };

    public KafkaEventIdempotencyGuard(@Autowired(required = false) StringRedisTemplate redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    /**
     * Marks an event as claimed if not seen before.
     *
     * @return {@code true} if this is the first time seeing {@code eventId}, {@code false} if duplicate.
     */
    public boolean tryClaim(String consumerScope, String eventId) {
        if (eventId == null || eventId.isBlank()) {
            return true;
        }
        String compositeKey = consumerScope + ":" + eventId.trim();
        long now = System.currentTimeMillis();
        long expiresAt = now + DEFAULT_TTL.toMillis();

        if (redisTemplate != null) {
            try {
                Boolean claimed = redisTemplate.opsForValue()
                        .setIfAbsent(REDIS_KEY_PREFIX + compositeKey, "1", DEFAULT_TTL);
                if (claimed != null) {
                    if (claimed) {
                        synchronized (localCache) {
                            localCache.put(compositeKey, expiresAt);
                        }
                    }
                    return claimed;
                }
            } catch (Exception ignored) {
                // Fall back to bounded local LRU when Redis is temporarily unavailable.
            }
        }

        synchronized (localCache) {
            Long existingExpiry = localCache.get(compositeKey);
            if (existingExpiry != null && existingExpiry > now) {
                return false;
            }
            localCache.put(compositeKey, expiresAt);
            return true;
        }
    }

    /**
     * Releases an in-flight claim when processing fails so retries can re-execute the event.
     */
    public void release(String consumerScope, String eventId) {
        if (eventId == null || eventId.isBlank()) {
            return;
        }
        String compositeKey = consumerScope + ":" + eventId.trim();
        synchronized (localCache) {
            localCache.remove(compositeKey);
        }
        if (redisTemplate != null) {
            try {
                redisTemplate.delete(REDIS_KEY_PREFIX + compositeKey);
            } catch (Exception ignored) {
                // Best-effort cleanup
            }
        }
    }

    public void clearLocalCache() {
        synchronized (localCache) {
            localCache.clear();
        }
    }
}
