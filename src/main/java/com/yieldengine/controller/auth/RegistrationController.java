package com.yieldengine.controller.auth;

import com.yieldengine.record.account.AccountVerificationResponse;
import com.yieldengine.record.account.AccountVerifyCodeRequest;
import com.yieldengine.record.auth.AuthResponse;
import com.yieldengine.record.auth.LoginRequest;
import com.yieldengine.record.auth.RegisterRequest;
import com.yieldengine.record.auth.UserSummaryResponse;
import com.yieldengine.security.turnstile.RegistrationEmailProtection;
import com.yieldengine.service.RegistrationVerificationService;
import com.yieldengine.service.auth.AccountRegistration;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class RegistrationController {
    private final AccountRegistration registration;
    private final RegistrationVerificationService verification;
    private final RegistrationEmailProtection protection;

    @PostMapping("/register")
    public ResponseEntity<UserSummaryResponse> register(@Valid @RequestBody RegisterRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(registration.register(request));
    }

    @PostMapping("/email/challenge")
    public ResponseEntity<AccountVerificationResponse> requestEmail(@Valid @RequestBody LoginRequest request) {
        protection.verify(request);
        return ResponseEntity.ok(verification.request(request));
    }

    @PostMapping("/email/verify")
    public ResponseEntity<AuthResponse> verifyEmail(@Valid @RequestBody AccountVerifyCodeRequest request) {
        return ResponseEntity.ok(verification.verify(request));
    }
}
