-- V46: Scale-ready partial/covering indexes and TTL housekeeping indexes.

-- 1. HoldExpirySweeper & hold timeout lookup: narrow scan strictly to active HELD rows.
CREATE INDEX IF NOT EXISTS idx_reservations_held_expires
    ON reservations (hold_expires_at, id)
    WHERE status = 'HELD';

-- 2. Instant expired-hold cleanup on unit_time_locks during holdSlot.
CREATE INDEX IF NOT EXISTS idx_unit_time_locks_expired_holds
    ON unit_time_locks (unit_id, expires_at)
    WHERE kind = 'HOLD' AND expires_at IS NOT NULL;

-- 3. Venue recent-order feed (eliminates in-memory sort when ORDER BY created_at DESC).
CREATE INDEX IF NOT EXISTS idx_reservations_tenant_created
    ON reservations (tenant_id, created_at DESC, slot_start DESC, id DESC);

-- 4. Slot capacity / overlap analytics & occupancy aggregation covering index.
CREATE INDEX IF NOT EXISTS idx_reservations_group_slot_confirmed
    ON reservations (group_id, tenant_id, slot_start)
    INCLUDE (slot_end, duration_slots)
    WHERE status IN ('CONFIRMED', 'COMPLETED');

-- 5. Accountant commission lookup per reservation on partitioned ledger_entries.
CREATE INDEX IF NOT EXISTS idx_ledger_entries_commission_res
    ON ledger_entries (reservation_id)
    INCLUDE (amount)
    WHERE account_code = 'PLATFORM_COMMISSION_REVENUE' AND direction = 'CREDIT';

-- 6. Unresolved rental settlement disputes lookup.
CREATE INDEX IF NOT EXISTS idx_rental_disputes_unresolved
    ON rental_settlement_disputes (tenant_id, opened_at)
    WHERE resolved_at IS NULL;

-- 7. Pending partner payout requests covering index.
CREATE INDEX IF NOT EXISTS idx_partner_payout_pending_req
    ON partner_payout_requests (tenant_id, requested_at DESC)
    INCLUDE (requested_amount)
    WHERE status = 'PENDING';

-- 8. TTL cleanup indexes for bounded housekeeping batches.
CREATE INDEX IF NOT EXISTS idx_consumed_tokens_expires
    ON consumed_tokens (token_expires);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_created
    ON idempotency_keys (created_at);

CREATE INDEX IF NOT EXISTS idx_outbox_published_at
    ON outbox_events (published_at)
    WHERE published_at IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_acc_verify_unverified_expires
    ON account_verification_challenges (expires_at)
    WHERE verified_at IS NULL;
