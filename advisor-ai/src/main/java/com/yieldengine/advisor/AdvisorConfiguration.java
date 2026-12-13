package com.yieldengine.advisor;

import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.model.NoopApiKey;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.ai.openai.api.OpenAiApi;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.retry.support.RetryTemplate;
import org.springframework.web.client.RestClient;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;
import java.util.Map;

import static com.yieldengine.advisor.AdvisorProperties.Provider.*;

@Configuration
public class AdvisorConfiguration {
    /** An empty access object keeps startup working while the operator has not enabled/configured AI. */
    public record ModelAccess(ChatClient client) {}

    @Bean
    ModelAccess modelAccess(AdvisorProperties properties) {
        if (!properties.configured()) return new ModelAccess(null);
        var http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3))
                .followRedirects(HttpClient.Redirect.NEVER).build();
        var requests = new JdkClientHttpRequestFactory(http);
        requests.setReadTimeout(Duration.ofSeconds(properties.getProvider() == OPENAI_COMPATIBLE ? 10 : 18));
        return buildClient(properties, RestClient.builder().requestFactory(requests));
    }

    static ModelAccess buildClient(AdvisorProperties properties, RestClient.Builder rest) {
        var provider = properties.getProvider();
        var api = OpenAiApi.builder().restClientBuilder(rest);
        var options = OpenAiChatOptions.builder().store(false).internalToolExecutionEnabled(false);
        // The free presets never inherit a custom model, URL, key or wire API.
        if (provider == OLLAMA_LOCAL) {
            api.baseUrl("http://127.0.0.1:11434").apiKey(new NoopApiKey());
            options.model("qwen3.5:0.8b").reasoningEffort("none");
        } else if (provider == OPENROUTER_FREE) {
            api.baseUrl("https://openrouter.ai/api").apiKey(properties.getOpenrouterKey());
            options.model("openrouter/free").extraBody(Map.of("provider", Map.of(
                    "data_collection", "deny", "max_price", Map.of("prompt", 0, "completion", 0, "request", 0))));
        } else {
            String base = providerRoot(properties.getOpenaiBaseUrl());
            if (properties.getWireApi() == AdvisorProperties.WireApi.RESPONSES) {
                var model = new ResponsesChatModel(rest.build(), URI.create(base + "/v1/responses"), properties);
                return new ModelAccess(ChatClient.create(model));
            }
            api.apiKey(properties.getApiKey()).baseUrl(base);
            options.model(properties.getModel()).maxCompletionTokens(700);
        }
        var model = OpenAiChatModel.builder().openAiApi(api.build())
                .defaultOptions(options.build())
                // A request performs at most two provider calls; no automatic retry fan-out.
                .retryTemplate(RetryTemplate.builder().maxAttempts(1).fixedBackoff(1).build())
                .build();
        return new ModelAccess(ChatClient.create(model));
    }

    static String providerRoot(String url) {
        URI base = URI.create(url);
        if (!"https".equalsIgnoreCase(base.getScheme()) || base.getHost() == null || base.getUserInfo() != null
                || base.getQuery() != null || base.getFragment() != null) {
            throw new IllegalArgumentException("ADVISOR_OPENAI_BASE_URL must be an operator-configured HTTPS URL");
        }
        return url.replaceFirst("/+$", "").replaceFirst("/v1$", "");
    }

    @Bean
    Clock advisorClock() { return Clock.systemUTC(); }
}
