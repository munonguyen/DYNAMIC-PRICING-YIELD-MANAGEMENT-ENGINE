package com.yieldengine.record.account;

import java.util.UUID;

/**
 * Issued challenge metadata. External acceptance does not prove delivery or phone possession.
 */
public record AccountVerificationResponse(
        UUID challengeId,
        String channel,
        String maskedTarget,
        int expiresInSeconds,
        boolean deliveredViaExternalChannel,
        String deliveryMessage,
        String sandboxHintOtp,
        String deliveryStatus
) {
    public AccountVerificationResponse(UUID challengeId,String channel,String maskedTarget,int expiresInSeconds,
            boolean deliveredViaExternalChannel,String deliveryMessage,String sandboxHintOtp) {
        this(challengeId,channel,maskedTarget,expiresInSeconds,deliveredViaExternalChannel,deliveryMessage,
                sandboxHintOtp,deliveredViaExternalChannel?"sent":"failed");
    }
}

