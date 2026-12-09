package com.yieldengine.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.BrevoSmsProperties;
import com.yieldengine.exception.OtpDeliveryException;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.context.annotation.Primary;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;

/** Brevo transactional SMS transport for contact and account OTPs. */
@Service
@Primary
@ConditionalOnProperty(prefix = "account.verification.sms", name = "provider", havingValue = "BREVO")
public class BrevoSmsOtpSender implements OtpSmsSender {
    private static final URI ENDPOINT = URI.create("https://api.brevo.com/v3/transactionalSMS/send");
    private static final String E164 = "\\+[1-9][0-9]{6,14}";

    private final BrevoSmsProperties properties;
    private final ObjectMapper json;
    private final HttpClient http;
    private final URI endpoint;

    @Autowired
    public BrevoSmsOtpSender(BrevoSmsProperties properties, ObjectMapper json) {
        this(properties, json,
                HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build(), ENDPOINT);
    }

    BrevoSmsOtpSender(BrevoSmsProperties properties, ObjectMapper json, HttpClient http, URI endpoint) {
        this.properties = properties;
        this.json = json;
        this.http = http;
        this.endpoint = endpoint;
    }

    @Override
    public boolean available() {
        return properties.isConfigured();
    }

    @Override
    public void send(String target, String body) {
        if (!available() || target == null || !target.matches(E164) || body == null || body.isBlank()) {
            throw new OtpDeliveryException();
        }

        try {
            String payload = json.writeValueAsString(Map.of(
                    "sender", properties.sender(),
                    "recipient", target.substring(1),
                    "content", body,
                    "type", "transactional",
                    "tag", "ArenaPulseOTP",
                    "unicodeEnabled", properties.unicodeEnabled()));
            HttpRequest request = HttpRequest.newBuilder(endpoint)
                    .timeout(Duration.ofSeconds(10))
                    .header("api-key", properties.apiKey())
                    .header("accept", "application/json")
                    .header("content-type", "application/json; charset=UTF-8")
                    .POST(HttpRequest.BodyPublishers.ofString(payload, StandardCharsets.UTF_8))
                    .build();
            HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 201 || !hasMessageId(json.readTree(response.body()))) {
                throw new OtpDeliveryException();
            }
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            throw new OtpDeliveryException();
        } catch (Exception exception) {
            throw new OtpDeliveryException();
        }
    }

    private static boolean hasMessageId(JsonNode response) {
        if (response == null || response.isNull()) return false;
        String messageId = response.path("messageId").asText("");
        return messageId.matches("[1-9][0-9]*");
    }
}
