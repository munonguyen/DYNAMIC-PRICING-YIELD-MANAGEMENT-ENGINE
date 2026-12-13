package com.yieldengine.advisor;

import org.springframework.ai.chat.client.ChatClient;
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

@Configuration
public class AdvisorConfiguration {
    /** An empty access object keeps startup working while the operator has not enabled/configured AI. */
    public record ModelAccess(ChatClient client) {}

    @Bean
    ModelAccess modelAccess(AdvisorProperties properties) {
        if (!properties.configured()) return new ModelAccess(null);
        String base = providerRoot(properties.getOpenaiBaseUrl());
        var http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3))
                .followRedirects(HttpClient.Redirect.NEVER).build();
        var requests = new JdkClientHttpRequestFactory(http);
        requests.setReadTimeout(Duration.ofSeconds(10));
        var rest = RestClient.builder().requestFactory(requests);
        if (properties.getWireApi() == AdvisorProperties.WireApi.RESPONSES) {
            var model = new ResponsesChatModel(rest.build(), URI.create(base + "/v1/responses"), properties);
            return new ModelAccess(ChatClient.create(model));
        }
        var api = OpenAiApi.builder()
                .apiKey(properties.getApiKey())
                .baseUrl(base)
                .restClientBuilder(rest)
                .build();
        var model = OpenAiChatModel.builder().openAiApi(api)
                .defaultOptions(OpenAiChatOptions.builder()
                        .model(properties.getModel())
                        .maxCompletionTokens(700)
                        .store(false)
                        .internalToolExecutionEnabled(false)
                        .build())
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
