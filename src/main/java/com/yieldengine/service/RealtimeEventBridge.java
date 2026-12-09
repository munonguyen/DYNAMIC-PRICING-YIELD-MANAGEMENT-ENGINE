package com.yieldengine.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Non-blocking after-commit event publisher to the Socket.IO realtime gateway (:18125).
 * Ensures Socket.IO broadcasts never hold DB connections open and never emit uncommitted state.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class RealtimeEventBridge {

    private final ObjectMapper objectMapper;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofMillis(800))
            .build();

    @Value("${arenapulse.chat-socket.url:${ARENAPULSE_CHAT_SOCKET_URL:http://127.0.0.1:18125}}")
    private String socketBaseUrl;

    @Value("${arenapulse.chat-socket.secret:${ARENAPULSE_CHAT_SOCKET_SECRET:arenapulse-local-socket-bridge}}")
    private String socketBridgeSecret;

    public void emitAfterCommit(String eventName, List<String> rooms, Object data) {
        if (rooms == null || rooms.isEmpty() || socketBaseUrl == null || socketBaseUrl.isBlank()) {
            return;
        }
        if (TransactionSynchronizationManager.isActualTransactionActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    dispatchAsync(eventName, rooms, data);
                }
            });
        } else {
            dispatchAsync(eventName, rooms, data);
        }
    }

    private void dispatchAsync(String eventName, List<String> rooms, Object data) {
        try {
            Map<String, Object> envelope = new LinkedHashMap<>();
            envelope.put("event", eventName);
            envelope.put("rooms", rooms);
            envelope.put("data", data);

            String json = objectMapper.writeValueAsString(envelope);
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(socketBaseUrl.replaceAll("/+$", "") + "/internal/realtime-emit"))
                    .timeout(Duration.ofMillis(1500))
                    .header("Content-Type", "application/json")
                    .header("X-ArenaPulse-Socket-Key", socketBridgeSecret)
                    .POST(HttpRequest.BodyPublishers.ofString(json))
                    .build();

            httpClient.sendAsync(req, HttpResponse.BodyHandlers.ofString())
                    .thenAccept(res -> {
                        if (res.statusCode() >= 400) {
                            log.warn("Realtime socket bridge rejected {} with HTTP {}: {}", eventName, res.statusCode(), res.body());
                        }
                    })
                    .exceptionally(ex -> {
                        log.warn("Realtime socket bridge failed for {}: {}", eventName, ex.getMessage());
                        return null;
                    });
        } catch (Exception ex) {
            log.warn("Skipped realtime emit for {}: {}", eventName, ex.getMessage());
        }
    }
}

