package com.yieldengine.health;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.HealthIndicator;
import org.springframework.data.redis.connection.RedisConnection;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.stereotype.Component;

import java.util.concurrent.TimeUnit;

/**
 * Non-blocking soft dependency check for Redis.
 * ArenaPulse degrades gracefully to L1 BoundedLruCache + local sliding-window rate limits when Redis is absent,
 * so Redis unavailability reports DEGRADED (HTTP 200) instead of failing Readiness (HTTP 503).
 */
@Component("redisSoft")
public class RedisSoftHealthIndicator implements HealthIndicator {

    private final RedisConnectionFactory connectionFactory;

    public RedisSoftHealthIndicator(@Autowired(required = false) RedisConnectionFactory connectionFactory) {
        this.connectionFactory = connectionFactory;
    }

    @Override
    public Health health() {
        if (connectionFactory == null) {
            return Health.status(HealthStatuses.DEGRADED)
                    .withDetail("configured", false)
                    .withDetail("fallback", "L1_CACHE_AND_LOCAL_RATE_LIMIT")
                    .build();
        }
        long startedAt = System.nanoTime();
        try (RedisConnection connection = connectionFactory.getConnection()) {
            String pong = connection.ping();
            long latencyMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
            if ("PONG".equalsIgnoreCase(pong)) {
                return Health.up()
                        .withDetail("latencyMs", latencyMs)
                        .build();
            }
            return Health.status(HealthStatuses.DEGRADED)
                    .withDetail("latencyMs", latencyMs)
                    .withDetail("fallback", "L1_CACHE_AND_LOCAL_RATE_LIMIT")
                    .build();
        } catch (Exception ex) {
            long latencyMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
            return Health.status(HealthStatuses.DEGRADED)
                    .withDetail("latencyMs", latencyMs)
                    .withDetail("reason", ex.getClass().getSimpleName())
                    .withDetail("fallback", "L1_CACHE_AND_LOCAL_RATE_LIMIT")
                    .build();
        }
    }
}
