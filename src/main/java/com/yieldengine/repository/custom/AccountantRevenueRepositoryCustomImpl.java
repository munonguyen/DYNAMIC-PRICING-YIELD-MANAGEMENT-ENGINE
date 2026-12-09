package com.yieldengine.repository.custom;

import lombok.RequiredArgsConstructor;
import com.yieldengine.record.finance.CommissionAuditResponse;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

@Repository
@RequiredArgsConstructor
public class AccountantRevenueRepositoryCustomImpl implements AccountantRevenueRepositoryCustom {

    private final JdbcTemplate jdbcTemplate;

    @Override
    public List<DailyCashflowRow> findDailyCashflows(UUID tenantId, Instant from, Instant to) {
        // Confirmation time is independent of the reservation's current lifecycle event.
        return jdbcTemplate.query("""
                SELECT to_char(p.financially_confirmed_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day,
                       COALESCE(SUM(p.amount) FILTER (WHERE p.payment_type IN ('DEPOSIT','BALANCE','FULL_SETTLEMENT')),0) AS collected,
                       COALESCE(SUM((SELECT COALESCE(SUM(le.amount),0) FROM ledger_entries le
                           WHERE le.payment_id=p.id AND le.tenant_id=p.tenant_id
                             AND le.account_code='GATEWAY_CLEARING' AND le.direction='CREDIT'))
                           FILTER (WHERE p.payment_type='REFUND'),0) AS refunded
                FROM payment_confirmation_facts p
                WHERE p.status='SUCCESS' AND p.financially_confirmed_at >= ? AND p.financially_confirmed_at <= ?
                  AND p.payment_type IN ('DEPOSIT','BALANCE','FULL_SETTLEMENT','REFUND')
                  AND (CAST(? AS uuid) IS NULL OR p.tenant_id=CAST(? AS uuid))
                GROUP BY day ORDER BY day
                """, (rs, i) -> new DailyCashflowRow(rs.getString("day"), rs.getLong("collected"), rs.getLong("refunded")),
                Timestamp.from(from), Timestamp.from(to), tenantId, tenantId);
    }

    @Override
    public CommissionAuditTotals findCommissionAuditTotals(UUID tenantId, Instant from, Instant to) {
        StringBuilder sql = new StringBuilder("""
                WITH selected_journals AS (
                    SELECT DISTINCT le.journal_id
                    FROM ledger_entries le
                    WHERE le.account_code = 'PLATFORM_COMMISSION_REVENUE'
                      AND le.occurred_at >= ? AND le.occurred_at <= ?
                """);
        List<Object> params = new ArrayList<>();
        params.add(Timestamp.from(from));
        params.add(Timestamp.from(to));
        if (tenantId != null) {
            sql.append(" AND le.tenant_id = ? ");
            params.add(tenantId);
        }
        sql.append("""
                ), commission_totals AS (
                    SELECT COUNT(*) AS entry_count,
                           COUNT(DISTINCT le.journal_id) AS journal_count,
                           COALESCE(SUM(le.amount) FILTER (WHERE le.direction = 'CREDIT'), 0) AS credits,
                           COALESCE(SUM(le.amount) FILTER (WHERE le.direction = 'DEBIT'), 0) AS debits
                    FROM ledger_entries le
                    WHERE le.account_code = 'PLATFORM_COMMISSION_REVENUE'
                      AND le.occurred_at >= ? AND le.occurred_at <= ?
                """);
        params.add(Timestamp.from(from));
        params.add(Timestamp.from(to));
        if (tenantId != null) {
            sql.append(" AND le.tenant_id = ? ");
            params.add(tenantId);
        }
        sql.append("""
                ), journal_balances AS (
                    SELECT lj.id AS journal_id,
                           COALESCE(SUM(le.amount) FILTER (WHERE le.direction = 'DEBIT'), 0) AS debits,
                           COALESCE(SUM(le.amount) FILTER (WHERE le.direction = 'CREDIT'), 0) AS credits
                    FROM selected_journals sj
                    JOIN ledger_journals lj ON lj.id = sj.journal_id
                    JOIN ledger_entries le ON le.journal_id = lj.id
                    GROUP BY lj.id
                )
                SELECT ct.entry_count, ct.journal_count, ct.credits, ct.debits,
                       (SELECT COUNT(*) FROM journal_balances WHERE debits <> credits) AS unbalanced
                FROM commission_totals ct
                """);
        return jdbcTemplate.queryForObject(sql.toString(), (rs, i) -> new CommissionAuditTotals(
                rs.getLong("entry_count"), rs.getLong("journal_count"), rs.getLong("credits"),
                rs.getLong("debits"), rs.getLong("unbalanced")), params.toArray());
    }

