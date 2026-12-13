package com.yieldengine.advisor;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.time.Clock;
import java.util.List;
import java.util.Map;

import static com.yieldengine.advisor.AdvisorContract.*;
import static com.yieldengine.advisor.AdvisorProperties.Provider;
import static com.yieldengine.advisor.AdvisorServiceTest.*;
import static org.assertj.core.api.Assertions.*;
import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class FreeProviderTest {
    private static final String OPENROUTER = "https://openrouter.ai/api/v1/chat/completions";
    private static final String OLLAMA = "http://127.0.0.1:11434/v1/chat/completions";
    private static final String FILTERS = """
            {"sportCode":"FOOTBALL","area":"Thủ Đức","players":10,"maxPriceVnd":250000}
            """;
    private final RestClient.Builder builder = RestClient.builder();
    private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();

    private AdvisorService advisor(Provider provider) {
        var props = new AdvisorProperties();
        props.setProvider(provider);
        props.setEnabled(true);
        props.setInternalToken("fixture-shared");
        props.setOpenrouterKey("fixture-router");
        props.setApiKey("fixture-other");
        props.setModel("paid-model");
        props.setOpenaiBaseUrl("https://other.invalid");
        props.setWireApi(AdvisorProperties.WireApi.RESPONSES);
        return new AdvisorService(props, AdvisorConfiguration.buildClient(props, builder), JSON, Clock.systemUTC());
    }

    private static String completion(String text, String finish) throws Exception {
        return JSON.writeValueAsString(Map.of("id", "fixture", "model", "fixture-model", "object", "chat.completion",
                "created", 1, "choices", List.of(Map.of("index", 0, "finish_reason", finish,
                        "message", Map.of("role", "assistant", "content", text)))));
    }

    @Test void requiresExplicitEnablementAndInternalTokenAndNeverReusesTheOriginalKey() {
        var props = new AdvisorProperties();
        assertThat(props.getProvider()).isEqualTo(Provider.OPENAI_COMPATIBLE);
        props.setProvider(Provider.OLLAMA_LOCAL);
        assertThat(props.configured()).isFalse();
        props.setEnabled(true);
        assertThat(props.configured()).isFalse();
        props.setInternalToken("fixture-shared");
        assertThat(props.configured()).isTrue();
        props.setProvider(Provider.OPENROUTER_FREE);
        props.setApiKey("fixture-other");
        assertThat(props.configured()).isFalse();
        props.setOpenrouterKey("fixture-router");
        assertThat(props.configured()).isTrue();
        props.setEnabled(false);
        assertThat(new AdvisorConfiguration().modelAccess(props).client()).isNull();
    }

    @ParameterizedTest @EnumSource(value = Provider.class, names = {"OPENROUTER_FREE", "OLLAMA_LOCAL"})
    void oneStructuredRequestUsesOnlyTheSelectedFreeRoute(Provider provider) throws Exception {
        boolean local = provider == Provider.OLLAMA_LOCAL;
        var call = server.expect(requestTo(local ? OLLAMA : OPENROUTER))
                .andExpect(jsonPath("$.model").value(local ? "qwen3.5:0.8b" : "openrouter/free"))
                .andExpect(jsonPath("$.max_tokens").value(180))
                .andExpect(jsonPath("$.response_format.type").value("json_schema"))
                .andExpect(jsonPath("$.response_format.json_schema.strict").value(true))
                .andExpect(jsonPath("$.store").value(false)).andExpect(jsonPath("$.tools").doesNotExist())
                .andExpect(jsonPath("$.messages[1].content").value(containsString("availableSports")))
                .andExpect(content().string(not(anyOf(containsString("fixture-"), containsString("paid-model"),
                        containsString(FIRST), containsString(TENANT), containsString("venueAddress"), containsString("assistant")))));
        if (local) {
            call.andExpect(headerDoesNotExist("Authorization")).andExpect(jsonPath("$.reasoning_effort").value("none"))
                    .andExpect(jsonPath("$.provider").doesNotExist());
        } else {
            call.andExpect(header("Authorization", "Bearer fixture-router"))
                    .andExpect(jsonPath("$.provider.data_collection").value("deny"))
                    .andExpect(jsonPath("$.provider.max_price.prompt").value(0))
                    .andExpect(jsonPath("$.provider.max_price.completion").value(0))
                    .andExpect(jsonPath("$.provider.max_price.request").value(0));
        }
        call.andRespond(withSuccess(completion(FILTERS, "stop"), MediaType.APPLICATION_JSON));
        var advice = advisor(provider).advise(request());
        assertThat(advice.recommendedGroupIds()).containsExactly(FIRST);
        assertThat(advice.answer()).contains("lịch trống");
        server.verify();
    }

    @Test void quotaFailureDoesNotRetrySwitchProvidersOrExposeDetails() {
        server.expect(requestTo(OPENROUTER)).andRespond(withStatus(HttpStatus.TOO_MANY_REQUESTS).body("private details"));
        assertThatThrownBy(() -> advisor(Provider.OPENROUTER_FREE).advise(request()))
                .isInstanceOf(AdvisorUnavailableException.class).hasMessage("Advisor temporarily unavailable").hasNoCause();
        server.verify();
    }

    @Test void changingSportDiscardsEarlierGroupSizeAndLimitsTheModelToTheNewSport() throws Exception {
        String badminton = """
                {"sportCode":"BADMINTON","area":"Thủ Đức","players":4,"maxPriceVnd":150000}
                """;
        server.expect(requestTo(OLLAMA))
                .andExpect(jsonPath("$.messages[1].content").value(containsString("BADMINTON")))
                .andExpect(jsonPath("$.messages[1].content").value(not(containsString("FOOTBALL"))))
                .andExpect(jsonPath("$.messages[1].content").value(not(containsString("10 người"))))
                .andRespond(withSuccess(completion(badminton, "stop"), MediaType.APPLICATION_JSON));
        var input = new Request("Đổi sang cầu lông ở Thủ Đức cho 4 người, tối đa 150k/ca.", "vi",
                List.of(new Turn("user", "Sân bóng đá cho 10 người")), request().catalogue());
        assertThat(advisor(Provider.OLLAMA_LOCAL).advise(input).recommendedGroupIds()).containsExactly(THIRD);
        server.verify();
    }

    @Test void followUpCanUseTheUserSportButCannotUseAnAssistantSuggestion() throws Exception {
        server.expect(requestTo(OLLAMA))
                .andExpect(jsonPath("$.messages[1].content").value(containsString("Football for 10")))
                .andExpect(jsonPath("$.messages[1].content").value(not(containsString("Try badminton"))))
                .andRespond(withSuccess(completion(FILTERS, "stop"), MediaType.APPLICATION_JSON));
        var input = new Request("Thu Duc, 250000 VND per slot", "en",
                List.of(new Turn("user", "Football for 10"), new Turn("assistant", "Try badminton")), request().catalogue());
        var result = advisor(Provider.OLLAMA_LOCAL).advise(input);
        assertThat(result.recommendedGroupIds()).containsExactly(FIRST);
        assertThat(result.answer()).contains("availability");
        server.verify();
    }

    @ParameterizedTest @ValueSource(strings = {"missing", "extra", "truncated", "invalid"})
    void invalidResponsesNeverBecomeUnfilteredSearches(String kind) throws Exception {
        String filters = switch (kind) {
            case "missing" -> "{}";
            case "extra" -> FILTERS.replace("}", ",\"recommendedGroupIds\":[]}");
            case "invalid" -> "not-json";
            default -> FILTERS;
        };
        server.expect(requestTo(OLLAMA)).andRespond(withSuccess(
                completion(filters, "truncated".equals(kind) ? "length" : "stop"), MediaType.APPLICATION_JSON));
        assertThatThrownBy(() -> advisor(Provider.OLLAMA_LOCAL).advise(request())).isInstanceOf(AdvisorUnavailableException.class);
        server.verify();
    }

    @ParameterizedTest @ValueSource(strings = {"Hello", "Cricket for 10 in Thu Duc", "Football in Paris"})
    void hallucinatedSportOrAreaCannotProduceRecommendations(String message) throws Exception {
        server.expect(requestTo(OLLAMA)).andRespond(withSuccess(completion(FILTERS, "stop"), MediaType.APPLICATION_JSON));
        var result = advisor(Provider.OLLAMA_LOCAL).advise(new Request(message, "en", List.of(), request().catalogue()));
        assertThat(result.recommendedGroupIds()).isEmpty();
        assertThat(result.answer()).startsWith("Which ");
        server.verify();
    }
}
