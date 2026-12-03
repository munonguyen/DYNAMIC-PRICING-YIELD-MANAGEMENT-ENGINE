package com.yieldengine.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;

/** Collection credentials only. Never include this bean in logs or API responses. */
@Getter
@Setter
@Component
@ConfigurationProperties(prefix = "payos")
public class PayOsProperties {
    private boolean enabled;
    private String clientId = "";
    private String apiKey = "";
    private String checksumKey = "";
    private String returnUrl = "https://arenapulse.online/checkout";
    private String cancelUrl = "https://arenapulse.online/checkout";

    public boolean isConfigured() {
        return enabled && present(clientId) && present(apiKey) && present(checksumKey) && checksumKey.length() >= 32
                && validReturnUrl(returnUrl) && validReturnUrl(cancelUrl);
    }

    public String channelFingerprint() {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(clientId.getBytes(StandardCharsets.UTF_8)));
        } catch (java.security.NoSuchAlgorithmException error) {
            throw new IllegalStateException("SHA-256 unavailable");
        }
    }

    private static boolean present(String value) {
        return value != null && !value.isBlank() && !value.contains("<") && !value.contains(">")
                && !value.contains("\r") && !value.contains("\n");
    }

    private static boolean validReturnUrl(String value) {
        try {
            URI uri = URI.create(value);
            return uri.getHost() != null && uri.getUserInfo() == null && uri.getFragment() == null
                    && ("https".equals(uri.getScheme()) || ("http".equals(uri.getScheme())
                    && java.util.Set.of("localhost", "127.0.0.1", "[::1]").contains(uri.getHost())));
        } catch (RuntimeException error) {
            return false;
        }
    }
}
