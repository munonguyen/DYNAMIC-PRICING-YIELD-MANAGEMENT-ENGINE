package com.yieldengine.config;

import lombok.Getter;
import lombok.Setter;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.context.annotation.Configuration;

import java.util.ArrayList;
import java.util.List;

/**
 * Externalized configuration properties for Google OAuth 2.0 Sign-In.
 */
@Getter
@Setter
@Configuration
@ConfigurationProperties(prefix = "google.oauth")
public class GoogleOAuthProperties {

    private String clientId = "";
    private String clientSecret = "";
    private String redirectUri = "";
    private List<String> allowedRedirectUris = new ArrayList<>(List.of(
            "https://arenapulse.online/api/v1/auth/google/callback",
            "http://localhost:8080/api/v1/auth/google/callback",
            "http://localhost:5174/api/v1/auth/google/callback"
    ));
    private List<String> webAllowedOrigins = new ArrayList<>(List.of(
            "https://arenapulse.online",
            "http://localhost:5174",
            "http://127.0.0.1:5174"
    ));
    private String publicBaseUrl = "https://arenapulse.online";
    private String authUri = "https://accounts.google.com/o/oauth2/v2/auth";
    private String tokenUri = "https://oauth2.googleapis.com/token";
    private String jwksUri = "https://www.googleapis.com/oauth2/v3/certs";
}

