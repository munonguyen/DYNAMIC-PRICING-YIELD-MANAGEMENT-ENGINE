package com.yieldengine.repository;

import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.finance.PartnerPayoutReceiptResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class PartnerSettlementRepository {
    private final JdbcTemplate jdbc;

    public record Balance(long held, long reserved, long available, long debt, long net) {}
    public record SettlementDisputeRow(UUID reservationId, UUID tenantId, String reason, Instant openedAt) {}
    public record MissingReceiptRow(UUID reservationId, UUID userId, UUID tenantId) {}
    public record RecordedPayout(PartnerPayoutReceiptResponse receipt, UUID requestId, String note) {}

    public Optional<RecordedPayout> findRecordedPayout(UUID tenant, String idempotencyKey) {
        return jdbc.query("""
                SELECT s.journal_id,s.tenant_id,t.name,s.disbursed_amount,s.bank_transfer_ref,
                       s.period_label,s.disbursed_at,s.remaining_after_snapshot,s.note,
                       (SELECT p.id FROM partner_payout_requests p
                        WHERE p.settlement_id=s.id AND p.tenant_id=s.tenant_id LIMIT 1) AS request_id
                FROM partner_settlements s JOIN ledger_journals j ON j.id=s.journal_id
                JOIN tenants t ON t.id=s.tenant_id
                WHERE s.tenant_id=? AND j.idempotency_key=?
                """, (r, i) -> new RecordedPayout(new PartnerPayoutReceiptResponse(
                        r.getObject("journal_id", UUID.class), r.getObject("tenant_id", UUID.class),
                        r.getString("name"), r.getLong("disbursed_amount"), r.getString("bank_transfer_ref"),
                        r.getString("period_label"), r.getTimestamp("disbursed_at").toInstant(),
                        r.getLong("remaining_after_snapshot")), r.getObject("request_id", UUID.class),
                        r.getString("note")), tenant, idempotencyKey).stream().findFirst();
    }

    public boolean hasPayoutJournal(UUID tenant, String idempotencyKey) {
        return Boolean.TRUE.equals(jdbc.queryForObject(
                "SELECT EXISTS(SELECT 1 FROM ledger_journals WHERE tenant_id=? AND idempotency_key=?)",
                Boolean.class, tenant, idempotencyKey));
    }

    /** Single-tenant settlement snapshot with tenant_id pushed directly into ledger & payout scans. */
    public Balance balance(UUID tenant) {
        return jdbc.queryForObject("""
                WITH ledger_totals AS (
                    SELECT COALESCE(SUM(CASE WHEN held THEN 0 WHEN direction='DEBIT' THEN -amount ELSE amount END), 0)::bigint AS net,
                           COALESCE(SUM(CASE WHEN held THEN CASE WHEN direction='DEBIT' THEN -amount ELSE amount END ELSE 0 END), 0)::bigint AS held
                    FROM (
                        SELECT e.amount, e.direction,
                               ((e.direction='CREDIT' OR j.idempotency_key LIKE 'COMPLAINT_APPROVAL:%') AND
                                (d.reservation_id IS NOT NULL OR
                                 (jsonb_exists(r.policy_snapshot, 'rentalCommissionPct') AND
                                  COALESCE(r.no_show_marked_at, r.cancelled_at, GREATEST(r.checked_in_at, r.slot_end), r.slot_start)
                                     + INTERVAL '24 hours' > now()))) AS held
                        FROM ledger_entries e
                        JOIN ledger_journals j ON j.id=e.journal_id
                        LEFT JOIN reservations r ON r.id=e.reservation_id AND r.tenant_id=e.tenant_id
                        LEFT JOIN rental_settlement_disputes d ON d.reservation_id=r.id AND d.resolved_at IS NULL
                        WHERE e.account_code='VENUE_PAYABLE' AND e.tenant_id=?
                    ) movements
                ), requested_totals AS (
                    SELECT COALESCE(SUM(requested_amount), 0)::bigint AS reserved
                    FROM partner_payout_requests
                    WHERE tenant_id=? AND status='PENDING'
                )
                SELECT lt.held,
                       rt.reserved,
                       GREATEST(0, lt.net - rt.reserved)::bigint AS available,
                       GREATEST(0, -lt.net)::bigint AS debt,
                       lt.net
                FROM tenants t
                CROSS JOIN ledger_totals lt
                CROSS JOIN requested_totals rt
                WHERE t.id=?
                """,
                (r, i) -> new Balance(r.getLong("held"), r.getLong("reserved"), r.getLong("available"),
                        r.getLong("debt"), r.getLong("net")), tenant, tenant, tenant);
    }

    public void lockTenant(UUID tenant) {
        jdbc.query("SELECT id FROM tenants WHERE id=? FOR UPDATE", (r, i) -> r.getObject(1, UUID.class), tenant)
                .stream().findFirst().orElseThrow(() ->
                        new com.yieldengine.exception.ResourceNotFoundException("Partner tenant not found."));
    }

    public void requireVerifiedBankAndLock(UUID tenant) {
        boolean verified = jdbc.query("""
                SELECT bank_verified AND NULLIF(trim(bank_account_number),'') IS NOT NULL
                       AND NULLIF(trim(bank_code),'') IS NOT NULL AND NULLIF(trim(bank_account_holder),'') IS NOT NULL
                FROM tenants WHERE id=? FOR UPDATE
                """, (rs, row) -> rs.getBoolean(1), tenant).stream().findFirst()
                .orElseThrow(() -> new com.yieldengine.exception.ResourceNotFoundException("Partner tenant not found."));
        if (!verified) throw new BusinessConflictException(Messages.get("settlement.bank_verification_required"));
    }

    public void requireNoOtherDirectBooking(UUID owner) {
        jdbc.query("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", rs -> null, "direct-customer:" + owner);
        boolean occupied = Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM reservations WHERE user_id=? AND status='CONFIRMED'
                    AND policy_snapshot->>'payAtVenue'='true' AND slot_end>now())
                """, Boolean.class, owner));
        if (occupied) throw new BusinessConflictException(Messages.get("settlement.active_direct_booking_exists"));
    }

    public void requireCapacityForDirectBooking(UUID tenant, long fee) {
        String entity = jdbc.queryForObject("SELECT COALESCE(NULLIF(trim(tax_code),''), id::text) FROM tenants WHERE id=?",
                String.class, tenant);
        jdbc.query("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", rs -> null, "commission:" + entity);
        Long exposure = jdbc.queryForObject("""
                WITH venues AS (SELECT id FROM tenants WHERE COALESCE(NULLIF(trim(tax_code),''),id::text)=?)
                SELECT (SELECT COALESCE(sum(debt),0) FROM partner_settlement_balances WHERE tenant_id IN (SELECT id FROM venues))
                     + (SELECT COALESCE(sum(round(locked_price * (policy_snapshot->>'rentalCommissionPct')::numeric / 100)),0)
                        FROM reservations WHERE tenant_id IN (SELECT id FROM venues) AND deposit_amount=0
                        AND status='CONFIRMED' AND COALESCE(policy_snapshot->>'balancePaymentMode','AT_VENUE') NOT IN ('ONLINE_REQUIRED','FULL_PREPAY')
                        AND policy_snapshot->>'rentalCommissionPct' IS NOT NULL)
                """, Long.class, entity);
        if (exposure + fee > 500_000L) throw new BusinessConflictException(
                Messages.get("settlement.direct_booking_capacity_exceeded"));
    }

    public void recordCounterReceipt(UUID reservation, UUID tenant, long amount, UUID actor) {
        jdbc.update("INSERT INTO counter_rental_receipts(reservation_id,tenant_id,amount,received_by) VALUES (?,?,?,?)",
                reservation, tenant, amount, actor);
    }

    public boolean openSettlementDispute(UUID reservationId, UUID ownerId, String reason) {
        int rows = jdbc.update("""
                INSERT INTO rental_settlement_disputes(reservation_id,tenant_id,opened_by,reason)
                SELECT id,tenant_id,user_id,? FROM reservations WHERE id=? AND user_id=?
                  AND policy_snapshot->>'rentalCommissionPct' IS NOT NULL AND (
                  (status IN ('COMPLETED','NO_SHOW','CANCELLED')
                  AND COALESCE(no_show_marked_at,cancelled_at,GREATEST(checked_in_at,slot_end),slot_start)+INTERVAL '24 hours' > clock_timestamp())
                  OR (status='CONFIRMED' AND EXISTS (SELECT 1 FROM direct_booking_followups f WHERE f.reservation_id=reservations.id)))
                ON CONFLICT DO NOTHING
                """, reason, reservationId, ownerId);
        return rows > 0;
    }

    public List<SettlementDisputeRow> findPendingDisputes() {
        return jdbc.query("""
                SELECT reservation_id,tenant_id,reason,opened_at FROM rental_settlement_disputes
                WHERE resolved_at IS NULL
                  AND NOT EXISTS(SELECT 1 FROM customer_complaints c WHERE c.reservation_id=rental_settlement_disputes.reservation_id)
                ORDER BY opened_at LIMIT 100
                """, (r, i) -> new SettlementDisputeRow(
                r.getObject(1, UUID.class),
                r.getObject(2, UUID.class),
                r.getString(3),
                r.getTimestamp(4).toInstant()));
    }

    public boolean resolveSettlementDispute(UUID reservationId, UUID accountantId, String decision) {
        int rows = jdbc.update("""
                UPDATE rental_settlement_disputes SET resolved_at=now(),resolved_by=?,resolution=?
                WHERE reservation_id=? AND resolved_at IS NULL
                """, accountantId, decision, reservationId);
        return rows == 1;
    }

    public List<MissingReceiptRow> claimUnclosedDirectBookings() {
        var late = jdbc.query("""
                SELECT r.id,r.user_id,r.tenant_id FROM reservations r
                JOIN resource_groups g ON g.id=r.group_id
                WHERE r.status='CONFIRMED' AND r.policy_snapshot->>'payAtVenue'='true'
                  AND r.slot_end + make_interval(mins => COALESCE(g.noshow_grace_minutes,15)) < now()
                  AND NOT EXISTS (SELECT 1 FROM direct_booking_followups f WHERE f.reservation_id=r.id)
                ORDER BY r.slot_end,r.id LIMIT 100 FOR UPDATE OF r SKIP LOCKED
                """, (row, i) -> new MissingReceiptRow(
                row.getObject(1, UUID.class),
                row.getObject(2, UUID.class),
                row.getObject(3, UUID.class)));
        for (var rental : late) {
            jdbc.update("INSERT INTO direct_booking_followups(reservation_id) VALUES (?)", rental.reservationId());
        }
        return late;
    }

    public List<UUID> findActiveManagerIds(UUID tenantId) {
        return jdbc.queryForList("""
                SELECT DISTINCT ur.user_id FROM user_roles ur JOIN roles r ON r.id=ur.role_id
                WHERE ur.tenant_id=? AND r.code='MANAGER' AND ur.revoked_at IS NULL
                """, UUID.class, tenantId);
    }

    public List<UUID> findTenantsWithAvailableBalance() {
        return jdbc.queryForList(
                "SELECT tenant_id FROM partner_settlement_balances WHERE available>=1000 ORDER BY tenant_id",
                UUID.class);
    }

    public void queueWeeklyPayout(UUID tenantId) {
        lockTenant(tenantId);
        jdbc.update("""
                INSERT INTO partner_payout_requests(id,request_code,tenant_id,requested_by,requested_amount,note,status,payout_week)
                SELECT arenapulse_uuid_v7(), 'WK-' || substr(gen_random_uuid()::text,1,32),t.id,m.user_id,
                       b.available,?,'PENDING',date_trunc('week',now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
                FROM tenants t JOIN partner_settlement_balances b ON b.tenant_id=t.id
                JOIN LATERAL (SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id=ur.role_id
                    WHERE ur.tenant_id=t.id AND ur.revoked_at IS NULL AND r.code='MANAGER' ORDER BY ur.user_id LIMIT 1) m ON true
                WHERE t.id=? AND t.bank_verified AND t.bank_account_number IS NOT NULL AND b.available>=1000
                ON CONFLICT (tenant_id,payout_week) WHERE payout_week IS NOT NULL DO NOTHING
                """, Messages.get("settlement.weekly_payout_note"), tenantId);
    }

    public UUID rejectPending(UUID id) {
        var tenants = jdbc.queryForList("""
                UPDATE partner_payout_requests SET status='REJECTED',resolved_at=clock_timestamp()
                WHERE id=? AND status='PENDING' RETURNING tenant_id
                """, UUID.class, id);
        if (tenants.isEmpty()) throw new BusinessConflictException(Messages.get("settlement.payout_not_pending"));
        return tenants.get(0);
    }

    public long reservedFor(UUID tenant, UUID requestId, long amount) {
        if (requestId == null) return 0;
        var amounts = jdbc.queryForList("""
                SELECT requested_amount FROM partner_payout_requests
                WHERE tenant_id=? AND id=? AND status='PENDING'
                  AND (bank_account_at_request IS NULL OR EXISTS (SELECT 1 FROM tenants t WHERE t.id=tenant_id
                    AND t.bank_account_number=bank_account_at_request AND t.bank_code=bank_code_at_request))
                FOR UPDATE
                """, Long.class, tenant, requestId);
        if (amounts.size()!=1 || amounts.get(0)!=amount)
            throw new BusinessConflictException(Messages.get("settlement.payout_changed_or_mismatch"));
        return amount;
    }
}
