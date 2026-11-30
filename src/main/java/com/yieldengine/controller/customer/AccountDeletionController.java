package com.yieldengine.controller.customer;

import com.yieldengine.security.RbacGuard;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@RestController
@RequiredArgsConstructor
public class AccountDeletionController {
    private final RbacGuard roles;
    private final JdbcTemplate jdbc;

    public record Receipt(UUID id, Instant requestedAt) {}
    public record PendingRequest(UUID id, UUID userId, Instant requestedAt) {}

    @Transactional
    @PostMapping("/api/v1/account/privacy/deletion-request")
    public ResponseEntity<Receipt> request() {
        UUID owner = roles.requireAuthenticated().userId();
        jdbc.update("""
                INSERT INTO account_deletion_requests(id,user_id) VALUES (?,?)
                ON CONFLICT (user_id) DO NOTHING
                """, UUID.randomUUID(), owner);
        Receipt receipt = jdbc.queryForObject("""
                SELECT id,requested_at FROM account_deletion_requests WHERE user_id=?
                """, (row, i) -> new Receipt(row.getObject("id", UUID.class),
                row.getTimestamp("requested_at").toInstant()), owner);
        return ResponseEntity.accepted().cacheControl(CacheControl.noStore()).body(receipt);
    }

    @GetMapping("/api/v1/admin/privacy/deletion-requests")
    public ResponseEntity<List<PendingRequest>> pending(@RequestParam(defaultValue = "0") int page) {
        roles.requirePlatformRole("ADMIN");
        var requests = jdbc.query("""
                SELECT id,user_id,requested_at FROM account_deletion_requests
                ORDER BY requested_at,id OFFSET ? LIMIT 100
                """, (row, i) -> new PendingRequest(row.getObject("id", UUID.class),
                row.getObject("user_id", UUID.class), row.getTimestamp("requested_at").toInstant()),
                Math.max(0L, page) * 100L);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(requests);
    }
}
