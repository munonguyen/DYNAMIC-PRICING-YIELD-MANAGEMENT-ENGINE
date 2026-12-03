package com.yieldengine.record.auth;

import java.util.UUID;

/** Deliberately identical for existing and unknown email addresses. */
public record PasswordResetChallengeResponse(UUID challengeId, int expiresInSeconds) {
}
