package com.yieldengine.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.BrevoSmsProperties;
import com.sun.net.httpserver.HttpServer;
import com.yieldengine.exception.OtpDeliveryException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;

import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class BrevoSmsOtpSenderTest {
    private final ObjectMapper json = new ObjectMapper();
    private final AtomicInteger requests = new AtomicInteger();
    private HttpServer server;
    private URI endpoint;
    private String response;
    private int status;
    private String apiKeyHeader;
    private JsonNode payload;

    @BeforeEach
    void startLoopbackBrevoFixture() throws Exception {
        status = 201;
        response = "{\"messageId\":1511882900100020}";
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/v3/transactionalSMS/send", exchange -> {
            requests.incrementAndGet();
            assertEquals("POST", exchange.getRequestMethod());
            apiKeyHeader = exchange.getRequestHeaders().getFirst("api-key");
            assertEquals("application/json; charset=UTF-8", exchange.getRequestHeaders().getFirst("content-type"));
            payload = json.readTree(exchange.getRequestBody());
            byte[] body = response.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        endpoint = URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/v3/transactionalSMS/send");
    }

    @AfterEach
    void stopLoopbackFixture() {
        server.stop(0);
    }

    @Test
    void sendsTransactionalSmsUsingBrevoHeadersAndCountryCodeDigits() {
        var sender = sender(new BrevoSmsProperties("fixture-api-key", "ArenaPulse", true));
        assertTrue(sender.available());

        sender.send("+84912345678", "ArenaPulse: Mã xác thực 123456");

        assertEquals("fixture-api-key", apiKeyHeader);
        assertEquals("ArenaPulse", payload.path("sender").asText());
        assertEquals("84912345678", payload.path("recipient").asText());
        assertEquals("transactional", payload.path("type").asText());
        assertEquals("ArenaPulseOTP", payload.path("tag").asText());
        assertTrue(payload.path("unicodeEnabled").asBoolean());
        assertTrue(payload.path("content").asText().contains("123456"));
        assertEquals(1, requests.get());
    }

    @ParameterizedTest
    @ValueSource(strings = {"{}", "null", "not-json", "{\"messageId\":0}", "{\"messageId\":\"bad\"}"})
    void rejectsAcceptedHttpWithoutBrevoMessageId(String body) {
        response = body;
        assertThrows(OtpDeliveryException.class,
                () -> sender(new BrevoSmsProperties("fixture-api-key", "ArenaPulse", true))
                        .send("+84912345678", "OTP 123456"));
        assertEquals(1, requests.get());
    }

    @ParameterizedTest
    @ValueSource(ints = {200, 202, 400, 401, 429, 500})
    void rejectsNonCreatedResponsesWithoutRetry(int httpStatus) {
        status = httpStatus;
        assertThrows(OtpDeliveryException.class,
                () -> sender(new BrevoSmsProperties("fixture-api-key", "ArenaPulse", true))
                        .send("+84912345678", "OTP 123456"));
        assertEquals(1, requests.get());
    }

    @Test
    void missingCredentialsInvalidSenderOrPhoneFailBeforeNetwork() {
        var missingKey = sender(new BrevoSmsProperties("", "ArenaPulse", true));
        var invalidSender = sender(new BrevoSmsProperties("fixture-api-key", "Arena Pulse", true));
        assertFalse(missingKey.available());
        assertFalse(invalidSender.available());
        assertThrows(OtpDeliveryException.class, () -> missingKey.send("+84912345678", "OTP 123456"));
        assertThrows(OtpDeliveryException.class, () -> invalidSender.send("+84912345678", "OTP 123456"));
        assertThrows(OtpDeliveryException.class,
                () -> sender(new BrevoSmsProperties("fixture-api-key", "ArenaPulse", true))
                        .send("0912345678", "OTP 123456"));
        assertEquals(0, requests.get());
    }

    @Test
    void providerFailureDoesNotExposeSecretOrOtp() {
        status = 401;
        var exception = assertThrows(OtpDeliveryException.class,
                () -> sender(new BrevoSmsProperties("fixture-api-key", "ArenaPulse", true))
                        .send("+84912345678", "OTP 123456"));
        assertFalse(exception.toString().contains("fixture-api-key"));
        assertFalse(exception.toString().contains("123456"));
    }

    @Test
    void springRegistersBrevoSenderOnlyWhenBrevoIsTheSelectedProvider() {
        new ApplicationContextRunner().withUserConfiguration(BrevoSenderConfiguration.class)
                .withPropertyValues("account.verification.sms.provider=BREVO",
                        "account.verification.sms.brevo.api-key=fixture-api-key",
                        "account.verification.sms.brevo.sender=ArenaPulse",
                        "account.verification.sms.brevo.unicode-enabled=true")
                .run(context -> {
                    assertNull(context.getStartupFailure());
                    assertTrue(context.getBean(BrevoSmsOtpSender.class).available());
                    assertTrue(context.getBean(OtpSmsSender.class) instanceof BrevoSmsOtpSender);
                });

        new ApplicationContextRunner().withUserConfiguration(BrevoSenderConfiguration.class)
                .withPropertyValues("account.verification.sms.provider=SPEEDSMS",
                        "account.verification.sms.brevo.api-key=fixture-api-key",
                        "account.verification.sms.brevo.sender=ArenaPulse")
                .run(context -> {
                    assertNull(context.getStartupFailure());
                    assertFalse(context.containsBean("brevoSmsOtpSender"));
                });
    }

    private BrevoSmsOtpSender sender(BrevoSmsProperties properties) {
        var client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
        return new BrevoSmsOtpSender(properties, json, client, endpoint);
    }

    @Configuration(proxyBeanMethods = false)
    @EnableConfigurationProperties(BrevoSmsProperties.class)
    @Import(BrevoSmsOtpSender.class)
    static class BrevoSenderConfiguration {
        @Bean ObjectMapper objectMapper() { return new ObjectMapper(); }
    }
}
