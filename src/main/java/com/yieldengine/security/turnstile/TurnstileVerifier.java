package com.yieldengine.security.turnstile;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.TurnstileProperties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;

@Component
public class TurnstileVerifier {
    private static final URI ENDPOINT = URI.create("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    private final TurnstileProperties properties;
    private final ObjectMapper json;
    private final TurnstileStateStore state;
    private final HttpClient http;
    private final URI endpoint;

    @Autowired
    public TurnstileVerifier(TurnstileProperties properties, ObjectMapper json, TurnstileStateStore state) {
        this(properties, json, state, HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3))
                .followRedirects(HttpClient.Redirect.NEVER).build(), ENDPOINT);
    }
    TurnstileVerifier(TurnstileProperties properties, ObjectMapper json, TurnstileStateStore state, HttpClient http, URI endpoint) {
        this.properties = properties; this.json = json; this.state = state; this.http = http; this.endpoint = endpoint;
    }

    public Instant verify(String token, String action, String expectedCData) {
        if (token == null || token.isBlank()) throw TurnstileErrors.required();
        if (token.length() > 2048 || token.chars().anyMatch(c -> c <= 0x20 || c >= 0x7f)) throw TurnstileErrors.invalid();
        if (state.isTokenUsed(token)) throw TurnstileErrors.invalid();
        HttpRequest request = HttpRequest.newBuilder(endpoint).timeout(properties.getTimeout())
                .header("Content-Type", "application/x-www-form-urlencoded")
                .POST(HttpRequest.BodyPublishers.ofString("secret=" + encode(properties.getSecretKey())
                        + "&response=" + encode(token))).build();
        JsonNode body;
        try {
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
            if (response.statusCode() != 200 || response.body() == null || response.body().length() > 16384)
                throw TurnstileErrors.unavailable();
            body = json.readTree(response.body());
            if (body == null || !body.isObject()) throw TurnstileErrors.unavailable();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt(); throw TurnstileErrors.unavailable();
        } catch (IOException | IllegalArgumentException e) { throw TurnstileErrors.unavailable(); }
        JsonNode success = body.get("success");
        if (success == null || !success.isBoolean() || !success.booleanValue()
                || !properties.getHostnames().contains(body.path("hostname").asText("").toLowerCase(Locale.ROOT))
                || !action.equals(body.path("action").asText())
                || (expectedCData != null && !expectedCData.equals(body.path("cdata").asText()))
                || (expectedCData == null && !body.path("cdata").asText("").isEmpty()))
            throw TurnstileErrors.invalid();
        Instant issuedAt;
        try {
            issuedAt = Instant.parse(body.path("challenge_ts").asText());
            Instant now = Instant.now();
            if (issuedAt.isBefore(now.minusSeconds(300)) || issuedAt.isAfter(now.plusSeconds(30)))
                throw TurnstileErrors.invalid();
        } catch (java.time.format.DateTimeParseException e) { throw TurnstileErrors.invalid(); }
        // Cloudflare documents eventually consistent replay detection: reserve locally/distributed
        // AFTER successful provider validation, BEFORE any password checks/session issuance.
        state.reserveValidatedToken(token);
        return issuedAt;
    }
    private static String encode(String s) { return URLEncoder.encode(s, StandardCharsets.UTF_8); }
}
