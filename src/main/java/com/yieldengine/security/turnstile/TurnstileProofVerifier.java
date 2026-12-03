package com.yieldengine.security.turnstile;

import com.yieldengine.record.auth.TurnstileCredentials;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/** One validation path for Web tokens and purpose-bound native proofs. */
@Service
@RequiredArgsConstructor
public class TurnstileProofVerifier {
    private final TurnstileVerifier verifier;
    private final TurnstileStateStore state;

    public void verify(TurnstileCredentials request, TurnstileAction action) {
        if (request.turnstileToken() != null) {
            if (request.turnstileChallengeId() != null || request.turnstileProof() != null) {
                throw TurnstileErrors.invalid();
            }
            verifier.verify(request.turnstileToken(), action.value(), null);
            return;
        }
        if (request.turnstileChallengeId() == null || request.turnstileProof() == null) {
            throw TurnstileErrors.required();
        }
        state.consumeVerified(request.turnstileChallengeId(), request.turnstileProof(), request.username(), action);
    }

    public boolean hasProof(TurnstileCredentials request) {
        return request.turnstileToken() != null || request.turnstileChallengeId() != null
                || request.turnstileProof() != null;
    }
}
