package com.yieldengine.record.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public final class TurnstileRecords {
    private TurnstileRecords() {}
    public record Config(boolean enabled, String siteKey, String action, boolean registrationEnabled) {
        public Config(boolean enabled, String siteKey, String action) { this(enabled, siteKey, action, false); }
    }
    public record NativeStart(@NotBlank @Size(max = 120) String username, String action) {
        public NativeStart(String username) { this(username, "login"); }
    }
    public record NativeStarted(UUID challengeId, String proof, String challengeUrl, int expiresInSeconds) {
        @Override public String toString() { return "NativeStarted[proof=REDACTED]"; }
    }
    public record NativeComplete(@NotNull UUID challengeId, @NotBlank @Size(max = 2048) String challengeTicket, @NotBlank @Size(max = 2048) String turnstileToken) {
        @Override public String toString() { return "NativeComplete[token=REDACTED]"; }
    }
    public record NativeStatusRequest(@NotNull UUID challengeId, @NotBlank @Size(max = 128) String proof) {
        @Override public String toString() { return "NativeStatusRequest[proof=REDACTED]"; }
    }
    public record NativeStatus(boolean verified, int expiresInSeconds) {}
}
