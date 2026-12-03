-- Add venue-local weekly availability without changing existing court price or booking snapshots.
-- Existing groups retain the previous default window; owners can configure narrower hours per group.
ALTER TABLE resource_groups
    ADD COLUMN IF NOT EXISTS operating_hours jsonb;

UPDATE resource_groups
SET operating_hours = '[
  {"dayOfWeek":1,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false},
  {"dayOfWeek":2,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false},
  {"dayOfWeek":3,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false},
  {"dayOfWeek":4,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false},
  {"dayOfWeek":5,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false},
  {"dayOfWeek":6,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false},
  {"dayOfWeek":7,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false}
]'::jsonb
WHERE operating_hours IS NULL;

ALTER TABLE resource_groups
    ALTER COLUMN operating_hours SET NOT NULL,
    ALTER COLUMN operating_hours SET DEFAULT '[
      {"dayOfWeek":1,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false},
      {"dayOfWeek":2,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false},
      {"dayOfWeek":3,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false},
      {"dayOfWeek":4,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false},
      {"dayOfWeek":5,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false},
      {"dayOfWeek":6,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false},
      {"dayOfWeek":7,"opensAt":"06:00:00","closesAt":"23:00:00","closesNextDay":false}
    ]'::jsonb;

ALTER TABLE resource_groups
    ADD CONSTRAINT ck_resource_groups_operating_hours_array
    CHECK (jsonb_typeof(operating_hours) = 'array');
