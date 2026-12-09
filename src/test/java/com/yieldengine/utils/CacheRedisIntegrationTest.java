package com.yieldengine.utils;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.exception.BusinessConflictException;
import org.junit.jupiter.api.*;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.core.script.DefaultRedisScript;

import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

/** Real Redis on a disposable, loopback-only port supplied by the isolated test harness. */
class CacheRedisIntegrationTest {
    private static final Duration WINDOW = Duration.ofMinutes(1);
    private static LettuceConnectionFactory factory;
    private static StringRedisTemplate redis;

    @BeforeAll static void connect() {
        int port = Integer.getInteger("arena.cache.redis.test.port", 0);
        Assumptions.assumeTrue(port > 0 && port != 6379, "Supply a disposable Redis port with the isolated runner");
        factory = new LettuceConnectionFactory("127.0.0.1", port);
        factory.afterPropertiesSet();
        factory.start();
        redis = new StringRedisTemplate(factory);
        redis.afterPropertiesSet();
        try (var connection = factory.getConnection()) { assertEquals("PONG", connection.ping()); }
    }

    @AfterAll static void close() { if (factory != null) factory.destroy(); }

    private String key(UUID user, String action) { return CommunityRateLimiter.KEY_PREFIX + action + ":" + user; }

    private long redisNow() {
        return redis.execute(new DefaultRedisScript<>(
                "local t=redis.call('TIME'); return tonumber(t[1])*1000+math.floor(tonumber(t[2])/1000)", Long.class), List.of());
    }

    @Test void twoInstancesAtomicallyAdmitExactlyTheLimitAndExpireTheBucket() throws Exception {
        var first = new CommunityRateLimiter(redis);
        var second = new CommunityRateLimiter(redis);
        var user = UUID.randomUUID();
        var pool = Executors.newFixedThreadPool(16);
        try {
            var jobs = new ArrayList<Callable<Boolean>>();
            for (int i = 0; i < 100; i++) {
                var limiter = i % 2 == 0 ? first : second;
                jobs.add(() -> {
                    try { limiter.checkAllowed(user, "react", 60, WINDOW); return true; }
                    catch (BusinessConflictException denied) {
                        assertEquals("COMMUNITY_RATE_LIMITED", denied.getErrorCode());
                        return false;
                    }
                });
            }
            int accepted = 0;
            for (var f : pool.invokeAll(jobs)) if (f.get()) accepted++;
            assertEquals(60, accepted);
            assertEquals(60L, redis.opsForZSet().zCard(key(user, "react")));
            Long ttl = redis.getExpire(key(user, "react"), java.util.concurrent.TimeUnit.MILLISECONDS);
            assertNotNull(ttl);
            assertTrue(ttl > 0 && ttl <= WINDOW.toMillis());
        } finally { pool.shutdownNow(); }
    }

    @Test void sortedSetPrunesOnlyExpiredEventsAndRejectedRetriesDontGrowOrRenewIt() {
        var limiter = new CommunityRateLimiter(redis);
        var user = UUID.randomUUID();
        String key = key(user, "post");
        long now = redisNow();
        redis.opsForZSet().add(key, "expired", now - 61_000);
        redis.opsForZSet().add(key, "recent-a", now - 2_000);
        redis.opsForZSet().add(key, "recent-b", now - 1_000);
        limiter.checkAllowed(user, "post", 3, WINDOW);
        assertNull(redis.opsForZSet().score(key, "expired"));
        assertEquals(3L, redis.opsForZSet().zCard(key));
        redis.expire(key, Duration.ofSeconds(5));
        for (int i = 0; i < 10; i++) assertThrows(BusinessConflictException.class,
                () -> limiter.checkAllowed(user, "post", 3, WINDOW));
        assertEquals(3L, redis.opsForZSet().zCard(key));
        assertTrue(redis.getExpire(key, java.util.concurrent.TimeUnit.MILLISECONDS) <= 5_000);
        // Age accepted members directly in this disposable fixture; no wall-clock sleeps.
        for (String member : redis.opsForZSet().range(key, 0, -1)) redis.opsForZSet().add(key, member, redisNow() - 61_000);
        assertDoesNotThrow(() -> limiter.checkAllowed(user, "post", 3, WINDOW));
        assertEquals(1L, redis.opsForZSet().zCard(key));
    }

    @Test void sameScoreMembersRemainDistinctAndCountTowardTheLimit() {
        var user = UUID.randomUUID();
        String key = key(user, "comment");
        long now = redisNow();
        for (int i = 0; i < 25; i++) redis.opsForZSet().add(key, UUID.randomUUID().toString(), now);
        assertThrows(BusinessConflictException.class,
                () -> new CommunityRateLimiter(redis).checkAllowed(user, "comment", 25, WINDOW));
        assertEquals(25L, redis.opsForZSet().zCard(key));
    }

    @Test void legacyStringCountersCoexistWithVersionedSortedSets() {
        var user = UUID.randomUUID();
        String legacy = "rl:comm:post:" + user;
        redis.opsForValue().set(legacy, "6", WINDOW);
        new CommunityRateLimiter(redis).checkAllowed(user, "post", 6, WINDOW);
        assertEquals("6", redis.opsForValue().get(legacy));
        assertEquals(1L, redis.opsForZSet().zCard(key(user, "post")));
    }

    @Test void l2ServesAnotherInstanceAndPrefixEvictionForcesReload() {
        var first = new SingleFlightReadCache(new ObjectMapper(), redis, 2);
        var second = new SingleFlightReadCache(new ObjectMapper(), redis, 2);
        String key = "cache-test:" + UUID.randomUUID() + ":feed";
        var type = new TypeReference<List<String>>() {};
        var calls = new AtomicInteger();
        assertEquals(List.of("v1"), first.getOrLoad(key, WINDOW, WINDOW, type,
                () -> List.of("v" + calls.incrementAndGet())));
        assertEquals(List.of("v1"), second.getOrLoad(key, WINDOW, WINDOW, type, () -> fail("L2 hit expected")));
        assertEquals(1, calls.get());
        first.evictByPrefix(key);
        assertFalse(redis.hasKey(key));
        assertEquals(List.of("v2"), first.getOrLoad(key, WINDOW, WINDOW, type,
                () -> List.of("v" + calls.incrementAndGet())));
    }

    @Test void scanDeletesMultipleBatchesAndTreatsGlobCharactersLiterally() {
        String prefix = "cache-test:" + UUID.randomUUID() + "[*?]:";
        String other = prefix.replace("[*?]", "x");
        var values = new HashMap<String, String>();
        for (int i = 0; i < 260; i++) values.put(prefix + i, "cached");
        values.put(other, "keep");
        redis.opsForValue().multiSet(values);
        new SingleFlightReadCache(new ObjectMapper(), redis).evictByPrefix(prefix);
        for (int i = 0; i < 260; i++) assertFalse(redis.hasKey(prefix + i));
        assertEquals("keep", redis.opsForValue().get(other));
    }
}
