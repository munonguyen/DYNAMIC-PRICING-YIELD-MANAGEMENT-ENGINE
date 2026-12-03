package com.yieldengine.security.oauth2;

import com.yieldengine.config.GoogleOAuthProperties;
import com.yieldengine.record.auth.GoogleOAuthRecords.PendingOAuthState;
import lombok.RequiredArgsConstructor;
import org.springframework.security.oauth2.client.endpoint.OAuth2AccessTokenResponseClient;
import org.springframework.security.oauth2.client.endpoint.OAuth2AuthorizationCodeGrantRequest;
import org.springframework.security.oauth2.client.registration.ClientRegistration;
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestCustomizers;
import org.springframework.security.oauth2.core.AuthorizationGrantType;
import org.springframework.security.oauth2.core.ClientAuthenticationMethod;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationExchange;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationRequest;
import org.springframework.security.oauth2.core.endpoint.OAuth2AuthorizationResponse;
import org.springframework.security.oauth2.core.endpoint.PkceParameterNames;
import org.springframework.security.oauth2.core.oidc.user.OidcUser;
import org.springframework.stereotype.Component;

import java.util.Set;

/** Delegates authorization, PKCE, code exchange and OIDC identity loading to Spring Security. */
@Component
@RequiredArgsConstructor
public class GoogleOAuth2Client {

    private final GoogleOAuthProperties properties;
    private final OAuth2AccessTokenResponseClient<OAuth2AuthorizationCodeGrantRequest> tokenResponseClient;
    private final GoogleOidcUserService oidcUserService;

    public OAuth2AuthorizationRequest authorize(String redirectUri, String state, String nonce) {
        OAuth2AuthorizationRequest.Builder builder = authorizationRequest(redirectUri, state)
                .additionalParameters(parameters -> {
                    parameters.put("nonce", nonce);
                    parameters.put("prompt", "select_account");
                });
        OAuth2AuthorizationRequestCustomizers.withPkce().accept(builder);
        return builder.build();
    }

    public OidcUser authenticate(String code, String state, PendingOAuthState pending) {
        ClientRegistration registration = registration(pending.redirectUri());
        OAuth2AuthorizationRequest request = authorizationRequest(pending.redirectUri(), state)
                .attributes(attributes -> attributes.put(PkceParameterNames.CODE_VERIFIER, pending.codeVerifier()))
                .build();
        OAuth2AuthorizationResponse response = OAuth2AuthorizationResponse.success(code)
                .redirectUri(pending.redirectUri()).state(state).build();
        var grant = new OAuth2AuthorizationCodeGrantRequest(
                registration, new OAuth2AuthorizationExchange(request, response));
        var tokens = tokenResponseClient.getTokenResponse(grant);
        return oidcUserService.loadUser(registration, tokens, pending.nonce());
    }

    private OAuth2AuthorizationRequest.Builder authorizationRequest(String redirectUri, String state) {
        return OAuth2AuthorizationRequest.authorizationCode()
                .authorizationUri(properties.getAuthUri())
                .clientId(properties.getClientId().trim())
                .redirectUri(redirectUri)
                .scopes(Set.of("openid", "email", "profile"))
                .state(state);
    }

    private ClientRegistration registration(String redirectUri) {
        return ClientRegistration.withRegistrationId("google")
                .clientId(properties.getClientId().trim())
                .clientSecret(properties.getClientSecret().trim())
                .clientAuthenticationMethod(ClientAuthenticationMethod.CLIENT_SECRET_POST)
                .authorizationGrantType(AuthorizationGrantType.AUTHORIZATION_CODE)
                .redirectUri(redirectUri)
                .scope("openid", "email", "profile")
                .authorizationUri(properties.getAuthUri())
                .tokenUri(properties.getTokenUri())
                .jwkSetUri(properties.getJwksUri())
                .issuerUri("https://accounts.google.com")
                .userNameAttributeName("sub")
                .clientName("Google")
                .build();
    }
}
