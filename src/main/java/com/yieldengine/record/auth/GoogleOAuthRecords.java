package com.yieldengine.record.auth;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;

public final class GoogleOAuthRecords {

    private GoogleOAuthRecords() {
    }

    public record GoogleSignInStatusResponse(boolean enabled) {
    }

    public record GoogleSignInStartRequest(
            @Size(max = 20) String platform,
            Boolean link
    ) {
    }

    public record GoogleSignInStartResponse(
            String authorizationUrl,
            String proof
    ) {
    }

    public record GoogleSignInExchangeRequest(
            @NotBlank @Size(max = 128) String ticket,
            @NotBlank @Size(max = 128) String proof
    ) {
    }

    public record PendingOAuthState(
            String nonce,
            String codeVerifier,
            String proofHash,
            String platform,
            String webOrigin,
            String redirectUri,
            Instant expiresAt
    ) {
    }

    public record VerifiedGoogleTicket(
            String email,
            String givenName,
            String familyName,
            String fullName,
            String proofHash,
            Instant expiresAt
    ) {
    }
}
