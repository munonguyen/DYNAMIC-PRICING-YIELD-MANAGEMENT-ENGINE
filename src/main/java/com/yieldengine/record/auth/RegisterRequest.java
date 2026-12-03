package com.yieldengine.record.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record RegisterRequest(
        @NotBlank @Size(min = 3, max = 50) String username,
        @NotBlank @Email String email,
        @NotBlank @Size(min = 8, max = 100) String password,
        @NotBlank @Size(max = 80) String firstName,
        @NotBlank @Size(max = 80) String lastName,
        String phone,
        @Size(max = 2048) String turnstileToken,
        UUID turnstileChallengeId,
        @Size(max = 128) String turnstileProof
) implements TurnstileCredentials {
    public RegisterRequest(String username, String email, String password,
                           String firstName, String lastName, String phone) {
        this(username, email, password, firstName, lastName, phone, null, null, null);
    }

    @Override public String toString() { return "RegisterRequest[credentials=REDACTED]"; }
}
