package com.yieldengine.record.auth;

import java.util.UUID;

/** Shared transport contract; verification policy is selected only by the server. */
public interface TurnstileCredentials {
    String username();
    String password();
    String turnstileToken();
    UUID turnstileChallengeId();
    String turnstileProof();
}
