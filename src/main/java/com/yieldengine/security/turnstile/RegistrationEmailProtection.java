package com.yieldengine.security.turnstile;

import com.yieldengine.config.TurnstileProperties;
import com.yieldengine.record.auth.LoginRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/** Continuation permission is credential-bound, short-lived and never an account session. */
@Service
@RequiredArgsConstructor
public class RegistrationEmailProtection {
    private final TurnstileProperties properties;
    private final TurnstileProofVerifier proofs;
    private final TurnstileStateStore state;

    public void authorize(String username, String password) {
        if (properties.isEnabled() || properties.isRegistrationEnabled()) state.authorizeRegistrationEmail(username, password);
    }

    public void verify(LoginRequest request) {
        if (!properties.isEnabled() && !properties.isRegistrationEnabled()) return;
        if (proofs.hasProof(request)) {
            proofs.verify(request, TurnstileAction.LOGIN);
        } else if (!state.consumeRegistrationEmailApproval(request.username(), request.password())) {
            throw TurnstileErrors.required();
        }
    }
}