    @Override
    public List<CommissionAuditResponse.Entry> findCommissionAuditEntries(
            UUID tenantId, Instant from, Instant to, int limit, int offset) {
        StringBuilder sql = new StringBuilder("""
                SELECT le.id AS ledger_entry_id, le.journal_id, le.reservation_id,
                       r.booking_id, le.tenant_id, lj.event_type, lj.idempotency_key,
                       le.occurred_at, r.slot_start AS service_at, le.direction, le.amount, le.currency,
                       CASE
                         WHEN lj.event_type IN ('CANCELLATION_REFUND', 'DEPOSIT_FORFEITED')
                           AND (r.policy_snapshot ->> 'forfeitCommissionPct') ~ '^[0-9]+(\\.[0-9]+)?$'
                           THEN r.forfeited_amount
                         WHEN (r.policy_snapshot ->> 'rentalCommissionPct') ~ '^[0-9]+(\\.[0-9]+)?$'
                           THEN r.locked_price
                         ELSE NULL
                       END AS commission_basis_amount,
                       CASE
                         WHEN lj.event_type IN ('CANCELLATION_REFUND', 'DEPOSIT_FORFEITED')
                           AND (r.policy_snapshot ->> 'forfeitCommissionPct') ~ '^[0-9]+(\\.[0-9]+)?$'
                           THEN (r.policy_snapshot ->> 'forfeitCommissionPct')::numeric
                         WHEN (r.policy_snapshot ->> 'rentalCommissionPct') ~ '^[0-9]+(\\.[0-9]+)?$'
                           THEN (r.policy_snapshot ->> 'rentalCommissionPct')::numeric
                         ELSE NULL
                       END AS commission_rate_pct,
                       CASE
                         WHEN lj.event_type IN ('CANCELLATION_REFUND', 'DEPOSIT_FORFEITED')
                           AND (r.policy_snapshot ->> 'forfeitCommissionPct') ~ '^[0-9]+(\\.[0-9]+)?$'
                           THEN 'FROZEN_BOOKING_SNAPSHOT'
                         WHEN (r.policy_snapshot ->> 'rentalCommissionPct') ~ '^[0-9]+(\\.[0-9]+)?$'
                           THEN 'FROZEN_BOOKING_SNAPSHOT'
                         ELSE 'LEGACY_JOURNAL_ONLY'
                       END AS commission_snapshot_status
                FROM ledger_entries le
                JOIN ledger_journals lj ON lj.id = le.journal_id
                LEFT JOIN reservations r ON r.id = le.reservation_id
                WHERE le.account_code = 'PLATFORM_COMMISSION_REVENUE'
                  AND le.occurred_at >= ? AND le.occurred_at <= ?
                """);
        List<Object> params = new ArrayList<>();
        params.add(Timestamp.from(from));
        params.add(Timestamp.from(to));
        if (tenantId != null) {
            sql.append(" AND le.tenant_id = ? ");
            params.add(tenantId);
        }
        sql.append(" ORDER BY le.occurred_at, lj.id, le.id LIMIT ? OFFSET ? ");
        params.add(limit);
        params.add(offset);
        return jdbcTemplate.query(sql.toString(), (rs, i) -> new CommissionAuditResponse.Entry(
                rs.getObject("ledger_entry_id", UUID.class),
                rs.getObject("journal_id", UUID.class),
                rs.getObject("reservation_id", UUID.class),
                rs.getObject("booking_id", UUID.class),
                rs.getObject("tenant_id", UUID.class),
                rs.getString("event_type"),
                rs.getString("idempotency_key"),
                toInstant(rs.getTimestamp("occurred_at")),
                toInstant(rs.getTimestamp("service_at")),
                rs.getString("direction"),
                rs.getLong("amount"),
                rs.getString("currency"),
                rs.getObject("commission_basis_amount") == null ? null : rs.getLong("commission_basis_amount"),
                rs.getBigDecimal("commission_rate_pct"),
                rs.getString("commission_snapshot_status"),
                "UNCONFIGURED"
        ), params.toArray());
    }

    @Override
    public Map<UUID, TenantDisbursementAggregate> findTenantDisbursements(UUID tenantId, Instant from, Instant to) {
        List<Object> params = new ArrayList<>();
        StringBuilder sql = new StringBuilder("""
                SELECT le.tenant_id, COALESCE(SUM(le.amount), 0) AS total_disbursed, MAX(le.occurred_at) AS last_at
                FROM ledger_entries le
                JOIN ledger_journals lj ON lj.id = le.journal_id
                WHERE le.account_code = 'VENUE_PAYABLE' AND le.direction = 'DEBIT'
                  AND left(lj.idempotency_key, 15) = 'PARTNER_PAYOUT:'
                  AND le.occurred_at >= ? AND le.occurred_at <= ?
                """);
        params.add(Timestamp.from(from));
        params.add(Timestamp.from(to));
        if (tenantId != null) {
            sql.append(" AND le.tenant_id = ? ");
            params.add(tenantId);
        }
        sql.append(" GROUP BY le.tenant_id ");

        Map<UUID, TenantDisbursementAggregate> map = new HashMap<>();
        jdbcTemplate.query(sql.toString(), rs -> {
            UUID tId = rs.getObject("tenant_id", UUID.class);
            if (tId != null) {
                map.put(tId, new TenantDisbursementAggregate(
                        rs.getLong("total_disbursed"),
                        toInstant(rs.getTimestamp("last_at"))));
            }
        }, params.toArray());
        return map;
    }

