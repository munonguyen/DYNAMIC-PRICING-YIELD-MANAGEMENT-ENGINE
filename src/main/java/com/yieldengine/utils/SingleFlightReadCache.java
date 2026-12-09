package com.yieldengine.utils;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ScanOptions;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;

/**
 * Two-tier read cache (bounded LRU in the JVM + Redis) with per-key single-flight loading.
 * Degrades gracefully to L1 + DB if Redis becomes unavailable.
 */
@Slf4j
@Component
public class SingleFlightReadCache {

    private static final int MAX_L1_ENTRIES = 4_000;

    private final ObjectMapper objectMapper;
    private final StringRedisTemplate redisTemplate;

    private final BoundedLruCache<String, String> l1Cache;
    private final Map<String, CompletableFuture<String>> inFlight = new ConcurrentHashMap<>();

    @Autowired
    public SingleFlightReadCache(
            ObjectMapper objectMapper,
            @Autowired(required = false) StringRedisTemplate redisTemplate,
            @Value("${app.read-cache.l1-max-entries:4000}") int maxL1Entries
    ) {
        this.objectMapper = objectMapper;
        this.redisTemplate = redisTemplate;
        this.l1Cache = new BoundedLruCache<>(maxL1Entries);
    }

    public SingleFlightReadCache(ObjectMapper objectMapper, StringRedisTemplate redisTemplate) {
        this(objectMapper, redisTemplate, MAX_L1_ENTRIES);
    }

    public <T> T getOrLoad(
            String key,
            Duration l1Ttl,
            Duration redisTtl,
            TypeReference<T> typeRef,
            Supplier<T> dbLoader
    ) {
        String local = l1Cache.get(key);
        if (local != null) {
            try {
                return objectMapper.readValue(local, typeRef);
            } catch (Exception ignored) {
                l1Cache.remove(key);
            }
        }

        CompletableFuture<String> promise = new CompletableFuture<>();
        CompletableFuture<String> existing = inFlight.putIfAbsent(key, promise);
        CompletableFuture<String> sharedFuture = existing != null ? existing : promise;
        if (existing == null) {
            try {
                // Another owner may have filled L1 between our first read and ownership.
                String cachedRedis = l1Cache.get(key);
                if (cachedRedis == null) cachedRedis = readRedisSafe(key);
                if (cachedRedis != null && !cachedRedis.isBlank()) {
                    try {
                        objectMapper.readValue(cachedRedis, typeRef);
                    } catch (Exception invalidJson) {
                        cachedRedis = null;
                    }
                }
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
            if (ex.getCause() instanceof Error errorCause) throw errorCause;
            return dbLoader.get();
        } catch (Exception ex) {
            return dbLoader.get();
        }
    }

    public void evictByPrefix(String prefix) {
        if (prefix == null || prefix.isBlank()) throw new IllegalArgumentException("Cache prefix must not be blank");
        l1Cache.removeIf(k -> k.startsWith(prefix));
        if (redisTemplate == null) return;
        // SCAN is incremental; escape glob characters so this remains a literal prefix.
        String pattern = prefix.replace("\\", "\\\\").replace("*", "\\*")
                .replace("?", "\\?").replace("[", "\\[").replace("]", "\\]") + "*";
        try (var keys = redisTemplate.scan(ScanOptions.scanOptions().match(pattern).count(200).build())) {
            while (keys.hasNext()) {
                redisTemplate.delete(keys.next());
            }
        } catch (Exception ex) {
            log.debug("Redis cache eviction skipped for prefix {}: {}", prefix, ex.getMessage());
        }
    }

    private void putL1(String key, String json, Duration ttl) {
        l1Cache.put(key, json, ttl);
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

