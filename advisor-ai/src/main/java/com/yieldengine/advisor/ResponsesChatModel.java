package com.yieldengine.advisor;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.http.MediaType;
import org.springframework.web.client.RestClient;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/** Synchronous Responses transport for the advisor's single system and user message pair. */
final class ResponsesChatModel implements ChatModel {
    private static final Logger log = LoggerFactory.getLogger(ResponsesChatModel.class);
    private static final int MAX_RESPONSE_BYTES = 128 * 1024;
    private static final ObjectMapper JSON = new ObjectMapper();
    private final RestClient client;
    private final URI endpoint;
    private final AdvisorProperties properties;

    ResponsesChatModel(RestClient client, URI endpoint, AdvisorProperties properties) {
        this.client = client;
        this.endpoint = endpoint;
        this.properties = properties;
    }

    @Override
    public ChatResponse call(Prompt prompt) {
        var options = (OpenAiChatOptions) prompt.getOptions();
        var payload = new LinkedHashMap<String, Object>();
        payload.put("model", properties.getModel());
        payload.put("instructions", prompt.getSystemMessage().getText());
        payload.put("input", prompt.getUserMessage().getText());
        payload.put("max_output_tokens", options.getMaxCompletionTokens());
        payload.put("store", false);
        payload.put("stream", false);
        var effort = properties.getReasoningEffort();
        if (effort != AdvisorProperties.ReasoningEffort.DEFAULT) {
            payload.put("reasoning", Map.of("effort", effort.name().toLowerCase(Locale.ROOT)));
        }
        return client.post().uri(endpoint).headers(headers -> headers.setBearerAuth(properties.getApiKey()))
                .contentType(MediaType.APPLICATION_JSON).accept(MediaType.APPLICATION_JSON).body(payload)
                .exchange((request, response) -> {
                    int status = response.getStatusCode().value();
                    if (status != 200) {
                        log.warn("Advisor provider returned HTTP {}", status);
                        throw new AdvisorUnavailableException();
                    }
                    byte[] bytes = response.getBody().readNBytes(MAX_RESPONSE_BYTES + 1);
                    if (bytes.length > MAX_RESPONSE_BYTES) throw new AdvisorUnavailableException();
                    String text = assistantText(JSON.readTree(bytes));
                    return new ChatResponse(List.of(new Generation(new AssistantMessage(text))));
                });
    }

    private static String assistantText(JsonNode response) {
        if ("max_output_tokens".equals(response.path("incomplete_details").path("reason").asText())) {
            log.warn("Advisor provider reached the output token limit");
            throw new AdvisorUnavailableException();
        }
        if (!"completed".equals(response.path("status").asText()) || response.hasNonNull("error")
                || !response.path("output").isArray()) throw new AdvisorUnavailableException();
        var text = new StringBuilder();
        for (JsonNode item : response.path("output")) {
            if ("reasoning".equals(item.path("type").asText())) continue;
            if (!"message".equals(item.path("type").asText()) || !"assistant".equals(item.path("role").asText())
                    || !"completed".equals(item.path("status").asText("completed"))
                    || !item.path("content").isArray()) throw new AdvisorUnavailableException();
            for (JsonNode part : item.path("content")) {
                if (!"output_text".equals(part.path("type").asText()) || !part.path("text").isTextual()) {
                    throw new AdvisorUnavailableException();
                }
                text.append(part.path("text").textValue());
            }
        }
        if (text.toString().isBlank()) throw new AdvisorUnavailableException();
        return text.toString();
    }
}
