CREATE TABLE venue_master_floor_plans (
    tenant_id UUID PRIMARY KEY REFERENCES tenants (id) ON DELETE CASCADE,
    version INTEGER NOT NULL CHECK (version > 0),
    draft JSONB NOT NULL,
    published_plan JSONB,
    published_version INTEGER,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((published_plan IS NULL) = (published_version IS NULL)),
    CHECK (published_version > 0 AND published_version <= version)
);
