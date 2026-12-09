package com.yieldengine.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;

import java.net.InetSocketAddress;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

class RealtimeEventBridgeConfigurationTest {
    private record Delivery(String path, String secret) {}

    @Test
    void environmentSettingsRouteChatAndCommunityThroughTheSameGateway() throws Exception {
        verifyDelivery(false);
    }

    @Test
    void explicitSpringPropertiesTakePrecedenceOverEnvironmentAliases() throws Exception {
        verifyDelivery(true);
    }

    private void verifyDelivery(boolean explicitProperties) throws Exception {
        var deliveries = new LinkedBlockingQueue<Delivery>();
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/internal/", exchange -> {
            exchange.getRequestBody().readAllBytes();
            deliveries.add(new Delivery(exchange.getRequestURI().getPath(),
                    exchange.getRequestHeaders().getFirst("X-ArenaPulse-Socket-Key")));
            exchange.sendResponseHeaders(202, -1);
            exchange.close();
        });
        server.start();
        try {
            String url = "http://127.0.0.1:" + server.getAddress().getPort();
            String expectedSecret = explicitProperties ? "property-fixture" : "env-fixture";
            var runner = new ApplicationContextRunner()
                    .withUserConfiguration(RealtimeEventBridge.class, ChatSocketNotifier.class)
                    .withBean(ObjectMapper.class, ObjectMapper::new)
                    .withPropertyValues("ARENAPULSE_CHAT_SOCKET_URL=" + url,
                            "ARENAPULSE_CHAT_SOCKET_SECRET=env-fixture");
            if (explicitProperties) {
                runner = runner.withPropertyValues("ARENAPULSE_CHAT_SOCKET_URL=http://127.0.0.1:1",
                        "arenapulse.chat-socket.url=" + url,
                        "arenapulse.chat-socket.secret=" + expectedSecret);
            }
            runner.run(context -> {
                assertNull(context.getStartupFailure());
                context.getBean(RealtimeEventBridge.class).emitAfterCommit(
                        "community:post_updated", List.of("community:feed"), Map.of("fixture", true));
                context.getBean(ChatSocketNotifier.class).emitNewMessage(new ChatSocketNotifier.MessageCommitted(
                        UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(),
                        Instant.now(), UUID.randomUUID(), "USER", "fixture"));

                var first = deliveries.poll(5, TimeUnit.SECONDS);
                var second = deliveries.poll(5, TimeUnit.SECONDS);
                assertNotNull(first, "Community and chat must both reach the configured gateway");
                assertNotNull(second, "Community and chat must both reach the configured gateway");
                assertEquals(java.util.Set.of("/internal/realtime-emit", "/internal/chat-emit"),
                        java.util.Set.of(first.path(), second.path()));
                assertEquals(expectedSecret, first.secret());
                assertEquals(expectedSecret, second.secret());
            });
        } finally {
            server.stop(0);
        }
    }
}
