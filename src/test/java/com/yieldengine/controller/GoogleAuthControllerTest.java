package com.yieldengine.controller;

import com.yieldengine.controller.auth.GoogleAuthController;
import com.yieldengine.exception.GlobalExceptionHandler;
import com.yieldengine.record.auth.AuthResponse;
import com.yieldengine.record.auth.GoogleOAuthRecords.*;
import com.yieldengine.record.auth.RoleAssignmentDto;
import com.yieldengine.service.GoogleOAuthService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class GoogleAuthControllerTest {

        private GoogleOAuthService googleOAuthService;
        private MockMvc mockMvc;

        @BeforeEach
        void setUp() {
                googleOAuthService = mock(GoogleOAuthService.class);
                mockMvc = MockMvcBuilders
                                .standaloneSetup(new GoogleAuthController(googleOAuthService))
                                .setControllerAdvice(new GlobalExceptionHandler())
                                .build();
        }

        @Test
        void exposesStatusStartCallbackAndExchangeEndpoints() throws Exception {
                when(googleOAuthService.status()).thenReturn(new GoogleSignInStatusResponse(true));
                mockMvc.perform(get("/api/v1/auth/google/status"))
                                .andExpect(status().isOk())
                                .andExpect(jsonPath("$.enabled").value(true));

                when(googleOAuthService.start(any(), any()))
                                .thenReturn(new GoogleSignInStartResponse(
                                                "https://accounts.google.com/o/oauth2/v2/auth?state=abc", "proof-123"));
                mockMvc.perform(post("/api/v1/auth/google/start")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"platform\":\"WEB\",\"link\":false}"))
                                .andExpect(status().isOk())
                                .andExpect(jsonPath("$.authorizationUrl")
                                                .value("https://accounts.google.com/o/oauth2/v2/auth?state=abc"))
                                .andExpect(jsonPath("$.proof").value("proof-123"));

                when(googleOAuthService.handleCallback(eq("code-1"), eq("state-1"), eq(null)))
                                .thenReturn("http://localhost:5174/login#googleTicket=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
                mockMvc.perform(get("/api/v1/auth/google/callback").param("code", "code-1").param("state", "state-1"))
                                .andExpect(status().isFound())
                                .andExpect(header().string("Location",
                                                "http://localhost:5174/login#googleTicket=AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA"));

                UUID uid = UUID.randomUUID();
                when(googleOAuthService.exchange(any())).thenReturn(new AuthResponse(
                                "tok-1", Instant.parse("2026-12-02T12:00:00Z"), uid, "player1", "p@gmail.com",
                                "Player One",
                                List.of(new RoleAssignmentDto("USER", "PLATFORM", null))));
                mockMvc.perform(post("/api/v1/auth/google/exchange")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"ticket\":\"t1\",\"proof\":\"p1\"}"))
                                .andExpect(status().isOk())
                                .andExpect(jsonPath("$.accessToken").value("tok-1"))
                                .andExpect(jsonPath("$.email").value("p@gmail.com"));

                mockMvc.perform(post("/api/v1/auth/google/exchange")
                                .contentType(MediaType.APPLICATION_JSON)
                                .content("{\"ticket\":\"\",\"proof\":\"\"}"))
                                .andExpect(status().isBadRequest());
        }
}
