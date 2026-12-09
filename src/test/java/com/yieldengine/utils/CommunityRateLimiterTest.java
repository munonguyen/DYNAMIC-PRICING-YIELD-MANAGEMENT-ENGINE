package com.yieldengine.utils;

import com.yieldengine.exception.BusinessConflictException;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;

import java.time.Duration;
import java.util.ArrayList;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class CommunityRateLimiterTest {
    private static final Duration WINDOW = Duration.ofSeconds(1);

    @Test void slidingWindowPreservesLaterEventsAtTheOldFixedBoundary() {
        var clock = new AtomicLong();
        var limiter = new CommunityRateLimiter(null, clock::get, 10);
        var user = UUID.randomUUID();
        limiter.checkAllowed(user, "post", 3, WINDOW);
        limiter.checkAllowed(user, "post", 3, WINDOW);
        clock.set(Duration.ofMillis(900).toNanos());
        limiter.checkAllowed(user, "post", 3, WINDOW);
        clock.set(WINDOW.toNanos());
        limiter.checkAllowed(user, "post", 3, WINDOW);
        limiter.checkAllowed(user, "post", 3, WINDOW);
        var denial = assertThrows(BusinessConflictException.class, () -> limiter.checkAllowed(user, "post", 3, WINDOW));
        assertEquals("COMMUNITY_RATE_LIMITED", denial.getErrorCode());
    }

    @Test void rejectedRetriesDoNotExtendTheWindow() {
        var clock = new AtomicLong();
        var limiter = new CommunityRateLimiter(null, clock::get, 10);
        var user = UUID.randomUUID();
        limiter.checkAllowed(user, "post", 1, WINDOW);
        clock.set(WINDOW.toNanos() - 1);
        for (int i = 0; i < 20; i++) assertThrows(BusinessConflictException.class,
                () -> limiter.checkAllowed(user, "post", 1, WINDOW));
        clock.set(WINDOW.toNanos());
        assertDoesNotThrow(() -> limiter.checkAllowed(user, "post", 1, WINDOW));
    }

    @Test void saturationNeverEvictsAnActiveThrottleAndExpiredBucketsCanBeReused() {
        var clock = new AtomicLong();
        var limiter = new CommunityRateLimiter(null, clock::get, 2);
        var first = UUID.randomUUID();
        limiter.checkAllowed(first, "post", 1, WINDOW);
        limiter.checkAllowed(UUID.randomUUID(), "post", 1, WINDOW);
        for (int i = 0; i < 100; i++) assertThrows(BusinessConflictException.class,
                () -> limiter.checkAllowed(UUID.randomUUID(), "post", 1, WINDOW));
        assertThrows(BusinessConflictException.class, () -> limiter.checkAllowed(first, "post", 1, WINDOW));
        clock.set(WINDOW.toNanos());
        assertDoesNotThrow(() -> limiter.checkAllowed(UUID.randomUUID(), "post", 1, WINDOW));
    }

    @Test void concurrentLocalRequestsAdmitExactlyTheLimit() throws Exception {
        var limiter = new CommunityRateLimiter(null, () -> 0L, 2);
        var user = UUID.randomUUID();
        var pool = Executors.newFixedThreadPool(12);
        try {
            var jobs = new ArrayList<Callable<Boolean>>();
            for (int i = 0; i < 100; i++) jobs.add(() -> {
                try { limiter.checkAllowed(user, "react", 25, WINDOW); return true; }
                catch (BusinessConflictException denied) { return false; }
            });
            int accepted = 0;
            for (var f : pool.invokeAll(jobs)) if (f.get()) accepted++;
            assertEquals(25, accepted);
        } finally { pool.shutdownNow(); }
    }

    @Test void redisOutageFallsBackAndActionsAndUsersAreIndependent() {
        var redis = mock(StringRedisTemplate.class);
        when(redis.execute(any(org.springframework.data.redis.core.script.RedisScript.class), anyList(), any(Object[].class)))
                .thenThrow(new IllegalStateException("offline"));
        var limiter = new CommunityRateLimiter(redis, () -> 0L, 10);
        var user = UUID.randomUUID();
        limiter.checkAllowed(user, "post", 1, WINDOW);
        assertThrows(BusinessConflictException.class, () -> limiter.checkAllowed(user, "post", 1, WINDOW));
        assertDoesNotThrow(() -> limiter.checkAllowed(user, "comment", 1, WINDOW));
        assertDoesNotThrow(() -> limiter.checkAllowed(UUID.randomUUID(), "post", 1, WINDOW));
    }

    @Test void validatesPolicyBeforeRedisAndKeepsNullActorAsNoop() {
        var redis = mock(StringRedisTemplate.class);
        var limiter = new CommunityRateLimiter(redis);
        assertDoesNotThrow(() -> limiter.checkAllowed(null, null, 0, null));
        assertThrows(IllegalArgumentException.class, () -> limiter.checkAllowed(UUID.randomUUID(), "post", 0, WINDOW));
        assertThrows(IllegalArgumentException.class, () -> limiter.checkAllowed(UUID.randomUUID(), "post", 1, Duration.ZERO));
        verifyNoInteractions(redis);
    }
}
