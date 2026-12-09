package com.yieldengine.controller.auth;

import com.yieldengine.exception.ErrorCode;
import com.yieldengine.record.auth.*;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.security.turnstile.TurnstileLoginProtection;
import com.yieldengine.service.AuthService;
import com.yieldengine.service.PasswordResetService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@Tag(name = "[AUTH] Identity & Session", description = "Shared Registration, Login, Logout & Current User Profile across all roles")
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class AuthSessionController {

    private final AuthService authService;
    private final PasswordResetService passwordResetService;
    private final RbacGuard rbacGuard;
    private final TurnstileLoginProtection turnstile;

    @Operation(summary = "[PUBLIC] Login ACTIVE account and issue session token (UC-01)")
    @PostMapping("/auth/login")
    public ResponseEntity<AuthResponse> login(@Valid @RequestBody LoginRequest request) {
        turnstile.verifyLogin(request);
        try {
            return ResponseEntity.ok(authService.login(request));
        } catch (com.yieldengine.exception.AppException ex) {
            // AuthService emits this only AFTER validating the pending account's password.
            if (ErrorCode.AUTH_EMAIL_VERIFICATION_REQUIRED.getCode().equals(ex.getErrorCode())) {
                turnstile.authorizePendingRegistration(request);
            }
            throw ex;
        }
    }

    @Operation(summary = "[PUBLIC] Request a password-reset email OTP")
    @PostMapping("/auth/password-reset/request")
    public ResponseEntity<PasswordResetChallengeResponse> requestPasswordReset(
            @Valid @RequestBody PasswordResetRequest request) {
        return ResponseEntity.accepted().body(passwordResetService.request(request));
    }

    @Operation(summary = "[PUBLIC] Complete password reset with an email OTP")
    @PostMapping("/auth/password-reset/complete")
    public ResponseEntity<Void> completePasswordReset(@Valid @RequestBody PasswordResetCompleteRequest request) {
        passwordResetService.complete(request);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "[AUTHENTICATED] Logout current session (UC-01)")
    @PostMapping("/auth/logout")
    public ResponseEntity<Void> logout() {
        rbacGuard.requireAuthenticated();
        authService.logout();
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "[AUTHENTICATED] Get own profile and active role grants")
    @GetMapping("/users/me")
    public ResponseEntity<UserSummaryResponse> getMyProfile() {
        SessionPrincipal principal = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(authService.getCurrentUserProfile(principal.userId()));
    }
}