    @Override
    public List<PartnerSeedRow> findPartnerSeeds(UUID filterTenantId) {
        List<Object> params = new ArrayList<>();
        StringBuilder sql = new StringBuilder("""
                SELECT
                    t.id,
                    t.code,
                    t.name,
                    COALESCE(t.tax_code, la.tax_code, '') AS tax_code,
                    COALESCE(t.bank_code, la.bank_code, '') AS bank_code,
                    COALESCE(t.bank_account_number, la.bank_account_number, '') AS bank_account_number,
                    COALESCE(t.bank_account_holder, la.bank_account_holder, t.name) AS bank_account_holder,
                    COALESCE(rule_match.rate_percent, 10.00) AS rate_percent,
                    COALESCE(rule_match.commission_basis, 'COLLECTED_DEPOSIT') AS commission_basis
                FROM tenants t
                LEFT JOIN LATERAL (
                    SELECT tax_code, bank_code, bank_account_number, bank_account_holder
                    FROM lessor_applications
                    WHERE provisioned_tenant_id = t.id AND status = 'APPROVED'
                    ORDER BY reviewed_at DESC NULLS LAST, created_at DESC
                    LIMIT 1
                ) la ON true
                LEFT JOIN LATERAL (
                    SELECT cr.rate_percent, cr.commission_basis
                    FROM commission_rules cr
                    WHERE cr.status = 'ACTIVE'
                      AND (cr.tenant_id = t.id OR cr.tenant_id IS NULL)
                      AND cr.effective_period @> NOW()
                    ORDER BY (cr.tenant_id IS NOT NULL) DESC, cr.created_at DESC
                    LIMIT 1
                ) rule_match ON true
                """);
        if (filterTenantId != null) {
            sql.append(" WHERE t.id = ? ");
            params.add(filterTenantId);
        } else {
            sql.append(
                    " WHERE t.status = 'ACTIVE' AND (EXISTS (SELECT 1 FROM resource_groups rg WHERE rg.tenant_id = t.id) OR EXISTS (SELECT 1 FROM reservations r WHERE r.tenant_id = t.id)) ");
        }
        sql.append(" ORDER BY t.created_at ASC ");

        return jdbcTemplate.query(sql.toString(), (rs, i) -> new PartnerSeedRow(
                rs.getObject("id", UUID.class),
                rs.getString("code"),
                rs.getString("name"),
                rs.getString("tax_code"),
                rs.getString("bank_code"),
                rs.getString("bank_account_number"),
                rs.getString("bank_account_holder"),
                rs.getBigDecimal("rate_percent"),
                rs.getString("commission_basis")
        ), params.toArray());
    }

    @Override
    public List<RevenueOrderCalcInputRow> findRevenueOrderCalcInputs(UUID tenantId, Instant from, Instant to) {
        return findRevenueOrderCalcInputs(tenantId, from, to, null);
    }

    @Override
    public List<RevenueOrderCalcInputRow> findBookingRevenueOrderCalcInputs(UUID bookingId) {
        return findRevenueOrderCalcInputs(null, Instant.EPOCH, Instant.parse("9999-01-01T00:00:00Z"), bookingId);
    }

