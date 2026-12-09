package com.yieldengine.health;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.HealthIndicator;
import org.springframework.stereotype.Component;

/**
 * Configuration-only soft check for SMTP mail delivery.
 * Avoids opening outbound SMTP sockets during health probes and never causes Readiness 503 when SMTP is unconfigured.
 */
@Component("mailSoft")
public class MailSoftHealthIndicator implements HealthIndicator {

    private final boolean configured;

    public MailSoftHealthIndicator(
            @Value("${spring.mail.host:}") String host,
            @Value("${spring.mail.username:}") String username,
            @Value("${spring.mail.password:}") String password
    ) {
        this.configured = host != null && !host.isBlank()
                && username != null && !username.isBlank()
                && password != null && !password.isBlank();
    }

    @Override
    public Health health() {
        if (configured) {
            return Health.up()
                    .withDetail("configured", true)
                    .build();
        }
        return Health.status(HealthStatuses.DEGRADED)
                .withDetail("configured", false)
                .withDetail("reason", "SMTP_UNCONFIGURED")
                .build();
    }
}
