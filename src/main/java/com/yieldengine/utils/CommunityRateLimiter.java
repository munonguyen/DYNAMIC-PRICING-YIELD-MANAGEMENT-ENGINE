package com.yieldengine.utils;

import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.i18n.Messages;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Fault-tolerant write rate limiter backed by Redis fixed-window counters with automatic
 * JVM fallback when Redis is unreachable. Protects write paths without throttling public reads.
 */
@Slf4j
@Component
public class CommunityRateLimiter {

    private record LocalBucket(AtomicInteger count, long resetAtMillis) {}

    private final StringRedisTemplate redisTemplate;
    private final Map<String, LocalBucket> fallbackBuckets = new ConcurrentHashMap<>();

    @Autowired
    public CommunityRateLimiter(@Autowired(required = false) StringRedisTemplate redisTemplate) {
        this.redisTemplate = redisTemplate;
    }

    public void checkAllowed(UUID userId, String action, int maxRequests, Duration window) {
        if (userId == null) return;
        String bucketKey = "rl:comm:" + action + ":" + userId;
        Boolean allowedInRedis = checkRedis(bucketKey, maxRequests, window);
        if (allowedInRedis != null) {
            if (!allowedInRedis) {
                throw new BusinessConflictException("COMMUNITY_RATE_LIMITED", Messages.get("community.rate_limited"));
            }
            return;
        }

        long now = System.currentTimeMillis();
        if (fallbackBuckets.size() > 10_000) {
            fallbackBuckets.entrySet().removeIf(e -> e.getValue().resetAtMillis() <= now);
        }
        LocalBucket bucket = fallbackBuckets.compute(bucketKey, (k, existing) -> {
            if (existing == null || existing.resetAtMillis() <= now) {
                return new LocalBucket(new AtomicInteger(1), now + window.toMillis());
            }
            existing.count().incrementAndGet();
            return existing;
        });
        if (bucket.count().get() > maxRequests) {
            throw new BusinessConflictException("COMMUNITY_RATE_LIMITED", Messages.get("community.rate_limited"));
        }
    }

    private Boolean checkRedis(String key, int maxRequests, Duration window) {
        if (redisTemplate == null) return null;
        try {
            Long current = redisTemplate.opsForValue().increment(key);
            if (current == null) return null;
            if (current == 1L) {
                redisTemplate.expire(key, window);
            }
            return current <= maxRequests;
        } catch (Exception ex) {
            log.debug("Redis rate-limit fallback for {}: {}", key, ex.getMessage());
            return null;
        }
    }
}

