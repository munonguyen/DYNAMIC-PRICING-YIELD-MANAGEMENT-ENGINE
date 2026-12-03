package com.yieldengine.service.auth;

import com.yieldengine.record.auth.RegisterRequest;
import com.yieldengine.record.auth.UserSummaryResponse;
import com.yieldengine.security.turnstile.RegistrationEmailProtection;
import com.yieldengine.service.AuthService;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class PendingAccountRegistration {
    private final AuthService accounts;
    private final RegistrationEmailProtection emailProtection;

    /** A continuation-store failure rolls back account creation rather than leaving a partial signup. */
    @Transactional
    public UserSummaryResponse create(RegisterRequest request, boolean verified) {
        UserSummaryResponse account = accounts.register(request);
        if (verified) emailProtection.authorize(request.username(), request.password());
        return account;
    }
}
