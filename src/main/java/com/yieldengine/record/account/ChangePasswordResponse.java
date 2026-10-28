package com.yieldengine.record.account;

import java.time.Instant;
import java.util.UUID;

/**
 * Result of password change, optionally containing a refreshed session token when other sessions were revoked.
 */
public record ChangePasswordResponse(
        boolean changed,
        String accessToken,
        Instant expiresAt,
        String message
) {
}

