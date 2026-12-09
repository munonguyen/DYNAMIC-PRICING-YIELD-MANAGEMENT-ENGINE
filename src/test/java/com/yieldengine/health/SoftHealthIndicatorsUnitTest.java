package com.yieldengine.health;

import org.junit.jupiter.api.Test;
import org.springframework.boot.actuate.health.Health;
import org.springframework.data.redis.connection.RedisConnection;
import org.springframework.data.redis.connection.RedisConnectionFactory;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

class SoftHealthIndicatorsUnitTest {

    @Test
    void redisSoftReportsUpOnPongAndDegradedOnFailure() {
        RedisConnectionFactory factory = mock(RedisConnectionFactory.class);
        RedisConnection conn = mock(RedisConnection.class);
        when(factory.getConnection()).thenReturn(conn);
        when(conn.ping()).thenReturn("PONG");

        Health up = new RedisSoftHealthIndicator(factory).health();
        assertEquals("UP", up.getStatus().getCode());

        when(factory.getConnection()).thenThrow(new IllegalStateException("Redis unreachable"));
        Health degraded = new RedisSoftHealthIndicator(factory).health();
        assertEquals(HealthStatuses.DEGRADED, degraded.getStatus());
        assertEquals("L1_CACHE_AND_LOCAL_RATE_LIMIT", degraded.getDetails().get("fallback"));

        Health unconfigured = new RedisSoftHealthIndicator(null).health();
        assertEquals(HealthStatuses.DEGRADED, unconfigured.getStatus());
    }

    @Test
    void mailSoftChecksConfigurationWithoutOpeningSmtpSocket() {
        Health unconfigured = new MailSoftHealthIndicator("smtp.gmail.com", "", "").health();
        assertEquals(HealthStatuses.DEGRADED, unconfigured.getStatus());
        assertEquals(false, unconfigured.getDetails().get("configured"));

        Health configured = new MailSoftHealthIndicator("smtp.brevo.com", "user@example.com", "secret-val").health();
        assertEquals("UP", configured.getStatus().getCode());
        assertEquals(true, configured.getDetails().get("configured"));
    }

    @Test
    void socketGatewaySoftReportsDegradedWhenUnreachable() {
        Health degraded = new SocketGatewaySoftHealthIndicator("http://127.0.0.1:18199").health();
        assertEquals(HealthStatuses.DEGRADED, degraded.getStatus());
        assertEquals("REST_ONLY", degraded.getDetails().get("fallback"));
    }
}
