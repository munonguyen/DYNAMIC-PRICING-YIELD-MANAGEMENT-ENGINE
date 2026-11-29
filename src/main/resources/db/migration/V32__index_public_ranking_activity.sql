CREATE INDEX IF NOT EXISTS idx_reservations_public_ranking_slot
    ON reservations (slot_start)
    WHERE status IN ('CONFIRMED', 'COMPLETED', 'NO_SHOW');
