CREATE TABLE rental_settlement_disputes (
    reservation_id UUID PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    opened_by UUID NOT NULL REFERENCES users(id),
    reason TEXT NOT NULL,
    opened_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ,
    resolved_by UUID REFERENCES users(id),
    resolution TEXT
);

CREATE INDEX idx_partner_payable_entries ON ledger_entries(tenant_id, reservation_id)
    WHERE account_code='VENUE_PAYABLE';
CREATE INDEX idx_direct_booking_exposure ON reservations(tenant_id, status)
    WHERE deposit_amount=0 AND status IN ('HELD','CONFIRMED');

-- Historical journals keep their original maturity. New rental credits mature independently.
CREATE VIEW partner_settlement_balances AS
WITH movements AS (
    SELECT e.tenant_id, e.amount, e.direction,
           e.direction='CREDIT' AND r.policy_snapshot ? 'rentalCommissionPct' AND
           (d.reservation_id IS NOT NULL OR
             COALESCE(r.no_show_marked_at, r.cancelled_at, GREATEST(r.checked_in_at, r.slot_end), r.slot_start)
                 + INTERVAL '24 hours' > now()) AS held
    FROM ledger_entries e
    LEFT JOIN reservations r ON r.id=e.reservation_id AND r.tenant_id=e.tenant_id
    LEFT JOIN rental_settlement_disputes d ON d.reservation_id=r.id AND d.resolved_at IS NULL
    WHERE e.account_code='VENUE_PAYABLE'
), totals AS (
    SELECT tenant_id, SUM(CASE WHEN direction='DEBIT' THEN -amount WHEN held THEN 0 ELSE amount END) AS net,
           SUM(CASE WHEN held THEN amount ELSE 0 END) AS held FROM movements GROUP BY tenant_id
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

ALTER TABLE resource_groups DROP CONSTRAINT resource_groups_balance_payment_mode_check;
ALTER TABLE resource_groups ADD CONSTRAINT resource_groups_balance_payment_mode_check
    CHECK (balance_payment_mode IN ('AT_VENUE','ONLINE_OPTIONAL','ONLINE_REQUIRED','FULL_PREPAY','DIRECT_OPTIONAL'));

CREATE TABLE counter_rental_receipts (
    reservation_id UUID PRIMARY KEY, tenant_id UUID NOT NULL REFERENCES tenants(id),
    amount BIGINT NOT NULL CHECK(amount>0), received_by UUID NOT NULL REFERENCES users(id),
    received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE partner_payout_requests ADD COLUMN bank_account_at_request TEXT,
    ADD COLUMN bank_code_at_request TEXT, ADD COLUMN payout_week DATE;
CREATE UNIQUE INDEX idx_payout_week_per_venue ON partner_payout_requests(tenant_id,payout_week)
    WHERE payout_week IS NOT NULL;
CREATE FUNCTION freeze_payout_bank() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    SELECT bank_account_number, bank_code INTO NEW.bank_account_at_request, NEW.bank_code_at_request
    FROM tenants WHERE id=NEW.tenant_id;
    RETURN NEW;
END $$;
CREATE TRIGGER freeze_payout_request_bank BEFORE INSERT ON partner_payout_requests
    FOR EACH ROW EXECUTE FUNCTION freeze_payout_bank();

CREATE TABLE commission_debt_transfers (
    reference VARCHAR(13) PRIMARY KEY, tenant_id UUID NOT NULL REFERENCES tenants(id),
    mode TEXT NOT NULL, amount BIGINT NOT NULL CHECK(amount>0), payload TEXT NOT NULL,
    bank_account TEXT NOT NULL, virtual_account TEXT NOT NULL, content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), expires_at TIMESTAMPTZ NOT NULL, applied_at TIMESTAMPTZ,
    UNIQUE(mode,bank_account,content)
);
CREATE INDEX idx_open_commission_transfers ON commission_debt_transfers(tenant_id,mode,expires_at)
    WHERE applied_at IS NULL;

-- Keep a dated follow-up for direct bookings that reach the end of the slot without an attendance decision.
CREATE TABLE direct_booking_followups (
    reservation_id UUID PRIMARY KEY, notified_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_unclosed_direct_slots ON reservations(slot_end, id)
    WHERE status='CONFIRMED' AND policy_snapshot->>'payAtVenue'='true';
