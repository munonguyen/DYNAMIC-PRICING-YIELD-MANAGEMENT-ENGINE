package com.yieldengine.service;

import com.yieldengine.exception.AppException;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.UnauthorizedException;
import com.yieldengine.record.auth.AuthResponse;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.security.AuthContext;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.HexFormat;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class GoogleLoginService {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final String TOKEN_PATTERN = "[a-zA-Z0-9_-]{43}";

    private final JdbcTemplate jdbc;
    private final GoogleOidcClient oidc;
    private final AuthService auth;
    private final UserRepository users;

    public enum Platform { WEB, MOBILE, ANDROID }
    public record Start(@NotNull Platform platform, boolean link) {}
    public record Started(String authorizationUrl, String proof) {}
    public record Exchange(@NotNull @Pattern(regexp = TOKEN_PATTERN) String ticket,
                           @NotNull @Pattern(regexp = TOKEN_PATTERN) String proof) {}
    public record Callback(Platform platform, String ticket, boolean success) {}
    private record Flow(UUID id, Platform platform, String verifier, String nonce) {}
    private record Result(String subject, String email, String first, String last, UUID linkUserId) {}

    public boolean enabled() {
        return oidc.enabled();
    }

    public Started start(Start input) {
        requireEnabled();
        UUID linkUserId = input.link() ? AuthContext.current().orElseThrow(
                () -> new UnauthorizedException("Đăng nhập ArenaPulse để liên kết tài khoản.")).userId() : null;
        String state = secret();
        String proof = secret();
        String nonce = secret();
        String verifier = secret();
        jdbc.update("""
                INSERT INTO google_login_flows(id,state_hash,proof_hash,nonce,pkce_verifier,platform,link_user_id,expires_at)
                VALUES (?,?,?,?,?,?,?,now() + interval '5 minutes')
                """, UUID.randomUUID(), hash(state), hash(proof), nonce, verifier, input.platform().name(), linkUserId);
        String challenge = Base64.getUrlEncoder().withoutPadding().encodeToString(digest(verifier));
        return new Started(oidc.authorizationUrl(state, nonce, challenge), proof);
    }

    public Callback callback(String state, String code) {
        requireEnabled();
        if (state == null || !state.matches(TOKEN_PATTERN)) throw invalid();
        var flow = jdbc.query("""
                UPDATE google_login_flows SET state_hash=NULL
                WHERE state_hash=? AND expires_at>now()
                RETURNING id,platform,pkce_verifier,nonce
                """, (r, i) -> new Flow(r.getObject("id", UUID.class), Platform.valueOf(r.getString("platform")),
                r.getString("pkce_verifier"), r.getString("nonce")), hash(state)).stream().findFirst().orElseThrow(GoogleLoginService::invalid);
        try {
            if (code == null || code.isBlank() || code.length() > 2048) return new Callback(flow.platform(), "", false);
            var identity = oidc.authenticate(code, flow.verifier(), flow.nonce());
            String ticket = secret();
            int saved = jdbc.update("""
                    UPDATE google_login_flows SET ticket_hash=?,google_subject=?,email=?,first_name=?,last_name=?,
                        pkce_verifier='', nonce=''
                    WHERE id=? AND expires_at>now()
                    """, hash(ticket), identity.subject(), identity.email(), identity.firstName(), identity.lastName(), flow.id());
            return new Callback(flow.platform(), saved == 1 ? ticket : "", saved == 1);
        } catch (AppException invalidProviderResult) {
            return new Callback(flow.platform(), "", false);
        }
    }

    @Transactional
    public AuthResponse exchange(Exchange input) {
        requireEnabled();
        UUID actor = AuthContext.current().map(principal -> principal.userId()).orElse(null);
        var row = jdbc.query("""
                DELETE FROM google_login_flows
                WHERE ticket_hash=? AND proof_hash=? AND expires_at>now()
                  AND (link_user_id IS NULL OR link_user_id=CAST(? AS uuid))
                RETURNING google_subject,email,first_name,last_name,link_user_id
                """, (r, i) -> new Result(r.getString(1), r.getString(2), r.getString(3), r.getString(4),
                r.getObject(5, UUID.class)), hash(input.ticket()), hash(input.proof()), actor)
                .stream().findFirst().orElseThrow(GoogleLoginService::invalid);

        // Serialize first-time registration and explicit links for the same Google identity.
        jdbc.query("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", r -> null, "google:" + row.subject());
        var linkedOwner = jdbc.queryForList("SELECT user_id FROM google_account_links WHERE google_subject=?",
                UUID.class, row.subject()).stream().findFirst();

        if (row.linkUserId() != null) {
            var user = users.lockForContactVerification(row.linkUserId()).orElseThrow(GoogleLoginService::invalid);
            if (!user.getEmail().equalsIgnoreCase(row.email())
                    || linkedOwner.filter(owner -> !owner.equals(user.getId())).isPresent()) {
                throw new BusinessConflictException("GOOGLE_LINK_MISMATCH", "Chọn tài khoản Google có cùng email ArenaPulse.");
            }
            insertLink(row.subject(), user.getId());
            return auth.loginGoogleCustomer(user);
        }
        if (linkedOwner.isPresent()) {
            var user = users.lockForContactVerification(linkedOwner.get()).orElseThrow(GoogleLoginService::invalid);
            return auth.loginGoogleCustomer(user);
        }
        if (users.existsByEmail(row.email())) {
            throw new BusinessConflictException("GOOGLE_LINK_REQUIRED",
                    "Email này đã có tài khoản ArenaPulse. Đăng nhập bằng mật khẩu trên web, sau đó chọn Liên kết Google.");
        }
        var user = auth.registerGoogleCustomer(new GoogleOidcClient.Identity(row.subject(), row.email(), row.first(), row.last()));
        insertLink(row.subject(), user.getId());
        return auth.loginGoogleCustomer(user);
    }

    private void insertLink(String subject, UUID userId) {
        if (jdbc.update("""
                INSERT INTO google_account_links(google_subject,user_id) VALUES (?,?)
                ON CONFLICT (user_id) DO UPDATE SET google_subject=EXCLUDED.google_subject
                WHERE google_account_links.google_subject=EXCLUDED.google_subject
                """, subject, userId) == 0) {
            throw new BusinessConflictException("GOOGLE_ALREADY_LINKED", "Tài khoản ArenaPulse đã liên kết với Google.");
        }
    }

    @Scheduled(fixedDelayString = "PT15M")
    public void clearExpired() {
        jdbc.update("DELETE FROM google_login_flows WHERE expires_at<=now()");
    }

    private void requireEnabled() {
        if (!enabled()) throw new AppException("GOOGLE_LOGIN_DISABLED", "Đăng nhập Google chưa được cấu hình.", HttpStatus.SERVICE_UNAVAILABLE);
    }

    private static UnauthorizedException invalid() {
        return new UnauthorizedException("GOOGLE_LOGIN_INVALID", "Phiên đăng nhập Google đã hết hạn hoặc không hợp lệ.");
    }

    private static String secret() {
        byte[] data = new byte[32];
        RANDOM.nextBytes(data);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(data);
    }

    private static String hash(String value) {
        return HexFormat.of().formatHex(digest(value));
    }

    private static byte[] digest(String value) {
        try {
            return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.US_ASCII));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException("SHA-256 is unavailable", e);
        }
    }
}
