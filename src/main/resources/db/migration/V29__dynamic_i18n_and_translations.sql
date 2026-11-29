-- V29: Dynamic Bilingual (VI / EN) Storage for Entities & Live UI/System Message Overrides
ALTER TABLE sport_types
    ADD COLUMN IF NOT EXISTS translations JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE tenants
    ADD COLUMN IF NOT EXISTS translations JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE resource_groups
    ADD COLUMN IF NOT EXISTS translations JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Seed clean bilingual labels for standard sports
UPDATE sport_types
SET translations = CASE code
    WHEN 'PICKLEBALL' THEN '{"vi":{"name":"Pickleball"},"en":{"name":"Pickleball"}}'::jsonb
    WHEN 'BADMINTON'  THEN '{"vi":{"name":"Cầu lông"},"en":{"name":"Badminton"}}'::jsonb
    WHEN 'FOOTBALL'   THEN '{"vi":{"name":"Bóng đá sân cỏ nhân tạo"},"en":{"name":"Turf Football (5v5/7v7)"}}'::jsonb
    WHEN 'TENNIS'     THEN '{"vi":{"name":"Quần vợt"},"en":{"name":"Tennis"}}'::jsonb
    WHEN 'BASKETBALL' THEN '{"vi":{"name":"Bóng rổ"},"en":{"name":"Basketball"}}'::jsonb
    ELSE jsonb_build_object('vi', jsonb_build_object('name', name))
END
WHERE translations = '{}'::jsonb OR translations IS NULL;

-- Backfill Vietnamese baseline inside translations for existing venues and court groups
UPDATE tenants
SET translations = jsonb_build_object(
    'vi', jsonb_build_object('name', name, 'address', COALESCE(address, ''))
)
WHERE translations = '{}'::jsonb OR translations IS NULL;

UPDATE resource_groups
SET translations = jsonb_build_object(
    'vi', jsonb_build_object('name', name)
)
WHERE translations = '{}'::jsonb OR translations IS NULL;

-- Runtime dynamic UI / notification messages table (hot-reloadable without restart)
CREATE TABLE IF NOT EXISTS i18n_messages (
    message_key VARCHAR(160) NOT NULL,
    locale      VARCHAR(10)  NOT NULL,
    content     TEXT         NOT NULL,
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    PRIMARY KEY (message_key, locale)
);

CREATE INDEX IF NOT EXISTS idx_i18n_messages_locale ON i18n_messages (locale);

