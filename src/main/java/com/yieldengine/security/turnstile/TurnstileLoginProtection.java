package com.yieldengine.security.turnstile;

import com.yieldengine.config.TurnstileProperties;
import com.yieldengine.record.auth.LoginRequest;
import com.yieldengine.record.auth.TurnstileRecords.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/** Thin entry point retaining the existing login/controller contract. */
@Service
@RequiredArgsConstructor
public class TurnstileLoginProtection {
    private final TurnstileProperties properties;
    private final TurnstileProofVerifier proofs;
    private final RegistrationEmailProtection emailProtection;
    private final TurnstileNativeChallengeService nativeChallenges;

    public Config config() {
        return new Config(properties.isEnabled(), properties.isEnabled() || properties.isRegistrationEnabled() ? properties.getSiteKey() : null,
                "login", properties.isRegistrationEnabled());
    }
    public void verifyLogin(LoginRequest request) {
        if (properties.isEnabled()) proofs.verify(request, TurnstileAction.LOGIN);
    }
    public void authorizePendingRegistration(LoginRequest request) {
        if (properties.isEnabled()) emailProtection.authorize(request.username(), request.password());
    }
    public void verifyRegistrationEmail(LoginRequest request) { emailProtection.verify(request); }
    public NativeStarted start(NativeStart request) { return nativeChallenges.start(request); }
    public void complete(NativeComplete request) { nativeChallenges.complete(request); }
    public NativeStatus status(NativeStatusRequest request) { return nativeChallenges.status(request); }
}
