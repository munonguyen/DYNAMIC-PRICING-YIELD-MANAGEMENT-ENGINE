package com.yieldengine.health;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.actuate.health.Health;
import org.springframework.boot.actuate.health.HealthIndicator;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.concurrent.TimeUnit;

/**
 * Timeout-bounded soft dependency check for the Node.js Socket.IO realtime gateway (:18125).
 * REST booking/chat/community APIs remain fully operational when WebSocket push is unavailable,
 * so gateway outages report DEGRADED (HTTP 200) rather than failing Readiness.
 */
@Component("socketGateway")
public class SocketGatewaySoftHealthIndicator implements HealthIndicator {

    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofMillis(400))
            .build();

    private final String socketBaseUrl;

    public SocketGatewaySoftHealthIndicator(
            @Value("${arenapulse.chat-socket.url:${ARENAPULSE_CHAT_SOCKET_URL:http://127.0.0.1:18125}}") String socketBaseUrl
    ) {
        this.socketBaseUrl = socketBaseUrl != null ? socketBaseUrl.trim().replaceAll("/+$", "") : "";
    }

    @Override
    public Health health() {
        if (socketBaseUrl.isBlank()) {
            return Health.status(HealthStatuses.DEGRADED)
                    .withDetail("configured", false)
                    .withDetail("fallback", "REST_ONLY")
                    .build();
        }
        long startedAt = System.nanoTime();
        try {
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(socketBaseUrl + "/health"))
                    .timeout(Duration.ofMillis(600))
                    .GET()
                    .build();
            HttpResponse<Void> response = httpClient.send(request, HttpResponse.BodyHandlers.discarding());
            long latencyMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
            if (response.statusCode() >= 200 && response.statusCode() < 300) {
                return Health.up()
                        .withDetail("httpStatus", response.statusCode())
                        .withDetail("latencyMs", latencyMs)
                        .build();
            }
            return Health.status(HealthStatuses.DEGRADED)
                    .withDetail("httpStatus", response.statusCode())
                    .withDetail("latencyMs", latencyMs)
                    .withDetail("fallback", "REST_ONLY")
                    .build();
        } catch (Exception ex) {
            long latencyMs = TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt);
            return Health.status(HealthStatuses.DEGRADED)
                    .withDetail("latencyMs", latencyMs)
                    .withDetail("reason", ex.getClass().getSimpleName())
                    .withDetail("fallback", "REST_ONLY")
                    .build();
        }
    }
}
