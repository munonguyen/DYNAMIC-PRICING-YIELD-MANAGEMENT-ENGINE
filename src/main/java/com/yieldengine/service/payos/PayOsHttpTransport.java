package com.yieldengine.service.payos;

import com.yieldengine.config.PayOsProperties;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;

/** Fixed payOS production origin; no redirects, automatic retries or request/credential logging. */
@Component
public class PayOsHttpTransport {
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5))
            .followRedirects(HttpClient.Redirect.NEVER).build();

    public Reply exchange(String method, String path, String body, PayOsProperties properties) throws Exception {
        if (!path.matches("/v2/payment-requests(/[0-9]+)?")) throw new IllegalArgumentException("Invalid payOS path");
        var request = HttpRequest.newBuilder(URI.create("https://api-merchant.payos.vn" + path))
                .timeout(Duration.ofSeconds(10)).header("Accept", "application/json")
                .header("Content-Type", "application/json")
                .header("x-client-id", properties.getClientId()).header("x-api-key", properties.getApiKey())
                .method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                        : HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8)).build();
        var response = client.send(request, HttpResponse.BodyHandlers.ofInputStream());
        try (var stream = response.body()) {
            byte[] bytes = stream.readNBytes(65_537);
            if (bytes.length > 65_536) throw new IllegalStateException("Oversized payOS response");
            return new Reply(response.statusCode(), new String(bytes, StandardCharsets.UTF_8));
        }
    }

    public record Reply(int status, String body) {}
}
