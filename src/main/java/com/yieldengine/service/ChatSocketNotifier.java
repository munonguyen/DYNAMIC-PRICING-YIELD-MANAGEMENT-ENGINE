package com.yieldengine.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/**
 * Post-commit async HTTP bridge pushing persisted chat messages to the Socket.IO realtime gateway.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ChatSocketNotifier {
    private static final int MAX_ATTEMPTS = 3;

    private final ObjectMapper objectMapper;
    private final HttpClient httpClient = HttpClient.newBuilder()
            .version(HttpClient.Version.HTTP_1_1)
            .connectTimeout(Duration.ofMillis(600))
            .build();

    @Value("${arenapulse.chat-socket.url:${ARENAPULSE_CHAT_SOCKET_URL:http://127.0.0.1:18125}}")
    private String socketBaseUrl;

    @Value("${arenapulse.chat-socket.secret:${ARENAPULSE_CHAT_SOCKET_SECRET:arenapulse-local-socket-bridge}}")
    private String socketBridgeSecret;

    public record MessageCommitted(
            UUID conversationId,
            UUID tenantId,
            UUID ownerUserId,
            UUID messageId,
            Instant createdAt,
            UUID senderUserId,
            String senderRole,
            String body
    ) {}

    public record CommunityMessageCommitted(
            UUID conversationId,
            UUID messageId,
            Instant createdAt,
            UUID senderUserId,
            String senderName,
            String senderAvatarUrl,
            List<UUID> participantUserIds,
            String body
    ) {}

    public record CommunityConversationCreated(UUID conversationId, List<UUID> participantUserIds) {}

    @TransactionalEventListener(fallbackExecution = true)
    public void emitNewMessage(MessageCommitted message) {
        if (socketBaseUrl == null || socketBaseUrl.isBlank()) {
            return;
        }
        try {
            var payload = Map.of(
                    "event", "chat:message",
                    "conversationId", message.conversationId(),
                    "tenantId", message.tenantId(),
                    "ownerUserId", message.ownerUserId(),
                    "data", Map.of(
                            "id", Map.of("id", message.messageId(), "createdAt", message.createdAt().toString()),
                            "conversationId", message.conversationId(),
                            "tenantId", message.tenantId(),
                            "senderUserId", message.senderUserId(),
                            "senderRole", message.senderRole(),
                            "body", message.body()
                    )
            );
            var request = HttpRequest.newBuilder()
                    .uri(URI.create(socketBaseUrl.replaceAll("/+$", "") + "/internal/chat-emit"))
                    .timeout(Duration.ofSeconds(2))
                    .header("Content-Type", "application/json")
                    .header("X-ArenaPulse-Socket-Key", socketBridgeSecret)
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload)))
                    .build();
            deliver(request, message.messageId(), message.conversationId(), 1, System.nanoTime());
        } catch (Exception ex) {
            log.warn("Chat broadcast setup failed messageId={} conversationId={}",
                    message.messageId(), message.conversationId(), ex);
        }
    }

    @TransactionalEventListener(fallbackExecution = true)
    public void emitCommunityMessage(CommunityMessageCommitted message) {
        if (socketBaseUrl == null || socketBaseUrl.isBlank()) return;
        try {
            var payload = Map.of(
                    "event", "chat:message",
                    // A previously joined room can outlive membership. Deliver only to current recipients.
                    "rooms", message.participantUserIds().stream().map(id -> "user:" + id).toList(),
                    "data", Map.of(
                            "id", Map.of("id", message.messageId(), "createdAt", message.createdAt().toString()),
                            "conversationId", message.conversationId(),
                            "senderUserId", message.senderUserId(),
                            "senderName", message.senderName(),
                            "senderAvatarUrl", message.senderAvatarUrl() == null ? "" : message.senderAvatarUrl(),
                            "senderRole", "USER",
                            "body", message.body()
                    )
            );
            var request = HttpRequest.newBuilder()
                    .uri(URI.create(socketBaseUrl.replaceAll("/+$", "") + "/internal/chat-emit"))
                    .timeout(Duration.ofSeconds(2))
                    .header("Content-Type", "application/json")
                    .header("X-ArenaPulse-Socket-Key", socketBridgeSecret)
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload)))
                    .build();
            deliver(request, message.messageId(), message.conversationId(), 1, System.nanoTime());
        } catch (Exception ex) {
            log.warn("Community chat broadcast setup failed messageId={} conversationId={}",
                    message.messageId(), message.conversationId(), ex);
        }
    }

    @TransactionalEventListener(fallbackExecution = true)
    public void emitCommunityConversationCreated(CommunityConversationCreated conversation) {
        if (socketBaseUrl == null || socketBaseUrl.isBlank()) return;
        try {
            var payload = Map.of(
                    "event", "community:inbox-refresh",
                    "rooms", conversation.participantUserIds().stream().map(id -> "user:" + id).toList(),
                    "data", Map.of("conversationId", conversation.conversationId())
            );
            var request = HttpRequest.newBuilder()
                    .uri(URI.create(socketBaseUrl.replaceAll("/+$", "") + "/internal/chat-emit"))
                    .timeout(Duration.ofSeconds(2))
                    .header("Content-Type", "application/json")
                    .header("X-ArenaPulse-Socket-Key", socketBridgeSecret)
                    .POST(HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(payload)))
                    .build();
            httpClient.sendAsync(request, HttpResponse.BodyHandlers.discarding())
                    .exceptionally(ex -> {
                        log.warn("Community inbox refresh broadcast unavailable conversationId={}", conversation.conversationId());
                        return null;
                    });
        } catch (Exception ex) {
            log.warn("Community inbox refresh setup failed conversationId={}", conversation.conversationId(), ex);
        }
    }

    private void deliver(HttpRequest request, UUID messageId, UUID conversationId, int attempt, long startedAt) {
        httpClient.sendAsync(request, HttpResponse.BodyHandlers.discarding()).whenComplete((response, error) -> {
            int status = response == null ? 0 : response.statusCode();
            if (status >= 200 && status < 300) {
                log.debug("Chat broadcast accepted messageId={} conversationId={} attempt={} elapsedMs={}",
                        messageId, conversationId, attempt,
                        TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedAt));
            } else if (attempt < MAX_ATTEMPTS && (error != null || status >= 500 || status == 429)) {
                CompletableFuture.delayedExecutor(250L * attempt, TimeUnit.MILLISECONDS)
                        .execute(() -> deliver(request, messageId, conversationId, attempt + 1, startedAt));
            } else {
                log.warn("Chat broadcast unavailable messageId={} conversationId={} attempts={} httpStatus={} cause={}",
                        messageId, conversationId, attempt, status,
                        error == null ? null : error.getClass().getSimpleName());
            }
        });
    }
}
