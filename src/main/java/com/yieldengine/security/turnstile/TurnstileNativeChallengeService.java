package com.yieldengine.security.turnstile;

import com.yieldengine.config.TurnstileProperties;
import com.yieldengine.record.auth.TurnstileRecords.*;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import java.time.Duration;
import java.time.Instant;

@Service
@RequiredArgsConstructor
public class TurnstileNativeChallengeService {
    private final TurnstileProperties properties;
    private final TurnstileVerifier verifier;
    private final TurnstileStateStore state;
    private final TurnstileNativeTickets tickets;

    public NativeStarted start(NativeStart request) {
        TurnstileAction action = TurnstileAction.fromValue(request.action());
        requireEnabled(action);
        var issued = tickets.issue(request.username(), action);
        String fragment = "#challenge=" + issued.ticket().id() + "&ticket=" + issued.encoded();
        return new NativeStarted(issued.ticket().id(), issued.proof(),
                properties.getPublicBaseUrl().resolve("/auth/turnstile.html" + fragment).toString(),
                TurnstileStateStore.NATIVE_TTL_SECONDS);
    }

    public void complete(NativeComplete request) {
        var ticket = tickets.validate(request.challengeId(), request.challengeTicket());
        TurnstileAction action = TurnstileAction.fromValue(ticket.action());
        requireEnabled(action);
        Instant issuedAt = verifier.verify(request.turnstileToken(), action.nativeAction(), request.challengeId().toString());
        Instant expires = ticket.expiresAt();
        if (issuedAt.plusSeconds(300).isBefore(expires)) expires = issuedAt.plusSeconds(300);
        Instant maximum = Instant.now().plusSeconds(TurnstileStateStore.NATIVE_TTL_SECONDS);
        if (maximum.isBefore(expires)) expires = maximum;
        state.saveVerified(ticket.id(), new TurnstileStateStore.NativeState(
                ticket.proofHash(), ticket.usernameHash(), expires, true, action.value()));
    }

    public NativeStatus status(NativeStatusRequest request) {
        if (!properties.isEnabled() && !properties.isRegistrationEnabled()) throw TurnstileErrors.unavailable();
        var value = state.pollVerified(request.challengeId(), request.proof());
        return value == null ? new NativeStatus(false, 300) : new NativeStatus(value.verified(),
                (int) Math.max(0, Duration.between(Instant.now(), value.expiresAt()).getSeconds()));
    }

    private void requireEnabled(TurnstileAction action) {
        if (!(action == TurnstileAction.REGISTER ? properties.isRegistrationEnabled() : properties.isEnabled())) throw TurnstileErrors.unavailable();
    }
}
