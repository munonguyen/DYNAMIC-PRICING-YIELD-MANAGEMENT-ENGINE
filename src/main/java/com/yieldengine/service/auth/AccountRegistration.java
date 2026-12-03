package com.yieldengine.service.auth;

import com.yieldengine.config.TurnstileProperties;
import com.yieldengine.record.auth.RegisterRequest;
import com.yieldengine.record.auth.UserSummaryResponse;
import com.yieldengine.security.turnstile.TurnstileAction;
import com.yieldengine.security.turnstile.TurnstileProofVerifier;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

@Service
@RequiredArgsConstructor
public class AccountRegistration {
    private final TurnstileProperties properties;
    private final TurnstileProofVerifier proofs;
    private final PendingAccountRegistration accounts;

    /** Provider I/O and replay reservation finish before the database transaction begins. */
    public UserSummaryResponse register(RegisterRequest request) {
        boolean protectedSignup = properties.isRegistrationEnabled();
        if (protectedSignup) proofs.verify(request, TurnstileAction.REGISTER);
        return accounts.create(request, protectedSignup);
    }
}
