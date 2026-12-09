package com.yieldengine.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.context.annotation.PropertySource;

/** Server-only credentials. Never serialize this object or expose provider bodies to clients. */
@Component
@PropertySource(value="file:.env.eotp.local",ignoreResourceNotFound=true)
public class EotpProperties {
    private final String provider;
    private final boolean enabled;
    private final String key;
    private final String secret;
    private final String callbackSecret;
    private final String callbackUrl;

    public EotpProperties(@Value("${SMS_PROVIDER:${account.verification.sms.provider:EOTP}}") String provider,
            @Value("${EOTP_ENABLED:false}") boolean enabled,
            @Value("${EASYOTP_API_KEY:}") String key,
            @Value("${EASYOTP_API_SECRET:}") String secret,
            @Value("${EOTP_CALLBACK_SECRET:}") String callbackSecret,
            @Value("${EOTP_CALLBACK_URL:}") String callbackUrl) {
        this.provider = provider; this.enabled = enabled;
        this.key = key == null ? "" : key.strip(); this.secret = secret == null ? "" : secret.strip();
        this.callbackSecret = callbackSecret == null ? "" : callbackSecret.strip();
        this.callbackUrl = callbackUrl == null ? "" : callbackUrl.strip();
        if (!this.callbackUrl.isEmpty() && !this.callbackUrl.matches("https://[a-zA-Z0-9.-]+(?::443)?/[^\\s?#]*"))
            throw new IllegalArgumentException("Invalid eOTP callback URL configuration");
    }
    // A dedicated explicit activation overrides historical legacy SMS_PROVIDER settings in .env.
    public boolean selected() { return enabled || "EOTP".equalsIgnoreCase(provider); }
    public boolean available() { return selected() && enabled && key.matches("eo_live_[A-Za-z0-9]{16}") && secret.matches("eo_sec_[A-Za-z0-9]{32}"); }
    public String key() { return key; }
    public String secret() { return secret; }
    public String callbackSecret() { return callbackSecret; }
    public String callbackUrl() { return callbackUrl; }
    public String keyFingerprint() {
        try { return java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256")
                .digest(key.getBytes(java.nio.charset.StandardCharsets.UTF_8))); }
        catch(java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
    public boolean isTestPhone(String phone) { return "+84901888484".equals(phone); }
    @Override public String toString() { return "EotpProperties[credentials=REDACTED]"; }
}
