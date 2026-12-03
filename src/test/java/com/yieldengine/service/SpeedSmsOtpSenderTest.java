package com.yieldengine.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import com.yieldengine.exception.OtpDeliveryException;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.concurrent.atomic.AtomicInteger;

import static org.junit.jupiter.api.Assertions.*;

class SpeedSmsOtpSenderTest {
    private HttpServer server;
    private URI endpoint;
    private String response;
    private int status;
    private String authorization;
    private JsonNode payload;
    private final AtomicInteger requests = new AtomicInteger();

    @BeforeEach
    void startProviderFixture() throws Exception {
        status = 200;
        response = "{\"status\":\"success\",\"code\":\"00\",\"data\":{\"tranId\":123,\"totalSMS\":1,\"invalidPhone\":[]}}";
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/sms/send", exchange -> {
            requests.incrementAndGet();
            authorization = exchange.getRequestHeaders().getFirst("Authorization");
            assertEquals("POST", exchange.getRequestMethod());
            assertTrue(exchange.getRequestHeaders().getFirst("Content-Type").startsWith("application/json"));
            payload = new ObjectMapper().readTree(exchange.getRequestBody());
            byte[] body = response.getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(status, body.length);
            exchange.getResponseBody().write(body);
            exchange.close();
        });
        server.start();
        endpoint = URI.create("http://127.0.0.1:" + server.getAddress().getPort() + "/sms/send");
    }

    @AfterEach
    void stopProviderFixture() {
        server.stop(0);
    }

    @Test
    void sendsJsonWithBasicTokenAuthenticationAndNormalizedInternationalPhone() throws Exception {
        var speedSms = new SpeedSmsOtpSender("fixture-token", 2, "", endpoint);
        var delivery = new ContactOtpDeliveryService(null, "", "", false,
                "", "", "", "", speedSms, "AUTO");
        assertTrue(delivery.available("PHONE"));
        delivery.send("PHONE", "+84912345678", "123456");
        assertEquals("Basic " + Base64.getEncoder().encodeToString("fixture-token:x".getBytes(StandardCharsets.UTF_8)), authorization);
        assertEquals("+84912345678", payload.path("to").get(0).asText());
        assertEquals(1, payload.path("to").size());
        assertEquals(2, payload.path("sms_type").asInt());
        assertEquals("", payload.path("sender").asText());
        assertTrue(payload.path("content").asText().contains("123456"));
        assertEquals(1, requests.get());
    }

    @Test
    void convertsBrandnameContentToUnaccentedTextWithoutChangingOtp() throws Exception {
        new SpeedSmsOtpSender("fixture-token", 3, "ArenaPulse", endpoint)
                .send("+84912345678", "Mã xác thực đặt sân: 123456");
        assertEquals("Ma xac thuc dat san: 123456", payload.path("content").asText());
        assertEquals("ArenaPulse", payload.path("sender").asText());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"status\":\"error\",\"code\":\"300\",\"message\":\"fixture rejected\"}",
            "{\"status\":\"success\",\"code\":\"00\",\"data\":{\"tranId\":123,\"totalSMS\":0,\"invalidPhone\":[]}}",
            "{\"status\":\"success\",\"code\":\"00\",\"data\":{\"tranId\":123,\"totalSMS\":1,\"invalidPhone\":[\"+84912345678\"]}}",
            "{\"status\":\"success\",\"code\":\"00\",\"data\":{\"totalSMS\":1,\"invalidPhone\":[]}}",
            "{\"status\":\"success\",\"code\":\"00\",\"data\":{\"tranId\":null,\"totalSMS\":1,\"invalidPhone\":[]}}",
            "{\"status\":\"success\",\"code\":\"00\",\"data\":{\"tranId\":-1,\"totalSMS\":1,\"invalidPhone\":[]}}",
            "{\"status\":\"success\",\"code\":\"00\",\"data\":{\"tranId\":123,\"totalSMS\":1}}",
            "{\"status\":\"success\",\"code\":\"00\",\"data\":{\"tranId\":123,\"totalSMS\":1,\"invalidPhone\":[]},\"invalidPhone\":[\"+84912345678\"]}",
            "{}", "null", "not-json"
    })
    void rejectsProviderErrorsAndIncompleteAcknowledgmentsWithoutRetryOrCredentialLeak(String body) {
        response = body;
        var delivery = new ContactOtpDeliveryService(null, "", "", false,
                "AC" + "0".repeat(32), "twilio-fixture", "+14155552671", "",
                new SpeedSmsOtpSender("fixture-token", 2, "", endpoint), "AUTO");
        var exception = assertThrows(OtpDeliveryException.class,
                () -> delivery.send("PHONE", "+84912345678", "123456"));
        assertFalse(exception.toString().contains("fixture-token"));
        assertFalse(exception.toString().contains("123456"));
        assertNull(exception.getCause());
        assertEquals(1, requests.get());
    }

    @ParameterizedTest
    @ValueSource(ints = {302, 401, 429, 500})
    void rejectsHttpFailureEvenWithSuccessJson(int httpStatus) {
        status = httpStatus;
        assertThrows(OtpDeliveryException.class,
                () -> new SpeedSmsOtpSender("fixture-token", 2, "", endpoint).send("+84912345678", "123456"));
        assertEquals(1, requests.get());
    }

    @Test
    void missingConfigurationAndInvalidPhoneFailBeforeNetwork() {
        assertFalse(new SpeedSmsOtpSender("", 2, "", endpoint).available());
        assertFalse(new SpeedSmsOtpSender("fixture-token", 3, "", endpoint).available());
        assertFalse(new SpeedSmsOtpSender("fixture-token", 5, "", endpoint).available());
        assertFalse(new SpeedSmsOtpSender("fixture-token", 1, "", endpoint).available());
        assertFalse(new SpeedSmsOtpSender("bad:token", 2, "", endpoint).available());
        assertThrows(OtpDeliveryException.class,
                () -> new SpeedSmsOtpSender("fixture-token", 2, "", endpoint).send("0912345678", "123456"));
        assertEquals(0, requests.get());
    }
    @Test
    void explicitDisableOrUnsupportedProviderBlocksTheNetworkEvenWithCredentials() {
        for (var sender : java.util.List.of(
                new SpeedSmsOtpSender("fixture-token", 2, "", false, "SPEEDSMS", endpoint),
                new SpeedSmsOtpSender("fixture-token", 2, "", true, "TWILIO", endpoint),
                new SpeedSmsOtpSender("fixture-token", 2, "", true, "UNKNOWN", endpoint))) {
            assertFalse(sender.available());
            assertThrows(OtpDeliveryException.class, () -> sender.send("+84912345678", "123456"));
        }
        assertEquals(0, requests.get());
    }

}
