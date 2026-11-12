-- V37: Fix slot stepping for non-60-minute court groups (e.g., 90m / 120m courts like FOOTBALL_7V7_PRO)

-- Remove unreserved future slots generated at hourly offsets on non-60m groups
DELETE FROM time_slots ts
USING resource_groups rg
WHERE ts.group_id = rg.id
  AND rg.slot_minutes <> 60
  AND ts.slot_start > now()
  AND NOT EXISTS (
      SELECT 1 FROM reservations r
      WHERE r.group_id = ts.group_id AND r.slot_start = ts.slot_start
  )
  AND NOT EXISTS (
      SELECT 1 FROM unit_time_locks utl
      WHERE utl.tenant_id = ts.tenant_id AND utl.period && tstzrange(ts.slot_start, ts.slot_end, '[)')
  );

-- Re-seed clean non-overlapping slots stepping strictly by slot_minutes (06:00 -> 23:00 venue time)
WITH active_non60 AS (
    SELECT rg.id AS group_id, rg.tenant_id, COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh') AS tz,
           GREATEST(15, COALESCE(rg.slot_minutes, 90)) AS slot_minutes,
           GREATEST(1, COALESCE((SELECT COUNT(*)::int FROM units u WHERE u.group_id = rg.id AND u.status = 'ACTIVE'), 4)) AS cap
    FROM resource_groups rg
    WHERE rg.deleted_at IS NULL AND rg.status = 'ACTIVE' AND rg.publish_status = 'PUBLISHED' AND rg.slot_minutes <> 60
),
days AS (
    SELECT generate_series(0, 1) AS day_offset
),
slot_idx AS (
    SELECT generate_series(0, 12) AS step_idx
),
candidates AS (
    SELECT ag.group_id,
           ag.tenant_id,
           (((CURRENT_TIMESTAMP AT TIME ZONE ag.tz)::date + d.day_offset) + interval '6 hours' + make_interval(mins => si.step_idx * ag.slot_minutes)) AT TIME ZONE ag.tz AS slot_start,
           (((CURRENT_TIMESTAMP AT TIME ZONE ag.tz)::date + d.day_offset) + interval '6 hours' + make_interval(mins => (si.step_idx + 1) * ag.slot_minutes)) AT TIME ZONE ag.tz AS slot_end,
           ((CURRENT_TIMESTAMP AT TIME ZONE ag.tz)::date + d.day_offset) + interval '23 hours' AS closing_local,
           (((CURRENT_TIMESTAMP AT TIME ZONE ag.tz)::date + d.day_offset) + interval '6 hours' + make_interval(mins => (si.step_idx + 1) * ag.slot_minutes)) AS end_local,
           ag.cap
    FROM active_non60 ag
    CROSS JOIN days d
    CROSS JOIN slot_idx si
)
INSERT INTO time_slots (group_id, slot_start, tenant_id, slot_end, status, total_capacity, context_multiplier)
SELECT c.group_id, c.slot_start, c.tenant_id, c.slot_end, 'OPEN', c.cap, 1.00
FROM candidates c
WHERE c.slot_start > now()
  AND c.end_local <= c.closing_local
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

