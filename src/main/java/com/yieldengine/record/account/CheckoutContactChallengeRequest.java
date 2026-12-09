package com.yieldengine.record.account;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record CheckoutContactChallengeRequest(
        @NotBlank @Pattern(regexp = "EMAIL|PHONE") String channel,
        @NotBlank @Size(max = 160) String targetValue,
        @Pattern(regexp = "[A-Z]{2}") String phoneCountry,
        @Pattern(regexp = "sms|zalo") String deliveryChannel) {
    public CheckoutContactChallengeRequest(String channel,String targetValue,String phoneCountry) {
        this(channel,targetValue,phoneCountry,null);
    }
}
