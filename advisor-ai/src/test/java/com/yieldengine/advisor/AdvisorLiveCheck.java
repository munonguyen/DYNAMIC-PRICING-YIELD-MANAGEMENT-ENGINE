package com.yieldengine.advisor;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import static com.yieldengine.advisor.AdvisorServiceTest.*;
import static org.assertj.core.api.Assertions.assertThat;

/** Explicit -Dtest=AdvisorLiveCheck only. Uses a fictional catalogue and never starts a listener. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE,
        properties = {"advisor.enabled=true", "advisor.internal-token=${random.uuid}"})
class AdvisorLiveCheck {
    @Autowired AdvisorProperties properties;
    @Autowired AdvisorService service;

    @Test
    void providerFindsOnlyTheAffordableFootballCourt() {
        if (properties.getProvider() == AdvisorProperties.Provider.OPENAI_COMPATIBLE) {
            assertThat(System.getenv("ADVISOR_OPENAI_BASE_URL")).isNotBlank();
            assertThat(System.getenv("ADVISOR_MODEL")).isNotBlank();
        } else {
            assertThat(System.getenv("ADVISOR_PROVIDER")).isNotBlank();
        }
        assertThat(properties.configured()).as("Explicit provider configuration").isTrue();
        var result = service.advise(request());
        assertThat(result.answer().isBlank()).isFalse();
        assertThat(result.recommendedGroupIds()).containsExactly(FIRST);
    }
}