    private List<RevenueOrderCalcInputRow> findRevenueOrderCalcInputs(UUID tenantId, Instant from, Instant to, UUID bookingId) {
        List<Object> params = new ArrayList<>();
        StringBuilder cteSql = new StringBuilder(
                """
                        WITH filtered_res AS (
                            SELECT
                                r.id AS reservation_id,
                                r.booking_id,
                                r.tenant_id,
                                r.group_id,
                                r.unit_id,
                                r.user_id,
                                r.slot_start,
                                r.status,
                                r.locked_price,
                                r.policy_snapshot,
                                r.deposit_amount,
                                r.refund_amount,
                                r.forfeited_amount,
                                COALESCE(r.checked_in_at, r.no_show_marked_at, r.cancelled_at, r.confirmed_at, r.created_at) AS event_ts,
                                r.created_at
                            FROM reservations r
                            WHERE r.status IN ('COMPLETED', 'CONFIRMED', 'NO_SHOW', 'CANCELLED')
                        """);
        if (bookingId == null) {
            cteSql.append("""
                                  AND COALESCE(r.checked_in_at, r.no_show_marked_at, r.cancelled_at, r.confirmed_at, r.created_at) >= ?
                                  AND COALESCE(r.checked_in_at, r.no_show_marked_at, r.cancelled_at, r.confirmed_at, r.created_at) <= ?
                    """);
            params.add(Timestamp.from(from));
            params.add(Timestamp.from(to));
        }
        if (tenantId != null) {
            cteSql.append(" AND r.tenant_id = ? ");
            params.add(tenantId);
        }
        if (bookingId != null) {
            cteSql.append(" AND r.booking_id = ? ");
            params.add(bookingId);
        }
        cteSql.append(
                """
                        ),
                        booking_scope AS (
                            SELECT DISTINCT booking_id, tenant_id FROM filtered_res WHERE booking_id IS NOT NULL
                        ),
                        booking_res_totals AS (
                            SELECT r2.booking_id, SUM(r2.locked_price) AS sum_locked, COUNT(*) AS res_cnt
                            FROM reservations r2
                            JOIN booking_scope bs ON bs.booking_id = r2.booking_id AND bs.tenant_id = r2.tenant_id
                            GROUP BY r2.booking_id
                        ),
                        booking_pay_totals AS (
                            SELECT
                                p.booking_id,
                                COALESCE(SUM(CASE WHEN p.status = 'SUCCESS' AND p.financially_confirmed_at IS NOT NULL
                                    AND p.payment_type IN ('DEPOSIT', 'BALANCE', 'FULL_SETTLEMENT') THEN p.amount ELSE 0 END), 0) AS paid_amt,
                                COALESCE(MAX(CASE WHEN p.status = 'SUCCESS' AND p.financially_confirmed_at IS NOT NULL
                                    AND p.payment_type IN ('DEPOSIT', 'BALANCE', 'FULL_SETTLEMENT') THEN p.provider END), '—') AS provider
                            FROM payment_confirmation_facts p
                            JOIN booking_scope bs ON bs.booking_id = p.booking_id AND bs.tenant_id = p.tenant_id
                            GROUP BY p.booking_id
                        ),
                        res_ledger_allocations AS (
                            SELECT le.reservation_id, le.tenant_id,
                                   COALESCE(SUM(CASE WHEN le.direction='CREDIT' THEN le.amount ELSE -le.amount END)
                                       FILTER (WHERE le.account_code='PLATFORM_COMMISSION_REVENUE'), 0) AS comm_amt,
                                   COALESCE(SUM(CASE WHEN le.direction='CREDIT' THEN le.amount ELSE -le.amount END)
                                       FILTER (WHERE le.account_code='VENUE_PAYABLE'), 0) AS venue_payable_amt
                            FROM ledger_entries le
                            WHERE le.reservation_id IN (SELECT reservation_id FROM filtered_res)
                              AND le.account_code IN ('PLATFORM_COMMISSION_REVENUE', 'VENUE_PAYABLE')
                            GROUP BY le.reservation_id, le.tenant_id
                        )
                        SELECT
                            fr.reservation_id,
                            fr.booking_id,
                            fr.tenant_id,
                            t.code AS tenant_code,
                            t.name AS tenant_name,
                            COALESCE(t.tax_code, '') AS tenant_tax_code,
                            COALESCE(t.bank_code, '') AS tenant_bank_code,
                            COALESCE(t.bank_account_number, '') AS tenant_bank_acc,
                            COALESCE(t.bank_account_holder, t.name) AS tenant_bank_holder,
                            rg.name AS group_name,
                            COALESCE(st.code, 'OTHER') AS sport_code,
                            COALESCE(st.name, 'Khác') AS sport_name,
                            COALESCE(u.unit_number, 'SAN_01') AS unit_number,
                            fr.slot_start,
                            fr.event_ts,
                            fr.created_at,
                            fr.status,
                            fr.locked_price,
                            fr.deposit_amount,
                            fr.refund_amount,
                            (SELECT COALESCE(SUM(le.amount),0) FROM ledger_entries le
                             JOIN payment_confirmation_facts rp ON rp.id=le.payment_id AND rp.tenant_id=le.tenant_id
                             WHERE le.reservation_id=fr.reservation_id AND le.tenant_id=fr.tenant_id
                               AND le.account_code='GATEWAY_CLEARING' AND le.direction='CREDIT'
                               AND rp.payment_type='REFUND' AND rp.status='SUCCESS'
                               AND rp.financially_confirmed_at IS NOT NULL) AS verified_refund_amount,
                            fr.forfeited_amount,
                            COALESCE(b.total_amount, fr.locked_price) AS booking_total_amount,
                            COALESCE(brt.sum_locked, fr.locked_price) AS booking_sum_locked,
                            COALESCE(brt.res_cnt, 1) AS booking_res_cnt,
                            COALESCE(bpt.paid_amt, 0) AS booking_paid_amt,
                            COALESCE(bpt.provider, 'ESCROW_DEPOSIT') AS payment_provider,
                            COALESCE(rla.comm_amt, 0) AS ledger_comm_amt,
                            rla.reservation_id IS NOT NULL AS ledger_allocation_recorded,
                            COALESCE(rla.venue_payable_amt, 0) AS ledger_venue_payable_amt,
                            COALESCE(CASE WHEN fr.status IN ('NO_SHOW','CANCELLED') THEN (fr.policy_snapshot->>'forfeitCommissionPct')::numeric END,
                                     (fr.policy_snapshot->>'rentalCommissionPct')::numeric, rule_match.rate_percent, 10.00) AS rule_rate_pct,
                            CASE WHEN fr.policy_snapshot->>'rentalCommissionPct' IS NOT NULL THEN 'RENTAL_PRICE' ELSE COALESCE(rule_match.commission_basis, 'COLLECTED_DEPOSIT') END AS rule_basis,
                            COALESCE((fr.policy_snapshot->>'forfeitCommissionPct')::numeric > 0, rule_match.applies_to_forfeit, true) AS rule_forfeit,
                            COALESCE(NULLIF(TRIM(b.contact_name), ''), NULLIF(TRIM(CONCAT(usr.first_name, ' ', usr.last_name)), ''), 'Khách đặt sân') AS customer_name,
                            COALESCE(NULLIF(TRIM(b.contact_phone), ''), COALESCE(usr.phone, '')) AS customer_phone,
                            COALESCE(b.need_vat_invoice, false) AS need_vat_invoice,
                            COALESCE(vi.buyer_company_name, b.vat_company_name, '') AS vat_company_name,
                            COALESCE(vi.buyer_tax_code, b.vat_tax_code, '') AS vat_tax_code,
                            COALESCE(vi.invoice_number, '') AS vat_invoice_number
                        FROM filtered_res fr
                        JOIN tenants t ON t.id = fr.tenant_id
                        JOIN resource_groups rg ON rg.id = fr.group_id AND rg.tenant_id = fr.tenant_id
                        LEFT JOIN sport_types st ON st.id = rg.sport_type_id
                        LEFT JOIN units u ON u.id = fr.unit_id
                        LEFT JOIN bookings b ON b.id = fr.booking_id
                        LEFT JOIN users usr ON usr.id = fr.user_id
                        LEFT JOIN booking_res_totals brt ON brt.booking_id = fr.booking_id
                        LEFT JOIN booking_pay_totals bpt ON bpt.booking_id = fr.booking_id
                        LEFT JOIN res_ledger_allocations rla ON rla.reservation_id = fr.reservation_id AND rla.tenant_id = fr.tenant_id
                        LEFT JOIN vat_invoices vi ON vi.booking_id = fr.booking_id AND vi.status = 'ISSUED'
                        LEFT JOIN LATERAL (
                            SELECT cr.rate_percent, cr.commission_basis, cr.applies_to_forfeit
                            FROM commission_rules cr
                            WHERE cr.status = 'ACTIVE'
                              AND (cr.tenant_id = fr.tenant_id OR cr.tenant_id IS NULL)
                              AND (cr.sport_type_id = rg.sport_type_id OR cr.sport_type_id IS NULL)
                              AND cr.effective_period @> NOW()
                            ORDER BY (cr.tenant_id IS NOT NULL) DESC, (cr.sport_type_id IS NOT NULL) DESC, cr.created_at DESC
                            LIMIT 1
                        ) rule_match ON true
                        ORDER BY fr.event_ts DESC, fr.slot_start DESC
                        """);

        return jdbcTemplate.query(cteSql.toString(), (rs, i) -> new RevenueOrderCalcInputRow(
                rs.getObject("reservation_id", UUID.class),
                rs.getObject("booking_id", UUID.class),
                rs.getObject("tenant_id", UUID.class),
                rs.getString("tenant_code"),
                rs.getString("tenant_name"),
                rs.getString("tenant_tax_code"),
                rs.getString("tenant_bank_code"),
                rs.getString("tenant_bank_acc"),
                rs.getString("tenant_bank_holder"),
                rs.getString("group_name"),
                rs.getString("sport_code"),
                rs.getString("sport_name"),
                rs.getString("unit_number"),
                toInstant(rs.getTimestamp("slot_start")),
                toInstant(rs.getTimestamp("event_ts")),
                toInstant(rs.getTimestamp("created_at")),
                rs.getString("status"),
                rs.getLong("locked_price"),
                rs.getLong("deposit_amount"),
                rs.getLong("verified_refund_amount"),
                rs.getLong("forfeited_amount"),
                rs.getLong("booking_total_amount"),
                rs.getLong("booking_sum_locked"),
                Math.max(1, rs.getInt("booking_res_cnt")),
                rs.getLong("booking_paid_amt"),
                rs.getString("payment_provider"),
                rs.getLong("ledger_comm_amt"),
                rs.getBigDecimal("rule_rate_pct"),
                rs.getString("rule_basis"),
                rs.getBoolean("rule_forfeit"),
                rs.getString("customer_name"),
                rs.getString("customer_phone"),
                rs.getBoolean("need_vat_invoice"),
                rs.getString("vat_company_name"),
                rs.getString("vat_tax_code"),
                rs.getString("vat_invoice_number"),
                rs.getLong("refund_amount"),
                rs.getBoolean("ledger_allocation_recorded"),
                rs.getLong("ledger_venue_payable_amt")
        ), params.toArray());
    }

