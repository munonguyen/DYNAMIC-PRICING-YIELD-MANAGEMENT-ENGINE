package com.yieldengine.repository;

import com.yieldengine.record.pagination.PageResponse;
import com.yieldengine.record.pagination.PageWindow;
import com.yieldengine.record.refund.RefundRecords.*;
import com.yieldengine.repository.pagination.JdbcPageReader;
import com.yieldengine.repository.pagination.PageFilters;
import com.yieldengine.repository.pagination.PageSql;

import lombok.RequiredArgsConstructor;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

@Repository
@RequiredArgsConstructor
public class CustomerRefundRepository {
    private final JdbcTemplate jdbc;
    private static final String OBLIGATIONS =
            """
FROM payments p JOIN reservations r ON r.booking_id=p.booking_id AND r.tenant_id=p.tenant_id
    AND (p.provider_ref='REFUND_' || r.id::text OR EXISTS(
        SELECT 1 FROM payment_collection_receipts cr WHERE cr.refund_obligation_id=p.id AND cr.reservation_id=r.id))
WHERE p.provider='PLATFORM_REFUND' AND p.payment_type='REFUND'
""";

    public Optional<UUID> reservationFor(UUID obligationId) {
        return jdbc
                .query(
                        "SELECT r.id " + OBLIGATIONS + " AND p.id=?",
                        (rs, row) -> rs.getObject(1, UUID.class),
                        obligationId)
                .stream()
                .findFirst();
    }

    private PageSql obligations(UUID tenantId, boolean pendingOnly, String q) {
        String select =
                """
SELECT p.id,r.id AS reservation_id,p.tenant_id,p.amount,p.status,p.created_at,
    CASE WHEN EXISTS(SELECT 1 FROM payment_collection_receipts cr WHERE cr.refund_obligation_id=p.id)
    THEN COALESCE((SELECT sum(rr.amount) FROM customer_refund_receipts rr WHERE rr.obligation_id=p.id),0)
    ELSE p.amount - LEAST(p.amount,GREATEST(0,COALESCE((
        SELECT sum(CASE WHEN le.direction='CREDIT' THEN le.amount ELSE -le.amount END)
        FROM ledger_entries le WHERE le.reservation_id=r.id AND le.account_code='CUSTOMER_REFUND_PAYABLE'
    ),0))) END AS recorded
"""
                        + OBLIGATIONS;
        var filter = new PageFilters().equal("p.tenant_id", tenantId);
        if (pendingOnly) filter.equal("p.status", "PENDING");
        filter.search(q, "p.id::text", "r.id::text");
        return filter.apply(select, "p.created_at ASC,p.id ASC");
    }

    private RefundObligation obligation(ResultSet rs, int row) throws SQLException {
        return new RefundObligation(
                rs.getObject("id", UUID.class),
                rs.getObject("reservation_id", UUID.class),
                rs.getObject("tenant_id", UUID.class),
                rs.getLong("amount"),
                rs.getLong("recorded"),
                Math.max(0, rs.getLong("amount") - rs.getLong("recorded")),
                rs.getString("status"),
                rs.getTimestamp("created_at").toInstant());
    }

    public List<RefundObligation> list(UUID tenantId, boolean pendingOnly, int limit, int offset) {
        var query = obligations(tenantId, pendingOnly, null);
        var args = new ArrayList<Object>(query.arguments());
        args.add(limit);
        args.add(offset);
        return jdbc.query(query.ordered() + " LIMIT ? OFFSET ?", this::obligation, args.toArray());
    }

    public PageResponse<RefundObligation> page(
            UUID tenantId, boolean pendingOnly, String q, PageWindow window) {
        return new JdbcPageReader(jdbc)
                .read(obligations(tenantId, pendingOnly, q), window, this::obligation);
    }

    public long outstanding(UUID reservationId) {
        return jdbc.queryForObject(
                """
SELECT COALESCE(sum(CASE WHEN direction='CREDIT' THEN amount ELSE -amount END),0)
FROM ledger_entries WHERE reservation_id=? AND account_code='CUSTOMER_REFUND_PAYABLE'
""",
                Long.class,
                reservationId);
    }

    public Optional<Map<String,Object>> sagaCollection(UUID obligationId) {
        return jdbc.queryForList("SELECT * FROM payment_collection_receipts WHERE refund_obligation_id=?",obligationId).stream().findFirst();
    }

    public long paidForObligation(UUID id) {
        return jdbc.queryForObject("SELECT COALESCE(sum(amount),0) FROM customer_refund_receipts WHERE obligation_id=?",Long.class,id);
    }

    public void refreshSagaRefund(long order) {
        jdbc.update("""
                UPDATE payment_sagas s SET state=CASE WHEN EXISTS(
                    SELECT 1 FROM payment_collection_receipts cr JOIN payments p ON p.id=cr.refund_obligation_id
                    WHERE cr.order_code=s.order_code AND p.status='PENDING') THEN 'REFUND_PENDING' ELSE 'REFUNDED' END,
                    version=version+1,updated_at=clock_timestamp() WHERE order_code=?
                """,order);
        jdbc.update("""
                UPDATE payos_webhook_events e SET resolved_at=clock_timestamp(),resolution_note='Evidence-based refund completed'
                FROM payment_collection_receipts cr JOIN payments p ON p.id=cr.refund_obligation_id
                WHERE e.id=cr.inbox_id AND cr.order_code=? AND p.status='REFUNDED' AND e.resolved_at IS NULL
                """,order);
    }

