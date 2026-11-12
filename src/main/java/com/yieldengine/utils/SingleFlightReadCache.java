package com.yieldengine.utils;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/**
 * High-resilience 2-tier read cache (L1 JVM Micro-Cache + L2 Redis) with Single-Flight
 * request coalescing to prevent cache stampedes and HikariCP exhaustion at 1,000+ CCU.
 * Degrades gracefully to L1 + DB if Redis becomes unavailable.
 */
@Slf4j
@Component
public class SingleFlightReadCache {

    private static final int MAX_L1_ENTRIES = 4_000;

    private record L1Entry(String json, long expiresAtMillis) {}

    private final ObjectMapper objectMapper;
    private final StringRedisTemplate redisTemplate;

    private final Map<String, L1Entry> l1Cache = new ConcurrentHashMap<>();
    private final Map<String, CompletableFuture<String>> inFlight = new ConcurrentHashMap<>();

    @Autowired
    public SingleFlightReadCache(
            ObjectMapper objectMapper,
            @Autowired(required = false) StringRedisTemplate redisTemplate
    ) {
        this.objectMapper = objectMapper;
        this.redisTemplate = redisTemplate;
    }

    public <T> T getOrLoad(
            String key,
            Duration l1Ttl,
            Duration redisTtl,
            TypeReference<T> typeRef,
            Supplier<T> dbLoader
    ) {
        long now = System.currentTimeMillis();
        L1Entry local = l1Cache.get(key);
        if (local != null && local.expiresAtMillis() > now) {
            try {
                return objectMapper.readValue(local.json(), typeRef);
            } catch (Exception ignored) {
                l1Cache.remove(key);
            }
        }

        CompletableFuture<String> promise = new CompletableFuture<>();
        CompletableFuture<String> existing = inFlight.putIfAbsent(key, promise);
        CompletableFuture<String> sharedFuture = existing != null ? existing : promise;
        if (existing == null) {
            try {
                String cachedRedis = readRedisSafe(key);
                if (cachedRedis != null && !cachedRedis.isBlank()) {
                    putL1(key, cachedRedis, l1Ttl);
                    promise.complete(cachedRedis);
                } else {
                    T fresh = dbLoader.get();
                    String serialized = objectMapper.writeValueAsString(fresh);
                    putL1(key, serialized, l1Ttl);
                    writeRedisSafe(key, serialized, redisTtl);
                    promise.complete(serialized);
                }
            } catch (Throwable ex) {
                promise.completeExceptionally(ex);
            } finally {
                inFlight.remove(key, promise);
            }
        }

        try {
            String json = sharedFuture.join();
            return objectMapper.readValue(json, typeRef);
        } catch (RuntimeException ex) {
            if (ex.getCause() instanceof RuntimeException runtimeCause) {
                throw runtimeCause;
            }
            return dbLoader.get();
        } catch (Exception ex) {
            return dbLoader.get();
        }
    }

    public void evictByPrefix(String prefix) {
        l1Cache.keySet().removeIf(k -> k.startsWith(prefix));
        if (redisTemplate == null) return;
        try {
            Set<String> keys = redisTemplate.keys(prefix + "*");
            if (keys != null && !keys.isEmpty()) {
                redisTemplate.delete(keys);
            }
        } catch (Exception ex) {
            log.debug("Redis cache eviction skipped for prefix {}: {}", prefix, ex.getMessage());
        }
    }

    private void putL1(String key, String json, Duration ttl) {
        if (l1Cache.size() >= MAX_L1_ENTRIES) {
            long now = System.currentTimeMillis();
            l1Cache.entrySet().removeIf(e -> e.getValue().expiresAtMillis() <= now);
            if (l1Cache.size() >= MAX_L1_ENTRIES) {
                String firstKey = l1Cache.keySet().iterator().next();
                l1Cache.remove(firstKey);
            }
        }
        l1Cache.put(key, new L1Entry(json, System.currentTimeMillis() + Math.max(500L, ttl.toMillis())));
    }

    private String readRedisSafe(String key) {
        if (redisTemplate == null) return null;
        try {
            return redisTemplate.opsForValue().get(key);
        } catch (Exception ex) {
            log.debug("Redis read fallback for {}: {}", key, ex.getMessage());
            return null;
        }
    }

    private void writeRedisSafe(String key, String value, Duration ttl) {
        if (redisTemplate == null || ttl == null || ttl.isZero() || ttl.isNegative()) return;
        try {
            redisTemplate.opsForValue().set(key, value, ttl);
        } catch (Exception ex) {
            log.debug("Redis write skipped for {}: {}", key, ex.getMessage());
        }
    }
}

