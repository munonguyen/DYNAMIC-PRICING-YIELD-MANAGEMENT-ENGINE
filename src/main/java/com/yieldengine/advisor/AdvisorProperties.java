package com.yieldengine.advisor;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "arena.advisor")
public record AdvisorProperties(boolean enabled, String baseUrl, String internalToken, Integer timeoutSeconds) {
    public AdvisorProperties {
        baseUrl = baseUrl == null || baseUrl.isBlank() ? "http://127.0.0.1:8091" : baseUrl;
        internalToken = internalToken == null ? "" : internalToken;
        timeoutSeconds = timeoutSeconds == null ? 25 : Math.min(60, Math.max(1, timeoutSeconds));
        if (enabled && internalToken.length() < 32) {
            throw new IllegalArgumentException("arena.advisor.internal-token must have at least 32 characters when enabled");
        }
        var uri = java.net.URI.create(baseUrl);
        boolean loopback = "http".equals(uri.getScheme())
                && java.util.Set.of("127.0.0.1", "localhost", "[::1]").contains(uri.getHost());
        if (enabled && (!loopback && !"https".equals(uri.getScheme()) || uri.getHost() == null || uri.getUserInfo() != null)) {
            throw new IllegalArgumentException("Advisor URL must use loopback HTTP or HTTPS without userinfo");
        }
    }
    @Override public String toString() { return "AdvisorProperties[enabled=" + enabled + ", credentials=REDACTED]"; }
}