    @Override
    public void lockBookingForInvoice(UUID bookingId) {
        jdbcTemplate.queryForList("SELECT id FROM bookings WHERE id = ? FOR UPDATE", UUID.class, bookingId);
    }

    @Override
    public Optional<IssuedInvoiceRow> findIssuedInvoice(UUID bookingId) {
        return jdbcTemplate.query("""
                SELECT invoice_number, buyer_company_name, buyer_tax_code, vat_amount, issued_at, status
                FROM vat_invoices WHERE booking_id = ?
                """, (rs, i) -> new IssuedInvoiceRow(rs.getString("invoice_number"),
                rs.getString("buyer_company_name"), rs.getString("buyer_tax_code"),
                rs.getLong("vat_amount"), toInstant(rs.getTimestamp("issued_at")), rs.getString("status")), bookingId).stream().findFirst();
    }

    @Override
    public void insertPartnerPayoutRequest(
            UUID requestId,
            String requestCode,
            UUID tenantId,
            UUID requestedBy,
            long requestedAmount,
            String note
    ) {
        jdbcTemplate.update("""
                INSERT INTO partner_payout_requests (
                    id, request_code, tenant_id, requested_by, requested_amount, note, status, requested_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', NOW())
                """,
                requestId, requestCode, tenantId, requestedBy, requestedAmount, note);
    }

