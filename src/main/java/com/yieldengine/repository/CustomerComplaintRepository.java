package com.yieldengine.repository;

import com.yieldengine.id.UuidV7;

import com.yieldengine.record.complaint.ComplaintRecords.*;
import com.yieldengine.record.pagination.PageResponse;
import com.yieldengine.record.pagination.PageWindow;
import com.yieldengine.repository.pagination.JdbcPageReader;
import com.yieldengine.repository.pagination.PageFilters;
import com.yieldengine.repository.pagination.PageSql;

import lombok.RequiredArgsConstructor;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.*;

@Repository
@RequiredArgsConstructor
public class CustomerComplaintRepository {
    private final JdbcTemplate jdbc;
    private static final String SELECT =
            """
SELECT c.*,t.name AS venue_name,g.name AS group_name,r.refund_amount AS existing_due,
  COALESCE((SELECT sum(p.amount) FROM payments p WHERE p.booking_id=r.booking_id AND p.tenant_id=r.tenant_id
    AND p.status='SUCCESS' AND p.gateway_verified_at IS NOT NULL AND p.payment_type IN ('DEPOSIT','BALANCE','FULL_SETTLEMENT')),0) AS paid,
  COALESCE((SELECT sum(le.amount) FROM ledger_entries le
    JOIN payment_confirmation_facts p ON p.id=le.payment_id AND p.tenant_id=le.tenant_id
    WHERE le.reservation_id=r.id AND le.tenant_id=r.tenant_id
      AND le.account_code='CUSTOMER_REFUND_PAYABLE' AND le.direction='DEBIT'
      AND p.status='SUCCESS' AND p.payment_type='REFUND' AND p.financially_confirmed_at IS NOT NULL),0) AS refunded
FROM customer_complaints c JOIN reservations r ON r.id=c.reservation_id AND r.slot_start=c.slot_start
JOIN tenants t ON t.id=c.tenant_id JOIN resource_groups g ON g.id=r.group_id
""";

    public Optional<ComplaintCase> find(UUID id) {
        return jdbc.query(SELECT + " WHERE c.id=?", this::map, id).stream().findFirst();
    }

    public Optional<UUID> findByReservation(UUID id) {
        return jdbc
                .queryForList(
                        "SELECT id FROM customer_complaints WHERE reservation_id=?", UUID.class, id)
                .stream()
                .findFirst();
    }

    public List<ComplaintCase> mine(UUID user, UUID reservationId) {
        if (reservationId != null)
            return jdbc.query(
                    SELECT + " WHERE c.opened_by=? AND c.reservation_id=?",
                    this::map,
                    user,
                    reservationId);
        return jdbc.query(
                SELECT + " WHERE c.opened_by=? ORDER BY c.created_at DESC,c.id LIMIT 200",
                this::map,
                user);
    }

    public List<ComplaintCase> queue(String status, int page) {
        var query = queueQuery(status, null);
        var args = new ArrayList<Object>(query.arguments());
        args.add(50);
        args.add(Math.multiplyExact(page, 50));
        return jdbc.query(query.ordered() + " LIMIT ? OFFSET ?", this::map, args.toArray());
    }

    private static final String EFFECTIVE_STATUS =
            """
            (CASE WHEN c.status='REFUND_APPROVED' AND EXISTS(SELECT 1 FROM payments obligation
                WHERE obligation.id=c.refund_obligation_id AND obligation.status='REFUNDED')
                THEN 'REFUNDED' ELSE c.status END)
            """;

    private PageSql queueQuery(String status, String q) {
        return new PageFilters()
                .status(EFFECTIVE_STATUS, status)
                .search(q, "c.id::text", "c.subject", "c.description", "t.name")
                .apply(SELECT + " WHERE 1=1", "c.created_at ASC,c.id ASC");
    }

    public PageResponse<ComplaintCase> queuePage(String status, String q, PageWindow window) {
        return new JdbcPageReader(jdbc).read(queueQuery(status, q), window, this::map);
    }

    public PageResponse<ComplaintCase> minePage(UUID user, UUID reservation, PageWindow window) {
        var query =
                new PageFilters()
                        .equal("c.opened_by", user)
                        .equal("c.reservation_id", reservation)
                        .apply(SELECT + " WHERE 1=1", "c.created_at DESC,c.id DESC");
        return new JdbcPageReader(jdbc).read(query, window, this::map);
    }

    public void lock(UUID id) {
        jdbc.queryForObject(
                "SELECT id FROM customer_complaints WHERE id=? FOR UPDATE", UUID.class, id);
    }

    public void holdSettlement(UUID reservation, UUID tenant, UUID owner, String reason) {
        jdbc.update(
                """
                INSERT INTO rental_settlement_disputes(reservation_id,tenant_id,opened_by,reason)
                VALUES(?,?,?,?) ON CONFLICT(reservation_id) DO UPDATE
                SET reason=excluded.reason,resolved_at=NULL,resolved_by=NULL,resolution=NULL
                """,
                reservation,
                tenant,
                owner,
                reason);
    }

    public boolean hasPendingPartnerPayout(UUID tenant) {
        return Boolean.TRUE.equals(
                jdbc.queryForObject(
                        """
SELECT EXISTS(SELECT 1 FROM partner_payout_requests WHERE tenant_id=? AND status='PENDING')
""",
                        Boolean.class,
                        tenant));
    }

