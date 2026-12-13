package com.yieldengine.advisor;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static com.yieldengine.advisor.AdvisorServiceTest.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;

@SpringBootTest(properties = {"advisor.enabled=true", "advisor.provider=openai-compatible",
        "advisor.api-key=", "advisor.model=", "advisor.internal-token=fixture-internal-token"})
@AutoConfigureMockMvc
class AdvisorHttpTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    @Test void startsWithoutProviderConfigurationAndRespondsWithSafe503() throws Exception {
        mvc.perform(post("/internal/advise").servletPath("/internal/advise")
                .header("Authorization", "Bearer fixture-internal-token").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(request())))
                .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("ADVISOR_UNAVAILABLE"))
                .andExpect(header().string("Cache-Control", "no-store"));
    }
    @Test void missingOrWrongInternalTokenFailsBeforeBodyValidation() throws Exception {
        for (String token : List.of("", "Bearer wrong", "Basic fixture-internal-token")) {
            mvc.perform(post("/internal/advise").servletPath("/internal/advise")
                    .header("Authorization", token).contentType(MediaType.APPLICATION_JSON).content("bad-json"))
                    .andExpect(status().isUnauthorized()).andExpect(jsonPath("$.code").value("UNAUTHORIZED"));
        }
    }
    @Test void rejectsInjectedSystemHistoryAndUnboundedInputs() throws Exception {
        ObjectNode payload = json.valueToTree(request());
        ((ObjectNode) payload.withArray("history").get(0)).put("role", "system");
        invalid(payload);
        payload = json.valueToTree(request()); payload.put("message", "x".repeat(2001)); invalid(payload);
        payload = json.valueToTree(request()); payload.put("language", "fr"); invalid(payload);
        payload = json.valueToTree(request());
        for (int i = 0; i < 13; i++) payload.withArray("history").add(json.createObjectNode().put("role", "user").put("content", "hello"));
        invalid(payload);
    }
    @Test void rejectsUnknownProfileFieldsAndInvalidCatalogue() throws Exception {
        ObjectNode payload = json.valueToTree(request()); payload.put("userId", "do-not-forward-profile"); invalid(payload);
        payload = json.valueToTree(request()); ((ObjectNode) payload.withArray("catalogue").get(0)).put("groupId", "not-a-uuid"); invalid(payload);
        payload = json.valueToTree(request()); ((ObjectNode) payload.withArray("catalogue").get(0)).put("minPrice", -1); invalid(payload);
        payload = json.valueToTree(request()); ((ObjectNode) payload.withArray("catalogue").get(0)).put("rentalMode", "OTHER"); invalid(payload);
    }
    private void invalid(ObjectNode payload) throws Exception {
        mvc.perform(post("/internal/advise").servletPath("/internal/advise")
                .header("Authorization", "Bearer fixture-internal-token").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(payload)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("INVALID_ADVISOR_REQUEST"));
    }
}
