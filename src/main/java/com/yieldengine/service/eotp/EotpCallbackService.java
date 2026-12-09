package com.yieldengine.service.eotp;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.config.EotpProperties;
import com.yieldengine.exception.UnauthorizedException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.HexFormat;
import java.util.Set;

/** Signed delivery notifications may update delivery only; they can never verify a phone. */
@Service
public class EotpCallbackService {
    private final EotpProperties config;
    private final ObjectMapper json;
    private final JdbcTemplate jdbc;
    public EotpCallbackService(EotpProperties config,ObjectMapper json,JdbcTemplate jdbc) { this.config=config;this.json=json;this.jdbc=jdbc; }
    @Transactional
    public void accept(String timestamp,String signature,String requestId,byte[] raw) {
        JsonNode data;
        try {
            if(!config.available() || !config.callbackSecret().matches("[a-f0-9]{32}") || raw==null || raw.length>16384
                    || timestamp==null || !timestamp.matches("[0-9]{10}")
                    || Math.abs(Instant.now().getEpochSecond()-Long.parseLong(timestamp))>300
                    || signature==null || !signature.matches("sha256=[a-f0-9]{64}"))throw invalid();
            Mac mac=Mac.getInstance("HmacSHA256");mac.init(new SecretKeySpec(config.callbackSecret().getBytes(StandardCharsets.UTF_8),"HmacSHA256"));
            mac.update((timestamp+".").getBytes(StandardCharsets.UTF_8));
            byte[] expected=("sha256="+HexFormat.of().formatHex(mac.doFinal(raw))).getBytes(StandardCharsets.US_ASCII);
            if(!MessageDigest.isEqual(expected,signature.getBytes(StandardCharsets.US_ASCII)))throw invalid();
            data=json.readTree(raw);
            String id=data.path("request_id").asText("");String status=data.path("status").asText("");
            if(!id.matches("[a-f0-9]{32}") || !id.equals(requestId) || !Set.of("sent","failed").contains(status)
                    || !Set.of("sms","zalo").contains(data.path("channel").asText()))throw invalid();
        } catch(UnauthorizedException e) { throw e; }
        catch(Exception e) { throw invalid(); }
        // DB failures remain retryable server errors, rather than being mislabeled as bad signatures.
        // Atomic terminal transition: duplicate/reordered callbacks never downgrade a final state.
        jdbc.update("UPDATE eotp_phone_challenges p SET delivery_status=? FROM account_verification_challenges c "
                +"WHERE p.challenge_id=c.id AND p.request_id=? AND c.target_value=? AND p.delivery_channel=? "
                +"AND p.delivery_status IN ('queued','sending') AND p.provider_verified_at IS NULL",
                data.path("status").asText(),data.path("request_id").asText(),data.path("phone_e164").asText(""),data.path("channel").asText());
        // Unknown valid callbacks are acknowledged; owner polling reconciles a send-commit race.
    }
    private UnauthorizedException invalid() { return new UnauthorizedException("Invalid eOTP callback"); }
}
