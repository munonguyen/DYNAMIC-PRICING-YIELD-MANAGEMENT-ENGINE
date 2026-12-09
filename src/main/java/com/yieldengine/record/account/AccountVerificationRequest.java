package com.yieldengine.record.account;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;

/**
 * Request to issue an OTP verification challenge for EMAIL or PHONE.
 */
public record AccountVerificationRequest(
        @NotBlank(message = "{validation.account.verification_channel_required}")
        @Pattern(regexp = "EMAIL|PHONE", message = "{validation.account.verification_channel_invalid}")
        String channel,
        String targetValue,
        @Pattern(regexp = "sms|zalo") String deliveryChannel
) {
    public AccountVerificationRequest(String channel,String targetValue) { this(channel,targetValue,null); }
}

