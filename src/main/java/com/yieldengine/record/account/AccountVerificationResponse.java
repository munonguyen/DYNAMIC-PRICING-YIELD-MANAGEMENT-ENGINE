package com.yieldengine.record.account;

import java.util.UUID;

/**
 * Issued OTP challenge metadata; sandboxHintOtp is populated only in sandbox-hint dev mode when external delivery is absent.
 */
public record AccountVerificationResponse(
        UUID challengeId,
        String channel,
        String maskedTarget,
        int expiresInSeconds,
        boolean deliveredViaExternalChannel,
        String deliveryMessage,
        String sandboxHintOtp
) {
}

