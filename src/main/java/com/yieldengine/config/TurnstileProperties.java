package com.yieldengine.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.net.URI;
import java.time.Duration;
import java.util.Arrays;
import java.util.Locale;
import java.util.Set;
import java.util.stream.Collectors;

/** Secrets are server-only and deliberately excluded from toString(). */
@Component
public final class TurnstileProperties {
    private final boolean enabled;
    private final boolean registrationEnabled;
    private final String siteKey;
    private final String secretKey;
    private final Set<String> hostnames;
    private final URI publicBaseUrl;
    private final Duration timeout;
    private final boolean redisStore;

    @Autowired
    public TurnstileProperties(
            @Value("${TURNSTILE_ENABLED:false}") boolean enabled,
            @Value("${TURNSTILE_SITE_KEY:}") String siteKey,
            @Value("${TURNSTILE_SECRET_KEY:}") String secretKey,
            @Value("${TURNSTILE_ALLOWED_HOSTNAMES:arenapulse.online,www.arenapulse.online}") String hostnames,
            @Value("${TURNSTILE_PUBLIC_BASE_URL:https://arenapulse.online}") String publicBaseUrl,
            @Value("${TURNSTILE_TIMEOUT_MS:5000}") int timeoutMs,
            @Value("${TURNSTILE_STATE_STORE:redis}") String stateStore,
            @Value("${TURNSTILE_REGISTRATION_ENABLED:false}") boolean registrationEnabled) {
        this.enabled = enabled;
        this.registrationEnabled = registrationEnabled;
        this.siteKey = siteKey == null ? "" : siteKey.trim();
        this.secretKey = secretKey == null ? "" : secretKey.trim();
        this.hostnames = Arrays.stream((hostnames == null ? "" : hostnames).split(","))
                .map(String::trim).map(s -> s.toLowerCase(Locale.ROOT)).filter(s -> !s.isEmpty())
                .collect(Collectors.toUnmodifiableSet());
        this.publicBaseUrl = URI.create(publicBaseUrl);
        this.timeout = Duration.ofMillis(Math.max(500, Math.min(timeoutMs, 10000)));
        if (!Set.of("redis", "memory").contains(stateStore)) {
            throw new IllegalArgumentException("TURNSTILE_STATE_STORE must be redis or memory");
        }
        this.redisStore = "redis".equals(stateStore);
        if (enabled || registrationEnabled) {
            if (this.siteKey.isBlank() || this.secretKey.isBlank() || this.hostnames.isEmpty()) {
                throw new IllegalArgumentException("Enabled Turnstile requires server keys and exact frontend hostnames");
            }
            if (isDummyKey(this.siteKey) || isDummyKey(this.secretKey)) {
                throw new IllegalArgumentException("Cloudflare dummy/test keys cannot enable login protection");
            }
            if (!"https".equals(this.publicBaseUrl.getScheme()) || this.publicBaseUrl.getUserInfo() != null
                    || this.publicBaseUrl.getPort() != -1 || this.publicBaseUrl.getHost() == null
                    || !this.hostnames.contains(this.publicBaseUrl.getHost().toLowerCase(Locale.ROOT))) {
                throw new IllegalArgumentException("Turnstile public URL must use HTTPS on an approved hostname");
            }
            if (this.hostnames.stream().anyMatch(h -> !h.matches("[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?")
                    || !h.contains(".") || h.endsWith(".localhost") || h.endsWith(".local") || h.matches("[0-9.]+") || h.contains(".."))) {
                throw new IllegalArgumentException("Turnstile hostnames must be exact public frontend hostnames");
            }
        }
    }

    public TurnstileProperties(boolean enabled, String siteKey, String secretKey, String hostnames,
                               String publicBaseUrl, int timeoutMs, String stateStore) {
        this(enabled, siteKey, secretKey, hostnames, publicBaseUrl, timeoutMs, stateStore, false);
    }

    public boolean isRegistrationEnabled() { return registrationEnabled; }

    private static boolean isDummyKey(String key) { return key.matches("(?i)^[123]x0{8,}.*"); }
    public boolean isEnabled() { return enabled; }
    public String getSiteKey() { return siteKey; }
    public String getSecretKey() { return secretKey; }
    public Set<String> getHostnames() { return hostnames; }
    public URI getPublicBaseUrl() { return publicBaseUrl; }
    public Duration getTimeout() { return timeout; }
    public boolean isRedisStore() { return redisStore; }
    @Override public String toString() { return "TurnstileProperties[enabled=" + enabled + ", keys=REDACTED]"; }
}