    @Override
    public List<UUID> findActiveFinanceUserIds() {
        return jdbcTemplate.queryForList("""
                SELECT DISTINCT ur.user_id
                FROM user_roles ur
                JOIN roles r ON r.id = ur.role_id
                WHERE ur.revoked_at IS NULL AND r.code IN ('ACCOUNTANT', 'ADMIN')
                """, UUID.class);
    }

    @Override
    public void insertPartnerSettlement(
            UUID settlementId,
            String settlementCode,
            UUID tenantId,
            UUID journalId,
            String periodLabel,
            long grossGmvSnapshot,
            long escrowCollectedSnapshot,
            long platformCommissionSnapshot,
            long disbursedAmount,
            long remainingAfterSnapshot,
            String bankCode,
            String bankAccountNumber,
            String bankAccountHolder,
            String bankTransferRef,
            String note,
            UUID disbursedBy
    ) {
        jdbcTemplate.update("""
                INSERT INTO partner_settlements (
                    id, settlement_code, tenant_id, journal_id, period_label,
                    gross_gmv_snapshot, escrow_collected_snapshot, platform_commission_snapshot,
                    disbursed_amount, remaining_after_snapshot,
                    bank_code, bank_account_number, bank_account_holder, bank_transfer_ref,
                    status, note, disbursed_by, disbursed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?, ?, NOW())
                ON CONFLICT (journal_id) DO NOTHING
                """,
                settlementId,
                settlementCode,
                tenantId,
                journalId,
                periodLabel,
                grossGmvSnapshot,
                escrowCollectedSnapshot,
                platformCommissionSnapshot,
                disbursedAmount,
                remainingAfterSnapshot,
                bankCode,
                bankAccountNumber,
                bankAccountHolder,
                bankTransferRef,
                note,
                disbursedBy);
    }

    @Override
    public void resolvePendingPayoutRequest(UUID settlementId, UUID tenantId, UUID requestId) {
        jdbcTemplate.update("""
                UPDATE partner_payout_requests
                SET status = 'SETTLED', settlement_id = ?, resolved_at = NOW()
                WHERE tenant_id = ? AND id = ? AND status = 'PENDING'
                """, settlementId, tenantId, requestId);
    }

    @Override
    public List<UUID> findActiveTenantManagerUserIds(UUID tenantId) {
        return jdbcTemplate.queryForList("""
                SELECT DISTINCT ur.user_id
                FROM user_roles ur
                JOIN roles r ON r.id = ur.role_id
                WHERE ur.tenant_id = ? AND ur.revoked_at IS NULL AND r.code = 'MANAGER'
                """, UUID.class, tenantId);
    }

