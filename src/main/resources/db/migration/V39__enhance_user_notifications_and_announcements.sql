ALTER TABLE user_notifications
    ADD COLUMN IF NOT EXISTS role_scope VARCHAR(24) NOT NULL DEFAULT 'USER',
    ADD COLUMN IF NOT EXISTS priority VARCHAR(16) NOT NULL DEFAULT 'INFO',
    ADD COLUMN IF NOT EXISTS title_en VARCHAR(220),
    ADD COLUMN IF NOT EXISTS body_en TEXT,
    ADD COLUMN IF NOT EXISTS target_page VARCHAR(32),
    ADD COLUMN IF NOT EXISTS entity_type VARCHAR(40),
    ADD COLUMN IF NOT EXISTS entity_id VARCHAR(64),
    ADD COLUMN IF NOT EXISTS dedupe_key VARCHAR(120);

CREATE INDEX IF NOT EXISTS idx_user_notifications_scope_feed
    ON user_notifications (user_id, role_scope, is_read, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS uq_user_notifications_dedupe
    ON user_notifications (user_id, dedupe_key)
    WHERE dedupe_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS platform_announcements (
    id                  UUID PRIMARY KEY,
    tenant_id           UUID REFERENCES tenants(id) ON DELETE CASCADE,
    location_id         VARCHAR(64) NOT NULL DEFAULT 'ALL',
    venue_name          VARCHAR(180) NOT NULL,
    city                VARCHAR(80) NOT NULL DEFAULT 'Toàn quốc',
    target_roles        VARCHAR(120) NOT NULL DEFAULT 'ALL',
    category            VARCHAR(32) NOT NULL,
    severity            VARCHAR(16) NOT NULL DEFAULT 'INFO',
    pinned              BOOLEAN NOT NULL DEFAULT false,
    title_vi            VARCHAR(220) NOT NULL,
    title_en            VARCHAR(220),
    summary_vi          TEXT NOT NULL,
    summary_en          TEXT,
    effective_window    VARCHAR(120),
    related_sport_code  VARCHAR(32),
    action_label        VARCHAR(80),
    action_target_page  VARCHAR(32),
    author_user_id      UUID,
    author_name         VARCHAR(120),
    active_from         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expires_at          TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_platform_announcements_active
    ON platform_announcements (pinned DESC, active_from DESC, created_at DESC);

CREATE TABLE IF NOT EXISTS announcement_reads (
    user_id         UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    announcement_id UUID NOT NULL REFERENCES platform_announcements(id) ON DELETE CASCADE,
    read_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (user_id, announcement_id)
);

