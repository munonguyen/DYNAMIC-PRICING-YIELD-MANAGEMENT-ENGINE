package com.yieldengine.security.oauth2;

import com.yieldengine.utils.CryptoHashUtils;
import org.springframework.security.oauth2.client.oidc.authentication.OidcIdTokenDecoderFactory;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserRequest;
import org.springframework.security.oauth2.client.oidc.userinfo.OidcUserService;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.core.OAuth2AuthenticationException;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.endpoint.OAuth2AccessTokenResponse;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Service;
import org.springframework.util.StringUtils;

/** Verifies Google's identity assertion before it can reach local account/session logic. */
@Service
public class GoogleOidcUserService extends OidcUserService {

    private final OidcIdTokenDecoderFactory decoderFactory;

    public GoogleOidcUserService(OidcIdTokenDecoderFactory decoderFactory) {
        this.decoderFactory = decoderFactory;
        // Google already includes the requested profile in its signed ID token.
        setRetrieveUserInfo(request -> false);
    }

    public OidcUser loadUser(
            ClientRegistration registration,
            OAuth2AccessTokenResponse tokens,
            String expectedNonce
    ) {
        Object rawToken = tokens.getAdditionalParameters().get("id_token");
        if (!(rawToken instanceof String idToken) || !StringUtils.hasText(idToken)) {
            throw invalidIdentity();
        }
        Jwt jwt = decoderFactory.createDecoder(registration).decode(idToken);
        OidcIdToken verifiedToken = new OidcIdToken(
                jwt.getTokenValue(), jwt.getIssuedAt(), jwt.getExpiresAt(), jwt.getClaims());
        OidcUser user = super.loadUser(new OidcUserRequest(
                registration, tokens.getAccessToken(), verifiedToken, tokens.getAdditionalParameters()));

        if (!CryptoHashUtils.constantTimeEquals(user.getNonce(), expectedNonce)
                || !Boolean.TRUE.equals(user.getEmailVerified())
                || !StringUtils.hasText(user.getEmail())
                || !user.getEmail().contains("@")) {
            throw invalidIdentity();
        }
        return user;
    }

    private static OAuth2AuthenticationException invalidIdentity() {
        return new OAuth2AuthenticationException(new OAuth2Error("invalid_id_token"));
    }
}
