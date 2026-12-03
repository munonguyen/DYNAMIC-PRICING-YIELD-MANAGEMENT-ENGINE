package com.yieldengine.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.exception.OtpDeliveryException;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.time.Duration;
import java.util.Base64;
import java.util.List;
import java.util.Map;

@Service
public class SpeedSmsOtpSender implements OtpSmsSender {
    private static final URI ENDPOINT = URI.create("https://api.speedsms.vn/index.php/sms/send");
    private final String accessToken;
    private final boolean enabled;
    private final String provider;
    private final int smsType;
    private final String sender;
    private final URI endpoint;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build();
    private final ObjectMapper json = new ObjectMapper();

    @Autowired
    public SpeedSmsOtpSender(
            @Value("${account.verification.sms.speedsms.access-token:}") String accessToken,
            @Value("${account.verification.sms.speedsms.sms-type:2}") int smsType,
            @Value("${account.verification.sms.speedsms.sender:}") String sender,
            @Value("${account.verification.sms.speedsms.enabled:false}") boolean enabled,
            @Value("${account.verification.sms.provider:SPEEDSMS}") String provider) {
        this(accessToken, smsType, sender, enabled, provider, ENDPOINT);
    }

    /** Existing standalone caller compatibility; Spring always uses the explicit enable gate. */
    @Deprecated(forRemoval = true)
    public SpeedSmsOtpSender(String accessToken, int smsType, String sender) {
        this(accessToken, smsType, sender, true, "SPEEDSMS", ENDPOINT);
    }

    SpeedSmsOtpSender(String accessToken, int smsType, String sender, URI endpoint) {
        this(accessToken, smsType, sender, true, "SPEEDSMS", endpoint);
    }

    SpeedSmsOtpSender(String accessToken, int smsType, String sender,
                      boolean enabled, String provider, URI endpoint) {
        this.enabled = enabled;
        this.provider = provider == null ? "SPEEDSMS" : provider.strip().toUpperCase(java.util.Locale.ROOT);
        this.accessToken = accessToken == null ? "" : accessToken.strip();
        this.smsType = smsType;
        this.sender = sender == null ? "" : sender.strip();
        this.endpoint = endpoint;
    }

    public boolean configured() {
        return StringUtils.hasText(accessToken);
    }

    @Override
    public boolean available() {
        return enabled && ("SPEEDSMS".equals(provider) || "AUTO".equals(provider)) && configured() && accessToken.indexOf(':') < 0
                && !accessToken.contains("\r") && !accessToken.contains("\n")
                && smsType >= 2 && smsType <= 6
                && ((smsType != 3 && smsType != 5) || StringUtils.hasText(sender));
    }

    @Override
    public void send(String target, String body) throws IOException, InterruptedException {
        if (!available() || target == null || !target.matches("\\+[1-9][0-9]{6,14}")) {
            throw new OtpDeliveryException();
        }
        // SpeedSMS brandname/fixed-number routes do not support Vietnamese accents.
        String content = smsType == 3 || smsType == 4 || smsType == 6
                ? Normalizer.normalize(body, Normalizer.Form.NFD).replaceAll("\\p{M}+", "")
                    .replace('đ', 'd').replace('Đ', 'D')
                : body;
        String authorization = Base64.getEncoder().encodeToString((accessToken + ":x").getBytes(StandardCharsets.UTF_8));
        HttpRequest request = HttpRequest.newBuilder(endpoint)
                .timeout(Duration.ofSeconds(10))
                .header("Authorization", "Basic " + authorization)
                .header("Content-Type", "application/json; charset=UTF-8")
                .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(Map.of(
                        "to", List.of(target), "content", content, "sms_type", smsType, "sender", sender))))
                .build();
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() < 200 || response.statusCode() >= 300) throw new OtpDeliveryException();
        JsonNode result = json.readTree(response.body());
        JsonNode data = result == null ? json.missingNode() : result.path("data");
        if (result == null || !"success".equals(result.path("status").asText())
                || !"00".equals(result.path("code").asText())
                || !data.path("tranId").asText().matches("[1-9][0-9]*")
                || data.path("totalSMS").asInt() <= 0
                || !data.path("invalidPhone").isArray() || !data.path("invalidPhone").isEmpty()
                || (result.has("invalidPhone") && (!result.path("invalidPhone").isArray() || !result.path("invalidPhone").isEmpty()))) {
            throw new OtpDeliveryException();
        }
        // Provider acceptance permits checking the OTP; it does not prove handset delivery.
    }
}
