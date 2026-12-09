package com.yieldengine.utils;

import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.ArrayList;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;

class BoundedLruCacheTest {
    private static final Duration TTL = Duration.ofSeconds(10);

    @Test void readsPromoteTheLeastRecentlyUsedEntry() {
        var cache = new BoundedLruCache<String, String>(2);
        cache.put("a", "A", TTL);
        cache.put("b", "B", TTL);
        assertEquals("A", cache.get("a"));
        cache.put("c", "C", TTL);
        assertNull(cache.get("b"));
        assertEquals("A", cache.get("a"));
        assertEquals("C", cache.get("c"));
        assertEquals(2, cache.size());
    }

    @Test void updatingAnEntryDoesNotEvictAnotherAndMakesItRecent() {
        var cache = new BoundedLruCache<String, String>(2);
        cache.put("a", "old", TTL);
        cache.put("b", "B", TTL);
        cache.put("a", "new", TTL);
        assertEquals(2, cache.size());
        cache.put("c", "C", TTL);
        assertNull(cache.get("b"));
        assertEquals("new", cache.get("a"));
    }

    @Test void readsDoNotExtendTtlAndExpiryIsExact() {
        var clock = new AtomicLong();
        var cache = new BoundedLruCache<String, String>(2, clock::get);
        cache.put("a", "A", Duration.ofNanos(10));
        clock.set(9);
        assertEquals("A", cache.get("a"));
        clock.set(10);
        assertNull(cache.get("a"));
        assertEquals(0, cache.size());
    }

    @Test void expiredRecentEntryIsReclaimedBeforeALiveOlderEntry() {
        var clock = new AtomicLong();
        var cache = new BoundedLruCache<String, String>(2, clock::get);
        cache.put("live", "A", Duration.ofNanos(100));
        cache.put("expired", "B", Duration.ofNanos(1));
        clock.set(2);
        cache.put("new", "C", TTL);
        assertEquals("A", cache.get("live"));
        assertNull(cache.get("expired"));
        assertEquals(2, cache.size());
    }

    @Test void absentOrNonPositiveTtlDisablesStorage() {
        var cache = new BoundedLruCache<String, String>(1);
        for (Duration ttl : new Duration[]{null, Duration.ZERO, Duration.ofMillis(-1)}) {
            cache.put("a", "A", TTL);
            cache.put("a", "B", ttl);
            assertNull(cache.get("a"));
        }
        assertThrows(IllegalArgumentException.class, () -> new BoundedLruCache<>(0));
    }

    @Test void concurrentWritesReadsAndEvictionsRespectTheStrictBound() throws Exception {
        var cache = new BoundedLruCache<Integer, String>(32);
        var pool = Executors.newFixedThreadPool(12);
        try {
            var jobs = new ArrayList<Callable<Void>>();
            for (int task = 0; task < 24; task++) {
                final int seed = task * 1_000;
                jobs.add(() -> {
                    for (int i = 0; i < 500; i++) {
                        cache.put(seed + i, "value", TTL);
                        cache.get(seed + i);
                        if (i % 11 == 0) cache.removeIf(key -> key % 7 == 0);
                        assertTrue(cache.size() <= 32);
                    }
                    return null;
                });
            }
            for (var result : pool.invokeAll(jobs)) result.get();
        } finally {
            pool.shutdownNow();
        }
    }
}
