package com.yieldengine.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class PayOsPaymentRepository {
    private final JdbcTemplate jdbc;
    private static final RowMapper<Link> LINK = (r, n) -> new Link(r.getLong("order_code"),
            r.getObject("payment_id", UUID.class), r.getObject("reservation_id", UUID.class),
            r.getString("provider_ref"), r.getString("channel_fingerprint"), r.getLong("amount"),
            r.getString("description"), r.getString("return_url"), r.getString("cancel_url"),
            r.getTimestamp("expires_at").toInstant(), r.getString("payment_link_id"),
            r.getString("account_number"), r.getString("checkout_url"), r.getString("state"),
            r.getString("applied_reference"), r.getTimestamp("created_at").toInstant(),
            r.getObject("debt_tenant_id", UUID.class), r.getString("qr_code"));
    private static final String SELECT = "SELECT l.*,COALESCE(p.provider_ref,'PY'||l.order_code::text) AS provider_ref FROM payos_payment_links l LEFT JOIN payments p ON p.id=l.payment_id ";

    public long nextOrderCode() {
        return jdbc.queryForObject("SELECT nextval('payos_order_code_seq')", Long.class);
    }

    public Optional<Link> find(long orderCode) {
        return jdbc.query(SELECT + "WHERE l.order_code=?", LINK, orderCode).stream().findFirst();
    }

    public Optional<Link> pending(UUID reservationId, boolean balance) {
        return jdbc.query(SELECT + "WHERE l.reservation_id=? AND p.status='PENDING' "
                + "AND (p.payment_type='BALANCE')=? ORDER BY l.created_at DESC,l.order_code DESC LIMIT 1",
                LINK, reservationId, balance).stream().findFirst();
    }

    public Link insert(long code, UUID paymentId, UUID reservationId, String channel, long amount,
                       String description, String returnUrl, String cancelUrl, Instant expiry) {
        jdbc.update("""
                INSERT INTO payos_payment_links(order_code,payment_id,reservation_id,channel_fingerprint,
                    amount,description,return_url,cancel_url,expires_at)
                VALUES(?,?,?,?,?,?,?,?,?)
                """, code, paymentId, reservationId, channel, amount, description, returnUrl, cancelUrl, Timestamp.from(expiry));
        return find(code).orElseThrow();
    }

    public boolean claimGatewayCall(long code) {
        return jdbc.update("""
                UPDATE payos_payment_links SET state='CREATING', initializing_until=now()+interval '45 seconds',updated_at=now()
                WHERE order_code=? AND state IN ('NEW','CREATING','UNKNOWN')
                  AND (initializing_until IS NULL OR initializing_until < now())
                """, code) == 1;
    }

    public Optional<Link> pendingDebt(UUID tenant) {
        return jdbc.query(SELECT + "WHERE l.debt_tenant_id=? AND l.applied_reference IS NULL AND l.state<>'REJECTED' ORDER BY l.created_at DESC LIMIT 1",
                LINK, tenant).stream().findFirst();
    }

    public Link insertDebt(long code, UUID tenant, String channel, long amount, String description,
                           String returned, String cancel, Instant expiry) {
        jdbc.update("""
                INSERT INTO payos_payment_links(order_code,debt_tenant_id,channel_fingerprint,amount,description,return_url,cancel_url,expires_at)
                VALUES(?,?,?,?,?,?,?,?)
                """, code, tenant, channel, amount, description, returned, cancel, Timestamp.from(expiry));
        return find(code).orElseThrow();
    }

    public void ready(long code, String linkId, String account, String checkout, String qr) {
        jdbc.update("""
                UPDATE payos_payment_links SET state='READY',payment_link_id=?,account_number=COALESCE(account_number,?),
                    checkout_url=?,qr_code=?,initializing_until=NULL,updated_at=now() WHERE order_code=?
                """, linkId, account, checkout, qr, code);
    }

    public void creationOutcome(long code, boolean rejected) {
        jdbc.update("""
                UPDATE payos_payment_links SET state=?,initializing_until=NULL,updated_at=now()
                WHERE order_code=? AND state IN ('NEW','CREATING','UNKNOWN')
                """, rejected ? "REJECTED" : "UNKNOWN", code);
    }

    /** Called only after an authenticated lookup proves expiry/cancellation with no collection. */
    public void retireUnpaid(long code) {
        jdbc.update("UPDATE payos_payment_links SET state='REJECTED',initializing_until=NULL,updated_at=now() WHERE order_code=? AND applied_reference IS NULL", code);
    }

    public boolean insertEvent(UUID id, String channel, String reference, long code, UUID reservation,
                               long amount, String digest) {
        return jdbc.update("""
                INSERT INTO payos_webhook_events(id,channel_fingerprint,reference,order_code,reservation_id,
                    amount,payload_digest,outcome) VALUES(?,?,?,?,?,?,?,'RECEIVED')
                ON CONFLICT(channel_fingerprint,reference) DO NOTHING
                """, id, channel, reference, code, reservation, amount, digest) == 1;
    }

    public Event findEvent(String channel, String reference) {
        return jdbc.queryForObject("""
                SELECT * FROM payos_webhook_events WHERE channel_fingerprint=? AND reference=?
                """, (r, n) -> new Event(r.getObject("id", UUID.class), r.getString("payload_digest"),
                r.getString("outcome")), channel, reference);
    }

    public void outcome(UUID id, String outcome, String reason) {
        jdbc.update("UPDATE payos_webhook_events SET outcome=?,reason=? WHERE id=?", outcome, reason, id);
    }

    public void applied(long code, String reference) {
        jdbc.update("UPDATE payos_payment_links SET applied_reference=?,updated_at=now() WHERE order_code=?", reference, code);
    }

    public boolean hasPendingReview(UUID reservation, String reference) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM payos_webhook_events e JOIN payos_payment_links l ON l.order_code=e.order_code
                    JOIN payments p ON p.id=l.payment_id
                    WHERE e.reservation_id=? AND p.provider_ref=? AND e.outcome='REVIEW_REQUIRED' AND e.resolved_at IS NULL)
                """, Boolean.class, reservation, reference));
    }

    public boolean hasPendingReview(UUID reservation) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM payos_webhook_events WHERE reservation_id=? AND outcome='REVIEW_REQUIRED' AND resolved_at IS NULL)",
                Boolean.class, reservation));
    }

    public List<Review> reviewQueue() {
        return jdbc.query("SELECT * FROM payos_webhook_events WHERE outcome='REVIEW_REQUIRED' AND resolved_at IS NULL ORDER BY received_at DESC LIMIT 100",
                (r, n) -> new Review(r.getObject("id", UUID.class), r.getObject("reservation_id", UUID.class),
                        r.getLong("order_code"), r.getString("reference"), r.getLong("amount"),
                        r.getString("reason"), r.getTimestamp("received_at").toInstant()));
    }

    public long pendingReviewCount() {
        return jdbc.queryForObject("SELECT count(*) FROM payos_webhook_events WHERE outcome='REVIEW_REQUIRED' AND resolved_at IS NULL", Long.class);
    }

    public boolean closeReview(UUID id, UUID actor, String note) {
        boolean pending = Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM payos_webhook_events
                    WHERE id=? AND outcome='REVIEW_REQUIRED' AND resolved_at IS NULL)
                """, Boolean.class, id));
        if (pending) {
            // No allocation/refund evidence contract exists for this endpoint yet.
            throw new com.yieldengine.exception.BusinessConflictException(
                    "Khoản tiền chưa có chứng từ xử lý tài chính; ghi chú không đủ để đóng đối soát.");
        }
        return false;
    }

    public record Link(long orderCode, UUID paymentId, UUID reservationId, String reference, String channel,
                       long amount, String description, String returnUrl, String cancelUrl, Instant expiresAt,
                       String linkId, String account, String checkoutUrl, String state, String appliedReference, Instant createdAt,
                       UUID debtTenantId, String qrCode) {}
    public record Event(UUID id, String digest, String outcome) {}
    public record Review(UUID id, UUID reservationId, long orderCode, String reference, long amount, String reason, Instant receivedAt) {}
}
