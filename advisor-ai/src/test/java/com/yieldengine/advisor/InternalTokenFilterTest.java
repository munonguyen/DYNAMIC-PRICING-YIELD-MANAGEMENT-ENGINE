package com.yieldengine.advisor;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.*;

class InternalTokenFilterTest {
    @Test void missingSecretIsUnavailableAndNeverPassesRequest() throws Exception {
        var request = new MockHttpServletRequest(); request.setServletPath("/internal/advise");
        var response = new MockHttpServletResponse(); var calls = new AtomicInteger();
        new InternalTokenFilter(new AdvisorProperties()).doFilter(request, response, (a,b) -> calls.incrementAndGet());
        assertThat(response.getStatus()).isEqualTo(503);
        assertThat(response.getContentAsString()).isEqualTo("{\"code\":\"ADVISOR_UNAVAILABLE\"}");
        assertThat(calls).hasValue(0);
    }
    @Test void unknownPathsAreNotExposedAndValidTokenPassesOnlyTheAdvicePath() throws Exception {
        var properties = new AdvisorProperties(); properties.setInternalToken("fixture");
        var filter = new InternalTokenFilter(properties);
        var request = new MockHttpServletRequest(); request.setServletPath("/actuator/env");
        var response = new MockHttpServletResponse(); var calls = new AtomicInteger();
        filter.doFilter(request, response, (a,b) -> calls.incrementAndGet());
        assertThat(response.getStatus()).isEqualTo(404); assertThat(calls).hasValue(0);
        request = new MockHttpServletRequest(); request.setServletPath("/internal/advise"); request.addHeader("Authorization", "Bearer fixture");
        response = new MockHttpServletResponse(); filter.doFilter(request, response, (a,b) -> calls.incrementAndGet());
        assertThat(calls).hasValue(1);
    }
}
