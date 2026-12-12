package com.yieldengine.advisor;

import com.fasterxml.jackson.databind.JsonNode;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.ai.openai.api.OpenAiApi;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.retry.support.RetryTemplate;
import org.springframework.web.client.RestClient;

import java.net.InetSocketAddress;
import java.net.http.HttpClient;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;

import static com.yieldengine.advisor.AdvisorServiceTest.*;
import static org.assertj.core.api.Assertions.*;

/** Runs the real OpenAI adapter against a loopback fixture, never against a provider. */
class OpenAiAdapterFixtureTest {
    @Test
    void actualOpenAiWireRequestsAreBoundedStructuredAndCarryNoModelToolsOrProfile() throws Exception {
        List<JsonNode> bodies = new ArrayList<>();
        List<String> authorization = new ArrayList<>();
        HttpServer fixture = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        fixture.createContext("/v1/chat/completions", exchange -> {
            authorization.add(exchange.getRequestHeaders().getFirst("Authorization"));
            bodies.add(JSON.readTree(exchange.getRequestBody().readAllBytes()));
            String content = bodies.size() == 1
                    ? "{\"sportCode\":\"FOOTBALL\",\"area\":\"Thủ Đức\",\"players\":10,\"maxPriceVnd\":250000}"
                    : "{\"answer\":\"Có sân phù hợp. Hãy kiểm tra giá và lịch trống ở trang sân.\",\"followUpQuestions\":[\"Bạn muốn chơi lúc nào?\"],\"recommendedGroupIds\":[\"" + FIRST + "\"]}";
            var response = JSON.createObjectNode().put("id", "fixture-completion").put("object", "chat.completion")
                    .put("created", 1).put("model", "fixture-model");
            var choice = response.putArray("choices").addObject().put("index", 0).put("finish_reason", "stop");
            choice.putObject("message").put("role", "assistant").put("content", content);
            byte[] bytes = JSON.writeValueAsBytes(response);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        fixture.start();
        try {
            var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).build());
            factory.setReadTimeout(Duration.ofSeconds(10));
            var api = OpenAiApi.builder().apiKey("fixture-key-never-a-real-key")
                    .baseUrl("http://127.0.0.1:" + fixture.getAddress().getPort())
                    .restClientBuilder(RestClient.builder().requestFactory(factory)).build();
            var model = OpenAiChatModel.builder().openAiApi(api)
                    .defaultOptions(OpenAiChatOptions.builder().model("fixture-model").store(false)
                            .maxCompletionTokens(700).internalToolExecutionEnabled(false).build())
                    .retryTemplate(RetryTemplate.builder().maxAttempts(1).fixedBackoff(1).build()).build();
            var properties = new AdvisorProperties(); properties.setEnabled(true);
            var service = new AdvisorService(properties, new AdvisorConfiguration.ModelAccess(ChatClient.create(model)), JSON, Clock.systemUTC());
            assertThat(service.advise(request()).recommendedGroupIds()).containsExactly(FIRST);
            assertThat(bodies).hasSize(2);
            assertThat(authorization).containsOnly("Bearer fixture-key-never-a-real-key");
            assertThat(bodies.get(0).path("max_completion_tokens").asInt()).isEqualTo(180);
            assertThat(bodies.get(1).path("max_completion_tokens").asInt()).isEqualTo(700);
            for (JsonNode body : bodies) {
                assertThat(body.path("model").asText()).isEqualTo("fixture-model");
                assertThat(body.path("store").asBoolean(true)).isFalse();
                assertThat(body.hasNonNull("tools")).isFalse();
                assertThat(body.path("messages").get(0).path("role").asText()).isEqualTo("system");
                assertThat(body.toString()).doesNotContain("fixture-key", "userId", "Authorization", "sessionToken");
            }
        } finally {
            fixture.stop(0);
        }
    }
}
