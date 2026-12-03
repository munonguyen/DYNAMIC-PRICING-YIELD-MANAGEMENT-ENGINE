package com.yieldengine.config;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.http.converter.FormHttpMessageConverter;
import org.springframework.security.oauth2.client.endpoint.DefaultAuthorizationCodeTokenResponseClient;
import org.springframework.security.oauth2.client.endpoint.OAuth2AccessTokenResponseClient;
import org.springframework.security.oauth2.client.endpoint.OAuth2AuthorizationCodeGrantRequest;
import org.springframework.security.oauth2.client.http.OAuth2ErrorResponseErrorHandler;
import org.springframework.security.oauth2.client.oidc.authentication.OidcIdTokenDecoderFactory;
import org.springframework.security.oauth2.client.oidc.authentication.OidcIdTokenValidator;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.http.converter.OAuth2AccessTokenResponseHttpMessageConverter;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.web.client.RestTemplate;

import java.time.Duration;
import java.util.HashMap;
import java.util.List;

/** Configures OAuth protocol clients without replacing ArenaPulse's session/RBAC filter. */
@Configuration(proxyBeanMethods = false)
public class GoogleOAuth2Config {

    @Bean
    public OAuth2AccessTokenResponseClient<OAuth2AuthorizationCodeGrantRequest> googleTokenResponseClient() {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(Duration.ofSeconds(5));
        requestFactory.setReadTimeout(Duration.ofSeconds(10));
        RestTemplate restTemplate = new RestTemplate(List.of(
                new FormHttpMessageConverter(), new OAuth2AccessTokenResponseHttpMessageConverter()));
        restTemplate.setRequestFactory(requestFactory);
        restTemplate.setErrorHandler(new OAuth2ErrorResponseErrorHandler());

        DefaultAuthorizationCodeTokenResponseClient client = new DefaultAuthorizationCodeTokenResponseClient();
        client.setRestOperations(restTemplate);
        return client;
    }

    @Bean
    public OidcIdTokenDecoderFactory googleIdTokenDecoderFactory() {
        OidcIdTokenDecoderFactory factory = new OidcIdTokenDecoderFactory();
        factory.setJwtValidatorFactory(registration -> {
            OidcIdTokenValidator oidcValidator = new OidcIdTokenValidator(registration);
            oidcValidator.setClockSkew(Duration.ofSeconds(30));
            return new DelegatingOAuth2TokenValidator<>(
                    oidcValidator, new JwtTimestampValidator(Duration.ofSeconds(30)));
        });
        factory.setClaimTypeConverterFactory(registration -> claims -> {
            // Google documents both issuer spellings; normalize only the legacy spelling
            // before the standard OIDC issuer validator compares the configured issuer.
            var normalized = new HashMap<>(claims);
            if ("accounts.google.com".equals(normalized.get("iss"))) {
                normalized.put("iss", "https://accounts.google.com");
            }
            return OidcIdTokenDecoderFactory.createDefaultClaimTypeConverter().convert(normalized);
        });
        return factory;
    }
}
