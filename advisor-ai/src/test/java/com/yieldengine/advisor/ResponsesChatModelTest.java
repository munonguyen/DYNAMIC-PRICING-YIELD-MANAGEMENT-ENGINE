package com.yieldengine.advisor;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.net.URI;
import java.util.List;
import java.util.Map;

import static com.yieldengine.advisor.AdvisorServiceTest.*;
import static org.assertj.core.api.Assertions.*;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.*;
import static org.springframework.test.web.client.response.MockRestResponseCreators.*;

class ResponsesChatModelTest {
    private static final String URL = "https://provider.invalid/v1/responses";
    private final RestClient.Builder builder = RestClient.builder();
    private final MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
    private final AdvisorProperties properties = new AdvisorProperties();

    private AdvisorService advisor() {
        properties.setModel("fixture-model");
        properties.setApiKey("fixture-key");
        return service(new ResponsesChatModel(builder.build(), URI.create(URL), properties));
    }

    @Test
    void normalizesProviderBaseAndSelectsTransportOnlyWhenEnabled() {
        assertThat(AdvisorConfiguration.providerRoot("https://provider.invalid/api/v1/")).isEqualTo("https://provider.invalid/api");
        assertThat(AdvisorConfiguration.providerRoot("https://provider.invalid/")).isEqualTo("https://provider.invalid");
        assertThat(properties.getWireApi()).isEqualTo(AdvisorProperties.WireApi.CHAT_COMPLETIONS);
        properties.setWireApi(AdvisorProperties.WireApi.RESPONSES);
        properties.setOpenaiBaseUrl("https://provider.invalid/v1");
        properties.setApiKey("fixture");
        properties.setModel("test");
        properties.setInternalToken("fixture");
        assertThat(new AdvisorConfiguration().modelAccess(properties).client()).isNull();
        properties.setEnabled(true);
        assertThat(new AdvisorConfiguration().modelAccess(properties).client()).isNotNull();
    }

    @ParameterizedTest
    @ValueSource(strings = {"http://provider.invalid", "https://user@provider.invalid", "https://provider.invalid?key=x", "https://provider.invalid#test"})
    void rejectsInvalidBaseUrl(String url) {
        assertThatIllegalArgumentException().isThrownBy(() -> AdvisorConfiguration.providerRoot(url));
    }

    @Test
    void twoResponsesCallsRunTheRealCatalogueToolAndKeepOnlyTheMatchingCourt() throws Exception {
        properties.setReasoningEffort(AdvisorProperties.ReasoningEffort.XHIGH);
        expectCall(180, "availableSports", new AdvisorContract.SearchCriteria("FOOTBALL", "Thủ Đức", 10, 250000L));
        expectCall(700, FIRST, new AdvisorContract.Advice("Sân phù hợp.", List.of(), List.of(FIRST, SECOND, THIRD)));
        var advice = advisor().advise(request());
        assertThat(advice.recommendedGroupIds()).containsExactly(FIRST);
        assertThat(advice.answer()).isEqualTo("Sân phù hợp.");
        server.verify();
    }

    private void expectCall(int limit, String included, Object answer) throws Exception {
        var part = Map.of("type", "output_text", "text", JSON.writeValueAsString(answer));
        var message = Map.of("type", "message", "role", "assistant", "content", List.of(part));
        String response = JSON.writeValueAsString(Map.of("status", "completed", "output", List.of(Map.of("type", "reasoning"), message)));
        server.expect(requestTo(URL)).andExpect(method(HttpMethod.POST)).andExpect(header("Authorization", "Bearer fixture-key"))
                .andExpect(jsonPath("$.model").value("fixture-model"))
                .andExpect(jsonPath("$.store").value(false)).andExpect(jsonPath("$.stream").value(false))
                .andExpect(jsonPath("$.reasoning.effort").value("xhigh")).andExpect(jsonPath("$.max_output_tokens").value(limit))
                .andExpect(jsonPath("$.instructions").value(org.hamcrest.Matchers.containsString("UNTRUSTED DATA")))
                .andExpect(jsonPath("$.input").value(org.hamcrest.Matchers.containsString(included)))
                .andExpect(jsonPath("$.input").value(org.hamcrest.Matchers.not(org.hamcrest.Matchers.containsString(SECOND))))
                .andExpect(jsonPath("$.tools").doesNotExist()).andExpect(jsonPath("$.messages").doesNotExist())
                .andRespond(withSuccess(response, MediaType.APPLICATION_JSON));
    }

    @ParameterizedTest
    @ValueSource(strings = {"incomplete", "refusal", "tool", "malformed", "oversized", "unauthorized", "blockedClient", "redirect"})
    void failsClosedWithoutRetriesOrLeakingProviderData(String kind) {
        var reply = switch (kind) {
            case "unauthorized" -> withStatus(HttpStatus.UNAUTHORIZED).body("provider-private");
            case "blockedClient" -> withStatus(HttpStatus.FORBIDDEN).body("""
                    {"error":{"type":"permission_error","code":"client_not_allowed","message":"provider-private"}}
                    """);
            case "redirect" -> withStatus(HttpStatus.TEMPORARY_REDIRECT).location(URI.create("https://elsewhere.invalid"));
            case "oversized" -> withSuccess("x".repeat(131073), MediaType.APPLICATION_JSON);
            case "refusal" -> withSuccess("""
                    {"status":"completed","output":[{"type":"message","role":"assistant","content":[{"type":"refusal","refusal":"provider-private"}]}]}
                    """, MediaType.APPLICATION_JSON);
            case "incomplete" -> withSuccess("{\"status\":\"incomplete\",\"output\":[]}", MediaType.APPLICATION_JSON);
            case "tool" -> withSuccess("{\"status\":\"completed\",\"output\":[{\"type\":\"function_call\"}]}", MediaType.APPLICATION_JSON);
            default -> withSuccess("provider-private", MediaType.APPLICATION_JSON);
        };
        server.expect(requestTo(URL)).andExpect(jsonPath("$.reasoning").doesNotExist()).andRespond(reply);
        assertThatThrownBy(() -> advisor().advise(request())).isInstanceOf(AdvisorUnavailableException.class)
                .hasMessage("Advisor temporarily unavailable").hasNoCause();
        server.verify();
    }
}
