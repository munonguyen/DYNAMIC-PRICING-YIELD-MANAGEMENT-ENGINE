package com.yieldengine.service;

import com.yieldengine.config.GoogleOAuthProperties;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.UnauthorizedException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.auth.AuthResponse;
import com.yieldengine.record.auth.GoogleOAuthRecords.GoogleSignInExchangeRequest;
import com.yieldengine.record.auth.GoogleOAuthRecords.GoogleSignInStartRequest;
import com.yieldengine.record.auth.GoogleOAuthRecords.GoogleSignInStartResponse;
import com.yieldengine.record.auth.GoogleOAuthRecords.GoogleSignInStatusResponse;
import com.yieldengine.record.auth.GoogleOAuthRecords.PendingOAuthState;
import com.yieldengine.record.auth.GoogleOAuthRecords.VerifiedGoogleTicket;
import com.yieldengine.security.oauth2.GoogleOAuth2Client;
import com.yieldengine.security.oauth2.GoogleOAuth2RedirectHandler;
import com.yieldengine.security.oauth2.GoogleOAuth2StateStore;
import com.yieldengine.utils.CryptoHashUtils;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.oauth2.core.endpoint.PkceParameterNames;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

import java.time.Instant;
import java.util.Locale;

/** Coordinates the app's Google sign-in API; protocol details belong to OAuth components. */
@Slf4j
@Service
@RequiredArgsConstructor
public class GoogleOAuthService {

    private final GoogleOAuthProperties properties;
    private final AuthService authService;
    private final GoogleOAuth2Client googleClient;
    private final GoogleOAuth2StateStore stateStore;
    private final GoogleOAuth2RedirectHandler redirects;

    public GoogleSignInStatusResponse status() {
        return new GoogleSignInStatusResponse(isConfigured());
    }

    public boolean isConfigured() {
        return StringUtils.hasText(properties.getClientId())
                && StringUtils.hasText(properties.getClientSecret())
                && (!properties.getAllowedRedirectUris().isEmpty() || StringUtils.hasText(properties.getRedirectUri()));
    }

    public GoogleSignInStartResponse start(GoogleSignInStartRequest request, HttpServletRequest httpRequest) {
        requireConfigured();
        String state = CryptoHashUtils.generateSecureUrlToken(32);
        String nonce = CryptoHashUtils.generateSecureUrlToken(24);
        String proof = CryptoHashUtils.generateSecureUrlToken(32);
        String redirectUri = redirects.resolveRedirectUri(httpRequest);
        var authorization = googleClient.authorize(redirectUri, state, nonce);
        stateStore.saveState(state, new PendingOAuthState(
                nonce,
                authorization.getAttribute(PkceParameterNames.CODE_VERIFIER),
                CryptoHashUtils.sha256Hex(proof),
                GoogleOAuth2RedirectHandler.normalizePlatform(request == null ? null : request.platform()),
                redirects.resolveWebOrigin(httpRequest),
                redirectUri,
                Instant.now().plus(GoogleOAuth2StateStore.STATE_TTL)
        ));
        return new GoogleSignInStartResponse(authorization.getAuthorizationRequestUri(), proof);
    }

    public String handleCallback(String code, String state, String error) {
        if (!isConfigured() || !StringUtils.hasText(state)) {
            return redirects.failure();
        }
        PendingOAuthState pending = stateStore.consumeState(state.trim());
        if (pending == null || pending.expiresAt().isBefore(Instant.now())) {
            return redirects.failure();
        }
        if (StringUtils.hasText(error) || !StringUtils.hasText(code)) {
            return redirects.failure(pending);
        }
        try {
            var user = googleClient.authenticate(code.trim(), state.trim(), pending);
            String ticket = CryptoHashUtils.generateSecureUrlToken(32);
            stateStore.saveTicket(ticket, new VerifiedGoogleTicket(
                    user.getEmail().trim().toLowerCase(Locale.ROOT),
                    user.getGivenName(), user.getFamilyName(), user.getFullName(),
                    pending.proofHash(), Instant.now().plus(GoogleOAuth2StateStore.TICKET_TTL)
            ));
            return redirects.success(pending, ticket);
        } catch (RuntimeException ex) {
            // Provider errors may embed tokens/claims; log only the exception type.
            log.warn("Google OAuth callback failed ({})", ex.getClass().getSimpleName());
            return redirects.failure(pending);
        }
    }

    public AuthResponse exchange(GoogleSignInExchangeRequest request) {
        requireConfigured();
        VerifiedGoogleTicket ticket = stateStore.consumeTicket(request.ticket().trim());
        if (ticket == null || ticket.expiresAt().isBefore(Instant.now())
                || !CryptoHashUtils.constantTimeEquals(
                        CryptoHashUtils.sha256Hex(request.proof().trim()), ticket.proofHash())) {
            throw new UnauthorizedException("AUTH_GOOGLE_EXCHANGE_FAILED", Messages.get("auth.google_exchange_failed"));
        }
        return authService.loginOrRegisterWithGoogle(
                ticket.email(), ticket.givenName(), ticket.familyName(), ticket.fullName());
    }

    private void requireConfigured() {
        if (!isConfigured()) {
            throw new BusinessConflictException("AUTH_GOOGLE_DISABLED", Messages.get("auth.google_disabled"));
        }
    }
}
