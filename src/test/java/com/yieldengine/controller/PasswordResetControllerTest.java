package com.yieldengine.controller;

import com.yieldengine.controller.auth.AuthSessionController;
import com.yieldengine.exception.GlobalExceptionHandler;
import com.yieldengine.record.auth.PasswordResetChallengeResponse;
import com.yieldengine.service.AuthService;
import com.yieldengine.service.PasswordResetService;
import com.yieldengine.service.RegistrationVerificationService;
import com.yieldengine.security.RbacGuard;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class PasswordResetControllerTest {
    private PasswordResetService passwordReset;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        passwordReset = mock(PasswordResetService.class);
        mockMvc = MockMvcBuilders.standaloneSetup(new AuthSessionController(
                        mock(AuthService.class), passwordReset,
                        mock(RbacGuard.class), mock(com.yieldengine.security.turnstile.TurnstileLoginProtection.class)))
                .setControllerAdvice(new GlobalExceptionHandler())
                .build();
    }

    @Test
    void requestReturnsAnEnumerationSafeChallengeEnvelope() throws Exception {
        UUID challengeId = UUID.randomUUID();
        when(passwordReset.request(any())).thenReturn(new PasswordResetChallengeResponse(challengeId, 300));

        mockMvc.perform(post("/api/v1/auth/password-reset/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"owner@example.test\"}"))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.challengeId").value(challengeId.toString()))
                .andExpect(jsonPath("$.expiresInSeconds").value(300));

        verify(passwordReset).request(any());
    }

    @Test
    void requestRejectsMalformedEmailAndCompleteReturnsNoContent() throws Exception {
        mockMvc.perform(post("/api/v1/auth/password-reset/request")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"email\":\"not-an-email\"}"))
                .andExpect(status().isBadRequest());
        verify(passwordReset, never()).request(any());

        mockMvc.perform(post("/api/v1/auth/password-reset/complete")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"challengeId\":\"" + UUID.randomUUID()
                                + "\",\"otpCode\":\"123456\",\"newPassword\":\"new-password-123\"}"))
                .andExpect(status().isNoContent());
        verify(passwordReset).complete(any());
    }
}
