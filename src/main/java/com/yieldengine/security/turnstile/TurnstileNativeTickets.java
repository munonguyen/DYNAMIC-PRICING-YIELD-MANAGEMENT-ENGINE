package com.yieldengine.security.turnstile;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.TurnstileProperties;
import com.yieldengine.utils.CryptoHashUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import java.util.UUID;

/** Pending mobile requests are stateless: only a genuine completed challenge allocates shared state. */
@Component
@RequiredArgsConstructor
public class TurnstileNativeTickets {
    private final TurnstileProperties properties;
    private final ObjectMapper json;
    public record Ticket(UUID id, String proofHash, String usernameHash, Instant expiresAt, String action) {
        public Ticket { action = TurnstileAction.fromValue(action).value(); }
        public Ticket(UUID id, String proofHash, String usernameHash, Instant expiresAt) {
            this(id, proofHash, usernameHash, expiresAt, "login");
        }
    }
    public record Issued(Ticket ticket, String proof, String encoded) {
        @Override public String toString() { return "Issued[proof=REDACTED,ticket=REDACTED]"; }
    }
    public Issued issue(String username) { return issue(username, TurnstileAction.LOGIN); }
    public Issued issue(String username, TurnstileAction action) {
        String proof=CryptoHashUtils.generateSecureUrlToken(32);
        Ticket t=new Ticket(UUID.randomUUID(),CryptoHashUtils.sha256Hex(proof),usernameHash(username),Instant.now().plusSeconds(300),action.value());
        try {
            String payload=Base64.getUrlEncoder().withoutPadding().encodeToString(json.writeValueAsBytes(t));
            return new Issued(t,proof,payload+"."+sign(payload));
        } catch (Exception e) { throw TurnstileErrors.unavailable(); }
    }
    public Ticket validate(UUID id,String encoded) {
        if(id==null||encoded==null||encoded.length()>2048||!encoded.matches("[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+"))throw TurnstileErrors.invalid();
        String[] parts=encoded.split("\\.",-1);
        if(!CryptoHashUtils.constantTimeEquals(sign(parts[0]),parts[1]))throw TurnstileErrors.invalid();
        try {
            Ticket t=json.readValue(Base64.getUrlDecoder().decode(parts[0]),Ticket.class);
            if(!id.equals(t.id())||t.expiresAt()==null||!t.expiresAt().isAfter(Instant.now())
                    || t.expiresAt().isAfter(Instant.now().plusSeconds(301))
                    || t.proofHash()==null||!t.proofHash().matches("[0-9a-f]{64}")
                    || t.usernameHash()==null||!t.usernameHash().matches("[0-9a-f]{64}"))throw TurnstileErrors.invalid();
            return t;
        } catch (com.yieldengine.exception.AppException e) {throw e;}
        catch(Exception e){throw TurnstileErrors.invalid();}
    }
    private String sign(String payload) {
        try {
            Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(properties.getSecretKey().getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(mac.doFinal(("native-turnstile-v1."+payload).getBytes(StandardCharsets.UTF_8)));
        } catch(Exception e){throw TurnstileErrors.unavailable();}
    }
    static String usernameHash(String username) {
        if(username==null||username.isBlank()||username.length()>120)throw TurnstileErrors.invalid();
        return CryptoHashUtils.sha256Hex(username.trim());
    }
}
