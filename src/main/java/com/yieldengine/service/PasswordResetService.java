package com.yieldengine.service;

import com.yieldengine.entity.User;
import com.yieldengine.exception.OtpRejectedException;
import com.yieldengine.record.auth.PasswordResetChallengeResponse;
import com.yieldengine.record.auth.PasswordResetCompleteRequest;
import com.yieldengine.record.auth.PasswordResetRequest;
import com.yieldengine.security.SessionStorePort;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
public class PasswordResetService {
    private final ContactVerificationService contacts;
    private final PasswordEncoder passwordEncoder;
    private final SessionStorePort sessions;

    public PasswordResetChallengeResponse request(PasswordResetRequest request) {
        return contacts.requestPasswordReset(request.email());
    }

    @Transactional(noRollbackFor = OtpRejectedException.class)
    public void complete(PasswordResetCompleteRequest request) {
        User user = contacts.consumePasswordResetChallenge(request.challengeId(), request.otpCode());
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        user.setFailedLoginAttempts((short) 0);
        user.setLockedUntil(null);
        user.markInfoUpdated(user.getId(), java.time.Instant.now());
        sessions.revokeAllUserSessions(user.getId());
    }
}
