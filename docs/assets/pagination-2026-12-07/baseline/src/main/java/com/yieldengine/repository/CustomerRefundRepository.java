package com.yieldengine.repository;

import com.yieldengine.record.refund.RefundRecords.*;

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
    AND p.provider_ref='REFUND_' || r.id::text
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

    public List<RefundObligation> list(UUID tenantId, boolean pendingOnly, int limit, int offset) {
        String sql =
                """
SELECT p.id,r.id AS reservation_id,p.tenant_id,p.amount,p.status,p.created_at,
    p.amount - LEAST(p.amount,GREATEST(0,COALESCE((
        SELECT sum(CASE WHEN le.direction='CREDIT' THEN le.amount ELSE -le.amount END)
        FROM ledger_entries le WHERE le.reservation_id=r.id AND le.account_code='CUSTOMER_REFUND_PAYABLE'
    ),0))) AS recorded
"""
                        + OBLIGATIONS;
        List<Object> args = new ArrayList<>();
        if (tenantId != null) {
            sql += " AND p.tenant_id=?";
            args.add(tenantId);
        }
        if (pendingOnly) sql += " AND p.status='PENDING'";
        sql += " ORDER BY p.created_at,p.id LIMIT ? OFFSET ?";
        args.add(limit);
        args.add(offset);
        return jdbc.query(
                sql,
                (rs, row) ->
                        new RefundObligation(
                                rs.getObject("id", UUID.class),
                                rs.getObject("reservation_id", UUID.class),
                                rs.getObject("tenant_id", UUID.class),
                                rs.getLong("amount"),
                                rs.getLong("recorded"),
                                Math.max(0, rs.getLong("amount") - rs.getLong("recorded")),
                                rs.getString("status"),
                                rs.getTimestamp("created_at").toInstant()),
                args.toArray());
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
SELECT gen_random_uuid(),id,?,'ACCOUNTANT','BANK_REFUND_RECORDED',?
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
