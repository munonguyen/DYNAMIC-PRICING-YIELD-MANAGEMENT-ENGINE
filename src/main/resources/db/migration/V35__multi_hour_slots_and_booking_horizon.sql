-- V35: Multi-hour consecutive bookings (1..N slots/hours) and Lessor-configurable booking horizon

ALTER TABLE resource_groups
    ADD COLUMN IF NOT EXISTS max_advance_days          INTEGER  NOT NULL DEFAULT 3 CHECK (max_advance_days BETWEEN 1 AND 62),
    ADD COLUMN IF NOT EXISTS allow_next_month_booking  BOOLEAN  NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS max_duration_hours        SMALLINT NOT NULL DEFAULT 5 CHECK (max_duration_hours BETWEEN 1 AND 8);

-- Seed showcase variety:
-- - Group 001: allows next-month booking (45 days) & up to 5 continuous hours
-- - Group 002: restricts to 3 days (Today / Tomorrow / Day-after-tomorrow) & up to 3 continuous hours
-- - Remaining existing active groups: 14 days (next-month capable) & up to 5 hours
UPDATE resource_groups
SET allow_next_month_booking = TRUE,
    max_advance_days         = 45,
    max_duration_hours       = 5
WHERE id = 'a0000000-0000-0000-0000-000000000001';

UPDATE resource_groups
SET allow_next_month_booking = FALSE,
    max_advance_days         = 3,
    max_duration_hours       = 3
WHERE id = 'a0000000-0000-0000-0000-000000000002';

UPDATE resource_groups
SET allow_next_month_booking = TRUE,
    max_advance_days         = 30,
    max_duration_hours       = 5
WHERE id NOT IN ('a0000000-0000-0000-0000-000000000001', 'a0000000-0000-0000-0000-000000000002')
  AND deleted_at IS NULL;

ALTER TABLE reservations
    ADD COLUMN IF NOT EXISTS duration_slots SMALLINT NOT NULL DEFAULT 1 CHECK (duration_slots BETWEEN 1 AND 16),
    ADD COLUMN IF NOT EXISTS slot_end       TIMESTAMPTZ;

UPDATE reservations r
SET slot_end = COALESCE(
        (SELECT ts.slot_end FROM time_slots ts WHERE ts.group_id = r.group_id AND ts.slot_start = r.slot_start LIMIT 1),
        r.slot_start + make_interval(mins => COALESCE((SELECT g.slot_minutes FROM resource_groups g WHERE g.id = r.group_id), 60) * GREATEST(1, r.duration_slots))
    )
WHERE r.slot_end IS NULL;

-- Clean unreserved irregular-minute future leftover test slots so storefront shows clean hourly blocks
DELETE FROM time_slots ts
WHERE ts.slot_start > now()
  AND EXTRACT(MINUTE FROM (ts.slot_start AT TIME ZONE 'Asia/Ho_Chi_Minh')) <> 0
  AND NOT EXISTS (
      SELECT 1 FROM reservations r
      WHERE r.group_id = ts.group_id AND r.slot_start = ts.slot_start
  )
  AND NOT EXISTS (
      SELECT 1 FROM unit_time_locks utl
      WHERE utl.tenant_id = ts.tenant_id AND utl.period && tstzrange(ts.slot_start, ts.slot_end, '[)')
  );

