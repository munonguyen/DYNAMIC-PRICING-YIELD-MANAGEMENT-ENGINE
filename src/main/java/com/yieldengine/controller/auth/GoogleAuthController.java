package com.yieldengine.controller.auth;

import com.yieldengine.record.auth.AuthResponse;
import com.yieldengine.record.auth.GoogleOAuthRecords.GoogleSignInExchangeRequest;
import com.yieldengine.record.auth.GoogleOAuthRecords.GoogleSignInStartRequest;
import com.yieldengine.record.auth.GoogleOAuthRecords.GoogleSignInStartResponse;
import com.yieldengine.record.auth.GoogleOAuthRecords.GoogleSignInStatusResponse;
import com.yieldengine.service.GoogleOAuthService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;

@Tag(name = "[AUTH] Identity & Session", description = "Google OAuth 2.0 Sign-In for Web and Mobile")
@RestController
@RequestMapping("/api/v1/auth/google")
@RequiredArgsConstructor
public class GoogleAuthController {

    private final GoogleOAuthService googleOAuthService;

    @Operation(summary = "[PUBLIC] Check whether Google Sign-In is configured on the server")
    @GetMapping("/status")
    public ResponseEntity<GoogleSignInStatusResponse> status() {
        return ResponseEntity.ok(googleOAuthService.status());
    }

    @Operation(summary = "[PUBLIC] Start Google OAuth 2.0 Authorization Code + PKCE sign-in")
    @PostMapping("/start")
    public ResponseEntity<GoogleSignInStartResponse> start(
            @Valid @RequestBody(required = false) GoogleSignInStartRequest request,
            HttpServletRequest httpRequest
    ) {
        return ResponseEntity.ok(googleOAuthService.start(request, httpRequest));
    }

    @Operation(summary = "[PUBLIC] Google OAuth 2.0 callback handler redirecting back to Web or Mobile")
    @GetMapping("/callback")
    public ResponseEntity<Void> callback(
            @RequestParam(required = false) String code,
            @RequestParam(required = false) String state,
            @RequestParam(required = false) String error
    ) {
        String redirectUrl = googleOAuthService.handleCallback(code, state, error);
        return ResponseEntity.status(HttpStatus.FOUND)
                .location(URI.create(redirectUrl))
                .build();
    }

    @Operation(summary = "[PUBLIC] Exchange one-time Google callback ticket + client proof for an ArenaPulse session")
    @PostMapping("/exchange")
    public ResponseEntity<AuthResponse> exchange(@Valid @RequestBody GoogleSignInExchangeRequest request) {
        return ResponseEntity.ok(googleOAuthService.exchange(request));
    }
}

