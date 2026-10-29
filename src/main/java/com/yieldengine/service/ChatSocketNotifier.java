package com.yieldengine.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.entity.Conversation;
import com.yieldengine.entity.Message;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Best-effort async HTTP bridge pushing persisted chat messages to the Socket.IO realtime gateway.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ChatSocketNotifier {

    private final ObjectMapper objectMapper;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofMillis(600))
            .build();

    @Value("${arenapulse.chat-socket.url:http://127.0.0.1:18125}")
    private String socketBaseUrl;

    @Value("${arenapulse.chat-socket.secret:arenapulse-local-socket-bridge}")
    private String socketBridgeSecret;

    public void emitNewMessage(Conversation conversation, Message message) {
        if (socketBaseUrl == null || socketBaseUrl.isBlank()) {
            return;
        }
        try {
            Map<String, Object> envelope = new LinkedHashMap<>();
            envelope.put("event", "chat:message");
            envelope.put("conversationId", conversation.getId().toString());
            envelope.put("tenantId", conversation.getTenantId().toString());
            envelope.put("ownerUserId", conversation.getUserId().toString());

            Map<String, Object> msgDto = new LinkedHashMap<>();
            msgDto.put("id", Map.of(
                    "id", message.getId().getId().toString(),
                    "createdAt", message.getId().getCreatedAt().toString()
            ));
            msgDto.put("conversationId", message.getConversationId().toString());
            msgDto.put("senderUserId", message.getSenderUserId().toString());
            msgDto.put("senderRole", message.getSenderRole());
            msgDto.put("body", message.getBody());
            msgDto.put("tenantId", conversation.getTenantId().toString());

            envelope.put("data", msgDto);

            String json = objectMapper.writeValueAsString(envelope);
            HttpRequest req = HttpRequest.newBuilder()
                    .uri(URI.create(socketBaseUrl.replaceAll("/+$", "") + "/internal/chat-emit"))
                    .timeout(Duration.ofSeconds(2))
                    .header("Content-Type", "application/json")
                    .header("X-ArenaPulse-Socket-Key", socketBridgeSecret)
                    .POST(HttpRequest.BodyPublishers.ofString(json))
                    .build();

            httpClient.sendAsync(req, HttpResponse.BodyHandlers.discarding())
                    .exceptionally(ex -> {
                        log.debug("Socket.IO bridge unavailable for chat emit: {}", ex.getMessage());
                        return null;
                    });
        } catch (Exception ex) {
            log.debug("Skipped Socket.IO chat emit: {}", ex.getMessage());
        }
    }
}

