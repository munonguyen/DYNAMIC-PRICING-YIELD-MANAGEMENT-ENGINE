package com.yieldengine.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Brevo transactional SMS credentials and approved sender configuration. */
@ConfigurationProperties(prefix = "account.verification.sms.brevo")
public record BrevoSmsProperties(String apiKey, String sender, boolean unicodeEnabled) {
    public BrevoSmsProperties {
        apiKey = apiKey == null ? "" : apiKey.strip();
        sender = sender == null ? "" : sender.strip();
    }

    public boolean isConfigured() {
        return !apiKey.isBlank() && !apiKey.contains("<") && !apiKey.contains(">")
                && !apiKey.contains("\r") && !apiKey.contains("\n")
                && sender.matches("[A-Za-z0-9]{1,11}");
    }
}
