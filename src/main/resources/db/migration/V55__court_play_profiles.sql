-- Explicit lessor declarations only. Never infer playing capacity from physical court count.
CREATE TABLE court_play_profiles (
    group_id UUID PRIMARY KEY REFERENCES resource_groups(id) ON DELETE CASCADE,
    format_codes JSONB NOT NULL DEFAULT '[]'::jsonb,
    version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
    updated_by UUID NOT NULL REFERENCES users(id),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT ck_court_play_formats_array CHECK (jsonb_typeof(format_codes) = 'array' AND jsonb_array_length(format_codes) <= 8)
);
CREATE INDEX idx_court_play_profiles_formats ON court_play_profiles USING GIN (format_codes);
-- Existing courts intentionally remain undeclared; no invented sport capacity or METERED enablement.
