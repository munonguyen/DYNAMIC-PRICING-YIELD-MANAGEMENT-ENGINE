package com.yieldengine.utils;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.ValueOperations;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.Supplier;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class SingleFlightReadCacheTest {
    private static final TypeReference<List<String>> TYPE = new TypeReference<>() {};
    private static final Duration TTL = Duration.ofMinutes(1);

    private List<String> load(SingleFlightReadCache cache, String key, Supplier<List<String>> loader) {
        return cache.getOrLoad(key, TTL, TTL, TYPE, loader);
    }

    @Test void lruIsUsedByTheRealReadCache() {
        var cache = new SingleFlightReadCache(new ObjectMapper(), null, 2);
        var calls = new AtomicInteger();
        Supplier<List<String>> loader = () -> List.of("load" + calls.incrementAndGet());
        load(cache, "a", loader);
        load(cache, "b", loader);
        assertEquals(List.of("load1"), load(cache, "a", loader));
        load(cache, "c", loader);
        assertEquals(List.of("load1"), load(cache, "a", loader));
        assertEquals(List.of("load4"), load(cache, "b", loader));
    }

    @Test void concurrentMissesLoadOnceAndReturnIndependentCopies() throws Exception {
        var cache = new SingleFlightReadCache(new ObjectMapper(), null);
        var calls = new AtomicInteger();
        var entered = new CountDownLatch(1);
        var release = new CountDownLatch(1);
        var pool = Executors.newFixedThreadPool(16);
        try {
            Supplier<List<String>> loader = () -> {
                calls.incrementAndGet();
                entered.countDown();
                try { assertTrue(release.await(5, TimeUnit.SECONDS)); }
                catch (InterruptedException e) { throw new IllegalStateException(e); }
                return List.of("original");
            };
            var jobs = new ArrayList<java.util.concurrent.Future<List<String>>>();
            for (int i = 0; i < 16; i++) jobs.add(pool.submit(() -> load(cache, "shared", loader)));
            assertTrue(entered.await(5, TimeUnit.SECONDS));
            release.countDown();
            var first = jobs.get(0).get(5, TimeUnit.SECONDS);
            first.add("changed");
            for (int i = 1; i < jobs.size(); i++) assertEquals(List.of("original"), jobs.get(i).get(5, TimeUnit.SECONDS));
            assertEquals(List.of("original"), load(cache, "shared", loader));
            assertEquals(1, calls.get());
        } finally { release.countDown(); pool.shutdownNow(); }
    }

    @Test void redisOutageStillUsesLocalLru() {
        var redis = mock(StringRedisTemplate.class);
        when(redis.opsForValue()).thenThrow(new IllegalStateException("offline"));
        var cache = new SingleFlightReadCache(new ObjectMapper(), redis);
        var calls = new AtomicInteger();
        Supplier<List<String>> loader = () -> List.of("load" + calls.incrementAndGet());
        assertEquals(List.of("load1"), load(cache, "a", loader));
        assertEquals(List.of("load1"), load(cache, "a", loader));
        assertEquals(1, calls.get());
    }

    @Test void corruptRedisJsonIsReplacedRatherThanPoisoningEveryRead() {
        var redis = mock(StringRedisTemplate.class);
        @SuppressWarnings("unchecked") ValueOperations<String, String> values = mock(ValueOperations.class);
        when(redis.opsForValue()).thenReturn(values);
        when(values.get("a")).thenReturn("{broken-json");
        var cache = new SingleFlightReadCache(new ObjectMapper(), redis);
        assertEquals(List.of("fresh"), load(cache, "a", () -> List.of("fresh")));
        assertEquals(List.of("fresh"), load(cache, "a", () -> fail("L1 should be repaired")));
        verify(values).set("a", "[\"fresh\"]", TTL);
    }

    @Test void prefixInvalidationKeepsUnrelatedEntries() {
        var cache = new SingleFlightReadCache(new ObjectMapper(), null);
        load(cache, "feed:1", () -> List.of("old"));
        load(cache, "other:1", () -> List.of("other"));
        cache.evictByPrefix("feed:");
        assertEquals(List.of("new"), load(cache, "feed:1", () -> List.of("new")));
        assertEquals(List.of("other"), load(cache, "other:1", () -> fail("unrelated")));
        assertThrows(IllegalArgumentException.class, () -> cache.evictByPrefix(""));
    }

    @Test void zeroTtlDoesNotStoreLocalEntries() {
        var cache = new SingleFlightReadCache(new ObjectMapper(), null);
        var calls = new AtomicInteger();
        for (int i = 0; i < 2; i++) cache.getOrLoad("a", Duration.ZERO, Duration.ZERO, TYPE,
                () -> List.of("load" + calls.incrementAndGet()));
        assertEquals(2, calls.get());
    }

    @Test void loaderFailuresPropagateAndReleaseOwnershipForRetry() {
        var cache = new SingleFlightReadCache(new ObjectMapper(), null);
        var failure = new IllegalStateException("database failed");
        assertSame(failure, assertThrows(IllegalStateException.class, () -> load(cache, "a", () -> { throw failure; })));
        var fatal = new AssertionError("fatal");
        assertSame(fatal, assertThrows(AssertionError.class, () -> load(cache, "a", () -> { throw fatal; })));
        assertEquals(List.of("recovered"), load(cache, "a", () -> List.of("recovered")));
    }
}