    @Override
    public BookingReservationTotalsRow findBookingReservationTotals(UUID bookingId, long fallbackGross, long fallbackDep) {
        Map<String, Object> calcSnap = jdbcTemplate.queryForMap("""
                SELECT
                    COALESCE(MAX(r.id::text), '') AS res_id,
                    COALESCE(SUM(r.locked_price), ?) AS gross_amt,
                    COALESCE(SUM(r.deposit_amount), ?) AS dep_amt
                FROM reservations r
                WHERE r.booking_id = ?
                """, fallbackGross, fallbackDep, bookingId);
        String resIdStr = Objects.toString(calcSnap.get("res_id"), "");
        UUID firstResId = resIdStr.isBlank() ? null : UUID.fromString(resIdStr);
        return new BookingReservationTotalsRow(
                firstResId,
                toLong(calcSnap.get("gross_amt")),
                toLong(calcSnap.get("dep_amt"))
        );
    }

    @Override
    public void upsertVatInvoice(
            UUID invoiceId,
            String invoiceNumber,
            UUID bookingId,
            UUID reservationId,
            UUID tenantId,
            String buyerCompanyName,
            String buyerTaxCode,
            long grossOrderAmount,
            long taxableCommissionAmount,
            long vatAmount,
            long netRevenueAfterVat,
            String note,
            UUID issuedBy
    ) {
        jdbcTemplate.update("""
                INSERT INTO vat_invoices (
                    id, invoice_number, booking_id, reservation_id, tenant_id,
                    buyer_company_name, buyer_tax_code, gross_order_amount,
                    taxable_commission_amount, vat_rate_percent, vat_amount, net_revenue_after_vat,
                    status, note, issued_by, issued_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 10.00, ?, ?, 'ISSUED', ?, ?, NOW())
                ON CONFLICT (booking_id) DO UPDATE SET
                    invoice_number        = EXCLUDED.invoice_number,
                    buyer_company_name    = EXCLUDED.buyer_company_name,
                    buyer_tax_code        = EXCLUDED.buyer_tax_code,
                    vat_amount            = EXCLUDED.vat_amount,
                    net_revenue_after_vat = EXCLUDED.net_revenue_after_vat,
                    note                  = EXCLUDED.note,
                    issued_by             = EXCLUDED.issued_by,
                    issued_at             = NOW()
                """,
                invoiceId,
                invoiceNumber,
                bookingId,
                reservationId,
                tenantId,
                buyerCompanyName,
                buyerTaxCode,
                grossOrderAmount,
                taxableCommissionAmount,
                vatAmount,
                netRevenueAfterVat,
                note,
                issuedBy);
    }

    @Override
    public List<PendingPayoutRequestDbRow> findPendingPayoutRequests(UUID tenantId) {
        List<Object> params = new ArrayList<>();
        StringBuilder sql = new StringBuilder("""
                SELECT
                    pr.id,
                    pr.request_code,
                    pr.tenant_id,
                    t.name AS tenant_name,
                    pr.requested_amount,
                    COALESCE(pr.note, '') AS note,
                    pr.status,
                    pr.requested_at,
                    COALESCE(t.bank_code, 'NAPAS') AS bank_code,
                    COALESCE(t.bank_account_number, '') AS bank_account_number,
                    COALESCE(t.bank_account_holder, t.name) AS bank_account_holder
                FROM partner_payout_requests pr
                JOIN tenants t ON t.id = pr.tenant_id
                WHERE pr.status = 'PENDING'
                """);
        if (tenantId != null) {
            sql.append(" AND pr.tenant_id = ? ");
            params.add(tenantId);
        }
        sql.append(" ORDER BY pr.requested_at DESC LIMIT 50 ");

        return jdbcTemplate.query(sql.toString(), (rs, i) -> new PendingPayoutRequestDbRow(
                rs.getObject("id", UUID.class),
                rs.getString("request_code"),
                rs.getObject("tenant_id", UUID.class),
                rs.getString("tenant_name"),
                rs.getLong("requested_amount"),
                rs.getString("note"),
                rs.getString("status"),
                toInstant(rs.getTimestamp("requested_at")),
                rs.getString("bank_code"),
                rs.getString("bank_account_number"),
                rs.getString("bank_account_holder")
        ), params.toArray());
    }

