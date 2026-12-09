package com.yieldengine.health;

import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.SessionStorePort;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.availability.AvailabilityChangeEvent;
import org.springframework.boot.availability.LivenessState;
import org.springframework.boot.availability.ReadinessState;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.test.web.servlet.MockMvc;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.hamcrest.Matchers.anyOf;
import static org.hamcrest.Matchers.is;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class HealthProbesIntegrationTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ApplicationEventPublisher events;

    @MockBean
    SessionStorePort sessionStore;

    @AfterEach
    void restoreAvailability() {
        AvailabilityChangeEvent.publish(events, this, LivenessState.CORRECT);
        AvailabilityChangeEvent.publish(events, this, ReadinessState.ACCEPTING_TRAFFIC);
    }

    @Test
    void livenessReturnsMinimal200Up() throws Exception {
        mvc.perform(get("/actuator/health/liveness")
                        .header("X-Forwarded-For", "203.0.113.10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.components").doesNotExist());
    }

    @Test
    void readinessReturnsMinimal200UpEvenWhenSoftDependenciesUnavailable() throws Exception {
        mvc.perform(get("/actuator/health/readiness")
                        .header("X-Forwarded-For", "203.0.113.10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"))
                .andExpect(jsonPath("$.components").doesNotExist());
    }

    @Test
    void overallHealthNeverReturns503ForUnconfiguredSoftDependencies() throws Exception {
        mvc.perform(get("/actuator/health"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", anyOf(is("UP"), is("DEGRADED"))))
                .andExpect(jsonPath("$.components").doesNotExist());
    }

    @Test
    void readinessReturns503WhenRefusingTrafficWhileLivenessStays200() throws Exception {
        AvailabilityChangeEvent.publish(events, this, ReadinessState.REFUSING_TRAFFIC);

        mvc.perform(get("/actuator/health/readiness"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value("OUT_OF_SERVICE"));

        mvc.perform(get("/actuator/health/liveness"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("UP"));
    }

    @Test
    void livenessReturns503WhenJvmStateIsBroken() throws Exception {
        AvailabilityChangeEvent.publish(events, this, LivenessState.BROKEN);

        mvc.perform(get("/actuator/health/liveness"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.status").value("DOWN"));
    }

    @Test
    void dependenciesEndpointIsRestrictedToLoopbackOrAdmin() throws Exception {
        // 1. Anonymous external caller must be rejected with 403
        mvc.perform(get("/actuator/health/dependencies")
                        .header("X-Forwarded-For", "203.0.113.10"))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.error").value("FORBIDDEN"));

        // 2. Direct loopback operator gets full component details (HTTP 200 even if soft deps degraded)
        mvc.perform(get("/actuator/health/dependencies")
                        .with(req -> {
                            req.setRemoteAddr("127.0.0.1");
                            return req;
                        }))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status", anyOf(is("UP"), is("DEGRADED"))))
                .andExpect(jsonPath("$.components.db.status").value("UP"))
                .andExpect(jsonPath("$.components.diskSpace.status").value("UP"))
                .andExpect(jsonPath("$.components.mailSoft.status").value("DEGRADED"))
                .andExpect(jsonPath("$.components.redisSoft.status", anyOf(is("UP"), is("DEGRADED"))))
                .andExpect(jsonPath("$.components.socketGateway.status", anyOf(is("UP"), is("DEGRADED"))));

        // 3. Authenticated platform ADMIN can access from external IP
        Instant now = Instant.now();
        SessionPrincipal admin = new SessionPrincipal(
                UUID.randomUUID(),
                "admin_obs",
                List.of(new RoleGrant("ADMIN", "PLATFORM", null)),
                now,
                now.plusSeconds(3600)
        );
        when(sessionStore.findSession("admin-test-token")).thenReturn(Optional.of(admin));

        mvc.perform(get("/actuator/health/dependencies")
                        .header("X-Forwarded-For", "203.0.113.10")
                        .header("Authorization", "Bearer admin-test-token"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.components.db.status").value("UP"));
    }
}
