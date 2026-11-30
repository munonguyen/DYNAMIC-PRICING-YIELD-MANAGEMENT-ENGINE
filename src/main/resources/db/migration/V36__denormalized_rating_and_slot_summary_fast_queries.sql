-- V36: Ensure every court group has a real DB row in court_rating_summaries (default 0.00 / 0)
-- and add fast covering/partial indexes for 1,000+ court catalog aggregation & rating queries.

-- 1. Backfill 0-star summaries for all active/published court groups that do not have reviews yet
INSERT INTO court_rating_summaries (
    group_id, tenant_id, avg_rating, avg_surface, avg_lighting, avg_service,
    total_count, star_5_count, star_4_count, star_3_count, star_2_count, star_1_count,
    with_comment_count, with_media_count, with_reply_count
)
SELECT rg.id, rg.tenant_id, 0.00, 0.00, 0.00, 0.00,
       0, 0, 0, 0, 0, 0,
       0, 0, 0
FROM resource_groups rg
WHERE rg.deleted_at IS NULL
ON CONFLICT (group_id) DO NOTHING;

-- 2. Composite indexes for blazing-fast catalog queries across 1,000+ courts
CREATE INDEX IF NOT EXISTS idx_resource_groups_published_active
    ON resource_groups (created_at DESC, id)
    WHERE deleted_at IS NULL AND publish_status = 'PUBLISHED' AND status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS idx_time_slots_group_open_start
    ON time_slots (group_id, slot_start, slot_end)
    WHERE status = 'OPEN';

CREATE INDEX IF NOT EXISTS idx_slot_inventory_group_start_cover
    ON slot_inventory (group_id, slot_start)
    INCLUDE (total_capacity, held_count, confirmed_count);

CREATE INDEX IF NOT EXISTS idx_slot_price_current_group_start_cover
    ON slot_price_current (group_id, slot_start)
    INCLUDE (current_price);

-- 3. Provision clean hourly operational slots for today (remaining hours) & tomorrow on published active groups
WITH active_groups AS (
    SELECT rg.id AS group_id, rg.tenant_id, COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh') AS tz,
           GREATEST(15, COALESCE(rg.slot_minutes, 60)) AS slot_minutes,
           GREATEST(1, COALESCE((SELECT COUNT(*)::int FROM units u WHERE u.group_id = rg.id AND u.status = 'ACTIVE'), 4)) AS cap,
           rg.base_price
    FROM resource_groups rg
    WHERE rg.deleted_at IS NULL AND rg.status = 'ACTIVE' AND rg.publish_status = 'PUBLISHED'
),
hours AS (
    SELECT generate_series(0, 1) AS day_offset
),
slot_hours AS (
    SELECT generate_series(6, 22) AS hour_of_day
),
candidates AS (
    SELECT ag.group_id,
           ag.tenant_id,
           (((CURRENT_TIMESTAMP AT TIME ZONE ag.tz)::date + h.day_offset) + make_interval(hours => sh.hour_of_day)) AT TIME ZONE ag.tz AS slot_start,
           (((CURRENT_TIMESTAMP AT TIME ZONE ag.tz)::date + h.day_offset) + make_interval(hours => sh.hour_of_day) + make_interval(mins => ag.slot_minutes)) AT TIME ZONE ag.tz AS slot_end,
           ag.cap,
           ag.base_price
    FROM active_groups ag
    CROSS JOIN hours h
    CROSS JOIN slot_hours sh
)
INSERT INTO time_slots (group_id, slot_start, tenant_id, slot_end, status, total_capacity, context_multiplier)
SELECT c.group_id, c.slot_start, c.tenant_id, c.slot_end, 'OPEN', c.cap, 1.00
FROM candidates c
WHERE c.slot_start > now()
ON CONFLICT (group_id, slot_start) DO NOTHING;

INSERT INTO slot_inventory (group_id, slot_start, tenant_id, total_capacity, held_count, confirmed_count)
SELECT ts.group_id, ts.slot_start, ts.tenant_id, ts.total_capacity, 0, 0
FROM time_slots ts
WHERE ts.slot_start > now()
  AND ts.status = 'OPEN'
  AND NOT EXISTS (
      SELECT 1 FROM slot_inventory si WHERE si.group_id = ts.group_id AND si.slot_start = ts.slot_start
  )
ON CONFLICT (group_id, slot_start) DO NOTHING;