    @Override
    public List<PartnerSettlementDbRow> findPartnerSettlementHistory(UUID tenantId, Instant from, Instant to) {
        List<Object> params = new ArrayList<>();
        StringBuilder sql = new StringBuilder("""
                SELECT
                    ps.id,
                    ps.settlement_code,
                    ps.tenant_id,
                    t.name AS tenant_name,
                    ps.journal_id,
                    ps.period_label,
                    ps.disbursed_amount,
                    ps.remaining_after_snapshot,
                    ps.bank_code,
                    ps.bank_account_number,
                    ps.bank_account_holder,
                    ps.bank_transfer_ref,
                    ps.status,
                    COALESCE(ps.note, '') AS note,
                    ps.disbursed_at
                FROM partner_settlements ps
                JOIN tenants t ON t.id = ps.tenant_id
                WHERE ps.disbursed_at >= ? AND ps.disbursed_at <= ?
                """);
        params.add(Timestamp.from(from));
        params.add(Timestamp.from(to));
        if (tenantId != null) {
            sql.append(" AND ps.tenant_id = ? ");
            params.add(tenantId);
        }
        sql.append(" ORDER BY ps.disbursed_at DESC LIMIT 100 ");

        return jdbcTemplate.query(sql.toString(), (rs, i) -> new PartnerSettlementDbRow(
                rs.getObject("id", UUID.class),
                rs.getString("settlement_code"),
                rs.getObject("tenant_id", UUID.class),
                rs.getString("tenant_name"),
                rs.getObject("journal_id", UUID.class),
                rs.getString("period_label"),
                rs.getLong("disbursed_amount"),
                rs.getLong("remaining_after_snapshot"),
                rs.getString("bank_code"),
                rs.getString("bank_account_number"),
                rs.getString("bank_account_holder"),
                rs.getString("bank_transfer_ref"),
                rs.getString("status"),
                rs.getString("note"),
                toInstant(rs.getTimestamp("disbursed_at"))
        ), params.toArray());
    }

    @Override
    public List<VatInvoiceDbRow> findVatInvoiceRecords(UUID tenantId, Instant from, Instant to) {
        List<Object> params = new ArrayList<>();
        StringBuilder sql = new StringBuilder("""
                SELECT
                    vi.id,
                    vi.invoice_number,
                    vi.booking_id,
                    vi.tenant_id,
                    t.name AS tenant_name,
                    vi.buyer_company_name,
                    vi.buyer_tax_code,
                    vi.gross_order_amount,
                    vi.taxable_commission_amount,
                    vi.vat_amount,
                    vi.net_revenue_after_vat,
                    vi.status,
                    vi.issued_at
                FROM vat_invoices vi
                JOIN tenants t ON t.id = vi.tenant_id
                WHERE vi.issued_at >= ? AND vi.issued_at <= ?
                """);
        params.add(Timestamp.from(from));
        params.add(Timestamp.from(to));
        if (tenantId != null) {
            sql.append(" AND vi.tenant_id = ? ");
            params.add(tenantId);
        }
        sql.append(" ORDER BY vi.issued_at DESC LIMIT 100 ");

        return jdbcTemplate.query(sql.toString(), (rs, i) -> new VatInvoiceDbRow(
                rs.getObject("id", UUID.class),
                rs.getString("invoice_number"),
                rs.getObject("booking_id", UUID.class),
                rs.getObject("tenant_id", UUID.class),
                rs.getString("tenant_name"),
                rs.getString("buyer_company_name"),
                rs.getString("buyer_tax_code"),
                rs.getLong("gross_order_amount"),
                rs.getLong("taxable_commission_amount"),
                rs.getLong("vat_amount"),
                rs.getLong("net_revenue_after_vat"),
                rs.getString("status"),
                toInstant(rs.getTimestamp("issued_at"))
        ), params.toArray());
    }

    @Override
    public List<GatewayAggregateRow> findGatewayBreakdown(UUID tenantId, Instant from, Instant to) {
        List<Object> params = new ArrayList<>();
        StringBuilder sql = new StringBuilder(
                """
                        SELECT
                            COALESCE(p.provider, 'OTHER') AS provider,
                            COUNT(*) FILTER (WHERE p.status = 'SUCCESS') AS tx_count,
                            COALESCE(SUM(CASE WHEN p.status = 'SUCCESS' AND p.payment_type IN ('DEPOSIT', 'BALANCE', 'FULL_SETTLEMENT') THEN p.amount ELSE 0 END), 0) AS collected_vol,
                            COALESCE(SUM(CASE WHEN p.payment_type = 'REFUND' AND p.status = 'SUCCESS' THEN p.amount ELSE 0 END), 0) AS refunded_vol
                        FROM payment_confirmation_facts p
                        WHERE p.financially_confirmed_at >= ? AND p.financially_confirmed_at <= ?
                          AND p.financially_confirmed_at IS NOT NULL
                        """);
        params.add(Timestamp.from(from));
        params.add(Timestamp.from(to));
        if (tenantId != null) {
            sql.append(" AND p.tenant_id = ? ");
            params.add(tenantId);
        }
        sql.append(" GROUP BY COALESCE(p.provider, 'OTHER') ORDER BY collected_vol DESC ");

        return jdbcTemplate.query(sql.toString(), (rs, i) -> new GatewayAggregateRow(
                rs.getString("provider"),
                rs.getLong("tx_count"),
                rs.getLong("collected_vol"),
                rs.getLong("refunded_vol")
        ), params.toArray());
    }

    private static Instant toInstant(Timestamp ts) {
        return ts != null ? ts.toInstant() : null;
    }

    private static long toLong(Object val) {
        if (val instanceof Number n)
            return n.longValue();
        return 0L;
    }
}

