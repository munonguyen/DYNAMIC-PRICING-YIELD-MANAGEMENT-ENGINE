package com.yieldengine.record.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;
public record LoginRequest(
        @NotBlank String username,
        @NotBlank String password,
        @Size(max = 2048) String turnstileToken,
        UUID turnstileChallengeId,
        @Size(max = 128) String turnstileProof
) implements TurnstileCredentials {
    public LoginRequest(String username, String password) { this(username, password, null, null, null); }
    public LoginRequest(String username, String password, String token) { this(username, password, token, null, null); }
    @Override public String toString() { return "LoginRequest[credentials=REDACTED]"; }
}