    public long settlementCreditBalance(UUID reservation, UUID tenant, String account) {
        return Math.max(
                0,
                jdbc.queryForObject(
                        """
SELECT COALESCE(sum(CASE WHEN direction='CREDIT' THEN amount ELSE -amount END),0)
FROM ledger_entries WHERE reservation_id=? AND tenant_id=? AND account_code=?
""",
                        Long.class,
                        reservation,
                        tenant,
                        account));
    }

    public boolean isOwner(UUID id, UUID owner) {
        return Boolean.TRUE.equals(
                jdbc.queryForObject(
                        "SELECT EXISTS(SELECT 1 FROM customer_complaints WHERE id=? AND"
                                + " opened_by=?)",
                        Boolean.class,
                        id,
                        owner));
    }

    public void create(
            UUID id, UUID tenant, UUID owner, java.time.Instant slot, CreateComplaint r) {
        jdbc.update(
                """
INSERT INTO customer_complaints(id,reservation_id,slot_start,tenant_id,opened_by,category,subject,description,
    requested_amount,bank_code,recipient_account,recipient_name) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)
""",
                id,
                r.reservationId(),
                java.sql.Timestamp.from(slot),
                tenant,
                owner,
                r.category(),
                r.subject().strip(),
                r.description().strip(),
                r.amountVnd(),
                value(r.bankCode()).toUpperCase(Locale.ROOT),
                value(r.recipientAccount()),
                value(r.recipientName()));
    }

    private static String value(String s) {
        return s == null ? "" : s.strip();
    }

    public void update(UUID id, String status, long amount, UUID obligation) {
        jdbc.update(
                "UPDATE customer_complaints SET"
                    + " status=?,approved_amount=?,refund_obligation_id=?,version=version+1,updated_at=clock_timestamp()"
                    + " WHERE id=?",
                status,
                amount,
                obligation,
                id);
    }

    public void event(UUID id, UUID actor, String role, String action, String message) {
        jdbc.update(
                "INSERT INTO"
                    + " customer_complaint_events(id,complaint_id,actor_id,actor_role,action,message)"
                    + " VALUES(?,?,?,?,?,?)",
                UuidV7.next(),
                id,
                actor,
                role,
                action,
                message.strip());
    }

    public List<ComplaintEvent> events(UUID id) {
        return jdbc.query(
                "SELECT * FROM customer_complaint_events WHERE complaint_id=? ORDER BY"
                        + " created_at,id",
                (r, n) ->
                        new ComplaintEvent(
                                r.getObject("id", UUID.class),
                                r.getString("actor_role"),
                                r.getString("action"),
                                r.getString("message"),
                                r.getTimestamp("created_at").toInstant()),
                id);
    }

    public List<Evidence> evidence(UUID id) {
        return jdbc.query(
                "SELECT id,filename,content_type,octet_length(content) AS size,sha256,created_at"
                        + " FROM customer_complaint_evidence WHERE complaint_id=? ORDER BY"
                        + " created_at,id",
                (r, n) ->
                        new Evidence(
                                r.getObject("id", UUID.class),
                                r.getString("filename"),
                                r.getString("content_type"),
                                r.getLong("size"),
                                r.getString("sha256"),
                                r.getTimestamp("created_at").toInstant()),
                id);
    }

    public void evidence(
            UUID id, UUID actor, String filename, String type, byte[] bytes, String sha) {
        jdbc.update(
                "INSERT INTO"
                    + " customer_complaint_evidence(id,complaint_id,uploaded_by,filename,content_type,content,sha256)"
                    + " VALUES(?,?,?,?,?,?,?)",
                UuidV7.next(),
                id,
                actor,
                filename,
                type,
                bytes,
                sha);
    }

    public Optional<EvidenceContent> content(UUID id, UUID evidenceId) {
        return jdbc
                .query(
                        "SELECT filename,content_type,content FROM customer_complaint_evidence"
                                + " WHERE complaint_id=? AND id=?",
                        (r, n) ->
                                new EvidenceContent(r.getString(1), r.getString(2), r.getBytes(3)),
                        id,
                        evidenceId)
                .stream()
                .findFirst();
    }

    private ComplaintCase map(ResultSet r, int row) throws SQLException {
        String status = r.getString("status");
        if ("REFUND_APPROVED".equals(status)
                && r.getLong("refunded") >= r.getLong("approved_amount")) status = "REFUNDED";
        return new ComplaintCase(
                r.getObject("id", UUID.class),
                r.getObject("reservation_id", UUID.class),
                r.getObject("tenant_id", UUID.class),
                r.getString("venue_name"),
                r.getString("group_name"),
                r.getTimestamp("slot_start").toInstant(),
                status,
                r.getString("category"),
                r.getString("subject"),
                r.getString("description"),
                r.getLong("requested_amount"),
                r.getLong("approved_amount"),
                r.getLong("paid"),
                r.getLong("refunded"),
                Math.max(r.getLong("existing_due"), r.getLong("refunded")),
                r.getObject("refund_obligation_id", UUID.class),
                r.getString("bank_code"),
                r.getString("recipient_account"),
                r.getString("recipient_name"),
                r.getTimestamp("created_at").toInstant(),
                r.getTimestamp("updated_at").toInstant(),
                r.getInt("version"));
    }
}
