package com.yieldengine.service;

import com.yieldengine.exception.AppException;
import com.yieldengine.exception.UnauthorizedException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.MappedJwtClaimSetConverter;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.stereotype.Component;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestTemplate;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

@Component
public class GoogleOidcClient {
    private static final String CALLBACK = "/api/v1/auth/google/callback";
    private static final Set<String> ISSUERS = Set.of("https://accounts.google.com", "accounts.google.com");

    private final String clientId;
    private final String clientSecret;
    private final URI origin;
    private final RestClient http;
    private final NimbusJwtDecoder decoder;

    public GoogleOidcClient(@Value("${google-login.client-id}") String clientId,
                            @Value("${google-login.client-secret}") String clientSecret,
                            @Value("${google-login.public-origin}") URI origin) {
        this.clientId = clientId;
        this.clientSecret = clientSecret;
        this.origin = origin;
        if (enabled()) {
            String host = origin.getHost();
            boolean local = "localhost".equals(host) || "127.0.0.1".equals(host);
            if (host == null || origin.getUserInfo() != null || origin.getQuery() != null || origin.getFragment() != null
                    || !Set.of("", "/").contains(origin.getPath())
                    || (!"https".equals(origin.getScheme()) && !(local && "http".equals(origin.getScheme())))) {
                throw new IllegalArgumentException("Google OAuth requires a public origin using HTTPS.");
            }
        }
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(4)).build());
        factory.setReadTimeout(Duration.ofSeconds(8));
        http = RestClient.builder().requestFactory(factory).build();
        decoder = NimbusJwtDecoder.withJwkSetUri("https://www.googleapis.com/oauth2/v3/certs")
                .restOperations(new RestTemplate(factory)).build();
        decoder.setClaimSetConverter(MappedJwtClaimSetConverter.withDefaults(Map.of("iss", Object::toString)));
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(
                JwtValidators.createDefault(), this::validateClaims));
    }

    public boolean enabled() {
        return !clientId.isBlank() && !clientSecret.isBlank();
    }

    public URI callbackPage() {
        return origin.resolve("/login");
    }

    public String authorizationUrl(String state, String nonce, String challenge) {
        return UriComponentsBuilder.fromUriString("https://accounts.google.com/o/oauth2/v2/auth")
                .queryParam("client_id", clientId).queryParam("redirect_uri", origin.resolve(CALLBACK))
                .queryParam("response_type", "code").queryParam("scope", "openid email profile")
                .queryParam("state", state).queryParam("nonce", nonce).queryParam("code_challenge", challenge)
                .queryParam("code_challenge_method", "S256").queryParam("prompt", "select_account")
                .build().encode().toUriString();
    }

    public Identity authenticate(String code, String verifier, String nonce) {
        var form = new LinkedMultiValueMap<String, String>();
        form.set("client_id", clientId);
        form.set("client_secret", clientSecret);
        form.set("grant_type", "authorization_code");
        form.set("redirect_uri", origin.resolve(CALLBACK).toString());
        form.set("code", code);
        form.set("code_verifier", verifier);

        try {
            var response = http.post().uri("https://oauth2.googleapis.com/token")
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED).body(form).retrieve().body(TokenResponse.class);
            if (response == null || response.id_token() == null || response.id_token().isBlank()) throw invalid();
            Jwt jwt = decoder.decode(response.id_token());
            String email = jwt.getClaimAsString("email");
            if (!nonce.equals(jwt.getClaimAsString("nonce")) || !Boolean.TRUE.equals(jwt.getClaimAsBoolean("email_verified"))
                    || email == null || email.length() > 254 || jwt.getSubject() == null
                    || jwt.getSubject().isBlank() || jwt.getSubject().length() > 255) throw invalid();
            email = email.toLowerCase(Locale.ROOT);
            int at = email.lastIndexOf('@');
            if (at <= 0 || at == email.length() - 1) throw invalid();
            String domain = email.substring(at + 1);
            if (!"gmail.com".equals(domain) && !domain.equalsIgnoreCase(jwt.getClaimAsString("hd"))) {
                throw new AppException("GOOGLE_EMAIL_UNSUPPORTED",
                        "Dùng tài khoản Gmail hoặc Google Workspace để đăng nhập.", HttpStatus.UNAUTHORIZED);
            }
            return new Identity(jwt.getSubject(), email, name(jwt, "given_name", "Khách"),
                    name(jwt, "family_name", "ArenaPulse"));
        } catch (JwtException | RestClientException e) {
            throw invalid();
        }
    }

    private OAuth2TokenValidatorResult validateClaims(Jwt jwt) {
        var audiences = jwt.getAudience();
        String presenter = jwt.getClaimAsString("azp");
        if (ISSUERS.contains(String.valueOf(jwt.getClaims().get("iss")))
                && jwt.getExpiresAt() != null && audiences != null && audiences.contains(clientId)
                && (presenter == null ? audiences.size() == 1 : clientId.equals(presenter))) {
            return OAuth2TokenValidatorResult.success();
        }
        return OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token"));
    }

    private static String name(Jwt jwt, String claim, String fallback) {
        String value = jwt.getClaimAsString(claim);
        if (value == null || value.isBlank()) return fallback;
        value = value.strip();
        return value.substring(0, value.offsetByCodePoints(0, Math.min(value.codePointCount(0, value.length()), 80)));
    }

    private static UnauthorizedException invalid() {
        return new UnauthorizedException("GOOGLE_LOGIN_INVALID", "Google chưa xác nhận đăng nhập. Vui lòng thử lại.");
    }

    private record TokenResponse(String id_token) {}
    public record Identity(String subject, String email, String firstName, String lastName) {}
}
