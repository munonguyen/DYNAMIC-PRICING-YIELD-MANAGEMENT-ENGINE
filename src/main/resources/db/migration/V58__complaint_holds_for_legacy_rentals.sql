-- An open complaint holds partner credits even when the rental predates frozen commission snapshots.
CREATE OR REPLACE VIEW partner_settlement_balances AS
WITH movements AS (
    SELECT e.tenant_id, e.amount, e.direction,
           (e.direction='CREDIT' OR j.idempotency_key LIKE 'COMPLAINT_APPROVAL:%') AND
           (d.reservation_id IS NOT NULL OR (r.policy_snapshot ? 'rentalCommissionPct' AND
             COALESCE(r.no_show_marked_at, r.cancelled_at, GREATEST(r.checked_in_at, r.slot_end), r.slot_start)
                 + INTERVAL '24 hours' > now())) AS held
    FROM ledger_entries e
    JOIN ledger_journals j ON j.id=e.journal_id
    LEFT JOIN reservations r ON r.id=e.reservation_id AND r.tenant_id=e.tenant_id
    LEFT JOIN rental_settlement_disputes d ON d.reservation_id=r.id AND d.resolved_at IS NULL
    WHERE e.account_code='VENUE_PAYABLE'
), totals AS (
    SELECT tenant_id, SUM(CASE WHEN held THEN 0 WHEN direction='DEBIT' THEN -amount ELSE amount END) AS net,
           SUM(CASE WHEN held THEN CASE WHEN direction='DEBIT' THEN -amount ELSE amount END ELSE 0 END) AS held FROM movements GROUP BY tenant_id
), requested AS (
    SELECT tenant_id, SUM(requested_amount) AS reserved FROM partner_payout_requests
    WHERE status='PENDING' GROUP BY tenant_id
)
SELECT t.id AS tenant_id, COALESCE(s.held,0)::bigint AS held,
       COALESCE(p.reserved,0)::bigint AS reserved,
       GREATEST(0,COALESCE(s.net,0)-COALESCE(p.reserved,0))::bigint AS available,
       GREATEST(0,-COALESCE(s.net,0))::bigint AS debt,
       COALESCE(s.net,0)::bigint AS net
FROM tenants t LEFT JOIN totals s ON s.tenant_id=t.id LEFT JOIN requested p ON p.tenant_id=t.id;

