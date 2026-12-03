package com.yieldengine.service;

import com.yieldengine.exception.OtpDeliveryException;
import com.yieldengine.exception.OtpRejectedException;
import com.yieldengine.record.account.AccountVerificationResponse;
import com.yieldengine.record.account.AccountVerifyCodeRequest;
import com.yieldengine.record.auth.AuthResponse;
import com.yieldengine.record.auth.LoginRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** No full account session is issued until the real-delivery registration email OTP succeeds. */
@Service
@RequiredArgsConstructor
public class RegistrationVerificationService {
    private final AuthService auth;
    private final ContactVerificationService contacts;

    @Transactional(noRollbackFor = OtpDeliveryException.class)
    public AccountVerificationResponse request(LoginRequest credentials) {
        return contacts.requestRegistration(auth.authenticateForEmailVerification(credentials));
    }

    @Transactional(noRollbackFor = OtpRejectedException.class)
    public AuthResponse verify(AccountVerifyCodeRequest request) {
        return auth.completeVerifiedRegistration(contacts.verifyRegistration(request));
    }
}