    public boolean hasApprovedComplaint(UUID obligationId) {
        return Boolean.TRUE.equals(
                jdbc.queryForObject(
                        "SELECT EXISTS(SELECT 1 FROM customer_complaints WHERE"
                                + " refund_obligation_id=? AND status='REFUND_APPROVED')",
                        Boolean.class,
                        obligationId));
    }

    public boolean matchesApprovedRecipient(
            UUID obligationId, String bank, String account, String name) {
        return Boolean.TRUE.equals(
                jdbc.queryForObject(
                        """
SELECT NOT EXISTS(SELECT 1 FROM customer_complaints WHERE refund_obligation_id=? AND status='REFUND_APPROVED'
  AND (upper(bank_code)<>? OR recipient_account<>? OR upper(recipient_name)<>upper(?)))
""",
                        Boolean.class,
                        obligationId,
                        bank,
                        account,
                        name));
    }

    public void noteComplaintReceipt(UUID obligationId, UUID actor, long amount) {
        jdbc.update(
                """
INSERT INTO customer_complaint_events(id,complaint_id,actor_id,actor_role,action,message)
SELECT arenapulse_uuid_v7(),id,?,'ACCOUNTANT','BANK_REFUND_RECORDED',?
FROM customer_complaints WHERE refund_obligation_id=? AND status='REFUND_APPROVED'
""",
                actor,
                "Bank refund reconciled: " + amount + " VND",
                obligationId);
        jdbc.update(
                "UPDATE customer_complaints SET updated_at=clock_timestamp(),version=version+1"
                        + " WHERE refund_obligation_id=? AND status='REFUND_APPROVED'",
                obligationId);
    }

    public RefundProgress progress(UUID reservationId) {
        return jdbc.queryForObject(
                """
SELECT COALESCE(sum(le.amount),0) AS paid, max(p.financially_confirmed_at) AS last_at
FROM ledger_entries le JOIN payment_confirmation_facts p ON p.id=le.payment_id AND p.tenant_id=le.tenant_id
WHERE le.reservation_id=? AND le.account_code='CUSTOMER_REFUND_PAYABLE' AND le.direction='DEBIT'
    AND p.payment_type='REFUND' AND p.status='SUCCESS' AND p.financially_confirmed_at IS NOT NULL
""",
                (rs, row) ->
                        new RefundProgress(
                                rs.getLong("paid"),
                                rs.getTimestamp("last_at") == null
                                        ? null
                                        : rs.getTimestamp("last_at").toInstant()),
                reservationId);
    }

    public record RefundProgress(long paid, Instant confirmedAt) {}

    public Optional<BankRefundReceipt> byBankReference(String bank, String reference) {
        return jdbc
                .query(
                        "SELECT * FROM customer_refund_receipts WHERE bank_code=? AND"
                                + " transfer_reference=?",
                        this::receipt,
                        bank,
                        reference)
                .stream()
                .findFirst();
    }

    public List<BankRefundReceipt> receipts(UUID obligationId) {
        return jdbc.query(
                "SELECT * FROM customer_refund_receipts WHERE obligation_id=? ORDER BY"
                        + " reconciled_at,id",
                this::receipt,
                obligationId);
    }

    public BankRefundReceipt insert(
            UUID receiptId,
            UUID obligationId,
            UUID paymentId,
            UUID reservationId,
            Instant slotStart,
            UUID tenantId,
            UUID actorId,
            RecordBankRefund request) {
        return jdbc.queryForObject(
                """
INSERT INTO customer_refund_receipts(id,obligation_id,payment_id,reservation_id,slot_start,tenant_id,
    amount,bank_code,transfer_reference,recipient_account,recipient_name,evidence_reference,evidence_sha256,
    transferred_at,reconciled_by,reconciliation_note)
VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *
""",
                this::receipt,
                receiptId,
                obligationId,
                paymentId,
                reservationId,
                Timestamp.from(slotStart),
                tenantId,
                request.amountVnd(),
                request.bankCode(),
                request.transferReference(),
                request.recipientAccount(),
                request.recipientName(),
                request.evidenceReference(),
                request.evidenceSha256(),
                Timestamp.from(request.transferredAt()),
                actorId,
                request.reconciliationNote());
    }

    private BankRefundReceipt receipt(ResultSet rs, int row) throws SQLException {
        return new BankRefundReceipt(
                rs.getObject("id", UUID.class),
                rs.getObject("obligation_id", UUID.class),
                rs.getObject("payment_id", UUID.class),
                rs.getObject("reservation_id", UUID.class),
                rs.getObject("tenant_id", UUID.class),
                rs.getLong("amount"),
                rs.getString("bank_code"),
                rs.getString("transfer_reference"),
                rs.getString("recipient_account"),
                rs.getString("recipient_name"),
                rs.getString("evidence_reference"),
                rs.getString("evidence_sha256"),
                rs.getTimestamp("transferred_at").toInstant(),
                rs.getObject("reconciled_by", UUID.class),
                rs.getTimestamp("reconciled_at").toInstant(),
                rs.getString("reconciliation_note"),
                "ACCOUNTANT_BANK_RECONCILIATION");
    }
}
