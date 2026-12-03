package com.yieldengine.security.turnstile;

import com.yieldengine.exception.AppException;
import org.springframework.data.redis.connection.RedisStandaloneConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceClientConfiguration;
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import java.time.Duration;
import java.util.function.Function;

/** Owns only the optional security connection; never replaces or closes shared application Redis. */
final class TurnstileRedisAccess implements AutoCloseable {
    private StringRedisTemplate redis;
    private LettuceConnectionFactory ownedConnection;

    TurnstileRedisAccess(StringRedisTemplate redis) { this.redis = redis; }

    TurnstileRedisAccess(StringRedisTemplate shared, String host, int port, boolean requireHealthy) {
        this.redis = shared;
        if (host != null && !host.isBlank()) {
            if (port < 1 || port > 65535) throw new IllegalArgumentException("Invalid Turnstile Redis port");
            var configuration = new RedisStandaloneConfiguration(host, port);
            var client = LettuceClientConfiguration.builder().commandTimeout(Duration.ofSeconds(2))
                    .shutdownTimeout(Duration.ofMillis(100)).build();
            ownedConnection = new LettuceConnectionFactory(configuration, client);
            ownedConnection.afterPropertiesSet();
            ownedConnection.start();
            redis = new StringRedisTemplate(ownedConnection);
            redis.afterPropertiesSet();
        }
        if (requireHealthy) {
            try {
                if (redis == null || redis.getConnectionFactory() == null) throw new IllegalStateException();
                try (var connection = redis.getConnectionFactory().getConnection()) {
                    if (!"PONG".equals(connection.ping())) throw new IllegalStateException();
                }
            } catch (RuntimeException failure) {
                close();
                throw new IllegalStateException("Turnstile Redis health check failed");
            }
        }
    }

    <T> T execute(Function<StringRedisTemplate, T> operation) {
        if (redis == null) throw TurnstileErrors.unavailable();
        try {
            return operation.apply(redis);
        } catch (AppException failure) {
            throw failure;
        } catch (RuntimeException failure) {
            throw TurnstileErrors.unavailable();
        }
    }

    @Override public void close() {
        if (ownedConnection != null) {
            ownedConnection.destroy();
            ownedConnection = null;
        }
    }
}
