package com.yieldengine.security.oauth2;

import com.yieldengine.config.GoogleOAuthProperties;
import com.yieldengine.record.auth.GoogleOAuthRecords.PendingOAuthState;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

import java.net.URI;
import java.util.List;
import java.util.Locale;

/** Owns the allowlisted callback and return destinations for each client platform. */
@Component
@RequiredArgsConstructor
public class GoogleOAuth2RedirectHandler {

    private final GoogleOAuthProperties properties;

    public String failure() {
        return buildReturnTarget("WEB", defaultWebOrigin(), null, true);
    }

    public String failure(PendingOAuthState state) {
        return buildReturnTarget(state.platform(), state.webOrigin(), null, true);
    }

    public String success(PendingOAuthState state, String ticket) {
        return buildReturnTarget(state.platform(), state.webOrigin(), ticket, false);
    }

    public String resolveRedirectUri(HttpServletRequest request) {
        String requestOrigin = extractRequestOrigin(request);
        List<String> allowed = properties.getAllowedRedirectUris();
        if (StringUtils.hasText(requestOrigin)) {
            String candidate = requestOrigin + "/api/v1/auth/google/callback";
            if (allowed.contains(candidate)) {
                return candidate;
            }
        }
        if (StringUtils.hasText(properties.getRedirectUri())) {
            return properties.getRedirectUri().trim();
        }
        return allowed.get(0);
    }

    public String resolveWebOrigin(HttpServletRequest request) {
        String origin = extractHeaderOrigin(request);
        if (StringUtils.hasText(origin) && properties.getWebAllowedOrigins().contains(origin)) {
            return origin;
        }
        return defaultWebOrigin();
    }

    private String defaultWebOrigin() {
        if (StringUtils.hasText(properties.getRedirectUri())) {
            String derived = originOfUrl(properties.getRedirectUri());
            if (StringUtils.hasText(derived) && properties.getWebAllowedOrigins().contains(derived)) {
                return derived;
            }
        }
        if (!properties.getWebAllowedOrigins().isEmpty()) {
            return stripTrailingSlash(properties.getWebAllowedOrigins().get(0));
        }
        return stripTrailingSlash(properties.getPublicBaseUrl());
    }

    private String buildReturnTarget(String platform, String webOrigin, String ticket, boolean error) {
        String param = error ? "googleError=1" : "googleTicket=" + ticket;
        if ("ANDROID".equals(platform)) {
            return stripTrailingSlash(properties.getPublicBaseUrl()) + "/auth/google/mobile.html#" + param;
        }
        if ("MOBILE".equals(platform) || "IOS".equals(platform)) {
            return "arenapulse://oauth/google?" + param;
        }
        return stripTrailingSlash(webOrigin) + "/login#" + param;
    }

    public static String normalizePlatform(String platform) {
        if (!StringUtils.hasText(platform)) {
            return "WEB";
        }
        return switch (platform.trim().toUpperCase(Locale.ROOT)) {
            case "ANDROID" -> "ANDROID";
            case "MOBILE", "IOS" -> "MOBILE";
            default -> "WEB";
        };
    }

    private static String extractRequestOrigin(HttpServletRequest request) {
        if (request == null) {
            return null;
        }
        String headerOrigin = extractHeaderOrigin(request);
        if (StringUtils.hasText(headerOrigin)) {
            return headerOrigin;
        }
        String forwardedHost = request.getHeader("X-Forwarded-Host");
        if (StringUtils.hasText(forwardedHost)) {
            String proto = request.getHeader("X-Forwarded-Proto");
            String scheme = StringUtils.hasText(proto) ? proto.split(",")[0].trim() : request.getScheme();
            return scheme + "://" + forwardedHost.split(",")[0].trim();
        }
        String host = request.getHeader("Host");
        if (StringUtils.hasText(host)) {
            return request.getScheme() + "://" + host.trim();
        }
        return null;
    }

    private static String extractHeaderOrigin(HttpServletRequest request) {
        if (request == null) {
            return null;
        }
        String origin = originOfUrl(request.getHeader("Origin"));
        if (StringUtils.hasText(origin)) {
            return origin;
        }
        return originOfUrl(request.getHeader("Referer"));
    }

    private static String originOfUrl(String raw) {
        if (!StringUtils.hasText(raw)) {
            return null;
        }
        try {
            URI uri = URI.create(raw.trim());
            if (!StringUtils.hasText(uri.getScheme()) || !StringUtils.hasText(uri.getHost())) {
                return null;
            }
            int port = uri.getPort();
            return port > 0 ? uri.getScheme() + "://" + uri.getHost() + ":" + port : uri.getScheme() + "://" + uri.getHost();
        } catch (IllegalArgumentException ex) {
            return null;
        }
    }

    private static String stripTrailingSlash(String url) {
        if (!StringUtils.hasText(url)) {
            return "";
        }
        String trimmed = url.trim();
        while (trimmed.endsWith("/")) {
            trimmed = trimmed.substring(0, trimmed.length() - 1);
        }
        return trimmed;
    }

}
