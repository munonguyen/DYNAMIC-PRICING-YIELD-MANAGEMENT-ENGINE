ALTER TABLE resource_groups
    ADD COLUMN rental_mode VARCHAR(20) NOT NULL DEFAULT 'FIXED_SLOT',
    ADD COLUMN metered_hourly_rate_vnd BIGINT,
    ADD COLUMN metered_billing_increment_minutes INTEGER,
    ADD COLUMN metered_minimum_billable_minutes INTEGER;

ALTER TABLE resource_groups
    ADD CONSTRAINT chk_resource_group_rental_mode
        CHECK (rental_mode IN ('FIXED_SLOT', 'METERED')),
    ADD CONSTRAINT chk_resource_group_metered_policy
        CHECK (
            rental_mode = 'FIXED_SLOT'
            OR (
                metered_hourly_rate_vnd > 0
                AND metered_billing_increment_minutes IN (1, 15, 30, 60)
                AND metered_minimum_billable_minutes > 0
                AND metered_minimum_billable_minutes % metered_billing_increment_minutes = 0
                AND metered_minimum_billable_minutes <= max_duration_hours * 60
            )
        );

CREATE TABLE metered_rental_sessions (
    id UUID PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    group_id UUID NOT NULL REFERENCES resource_groups(id),
    reservation_id UUID NOT NULL,
    reservation_slot_start TIMESTAMPTZ NOT NULL,
    unit_id UUID NOT NULL REFERENCES units(id),
    customer_id UUID REFERENCES users(id),
    status VARCHAR(24) NOT NULL DEFAULT 'READY'
        CHECK (status IN ('READY', 'ACTIVE', 'STOPPED', 'REVIEW_REQUIRED')),
    hourly_rate_vnd BIGINT NOT NULL CHECK (hourly_rate_vnd > 0),
    billing_increment_minutes INTEGER NOT NULL
        CHECK (billing_increment_minutes IN (1, 15, 30, 60)),
    minimum_billable_minutes INTEGER NOT NULL CHECK (minimum_billable_minutes > 0),
    hard_end_at TIMESTAMPTZ NOT NULL,
    started_at TIMESTAMPTZ,
    stopped_at TIMESTAMPTZ,
    started_by UUID REFERENCES users(id),
    stopped_by UUID REFERENCES users(id),
    billable_minutes INTEGER CHECK (billable_minutes IS NULL OR billable_minutes > 0),
    gross_rental_amount_vnd BIGINT CHECK (gross_rental_amount_vnd IS NULL OR gross_rental_amount_vnd >= 0),
    paid_amount_at_stop_vnd BIGINT CHECK (paid_amount_at_stop_vnd IS NULL OR paid_amount_at_stop_vnd >= 0),
    amount_due_vnd BIGINT CHECK (amount_due_vnd IS NULL OR amount_due_vnd >= 0),
    refund_due_vnd BIGINT CHECK (refund_due_vnd IS NULL OR refund_due_vnd >= 0),
    settlement_status VARCHAR(24) NOT NULL DEFAULT 'PENDING'
        CHECK (settlement_status IN ('PENDING', 'SETTLED', 'REVIEW_REQUIRED')),
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_metered_reservation UNIQUE (reservation_id, reservation_slot_start),
    CONSTRAINT fk_metered_reservation FOREIGN KEY (reservation_id, reservation_slot_start)
        REFERENCES reservations(id, slot_start),
    CONSTRAINT chk_metered_session_times CHECK (
        (status = 'READY' AND started_at IS NULL AND stopped_at IS NULL)
        OR (status = 'ACTIVE' AND started_at IS NOT NULL AND stopped_at IS NULL)
        OR (status IN ('STOPPED', 'REVIEW_REQUIRED') AND started_at IS NOT NULL AND stopped_at IS NOT NULL)
    )
);

CREATE UNIQUE INDEX uq_metered_active_unit
    ON metered_rental_sessions(unit_id)
    WHERE status = 'ACTIVE';

CREATE INDEX idx_metered_group_status_end
    ON metered_rental_sessions(group_id, status, hard_end_at);

CREATE TABLE metered_rental_session_events (
    id UUID PRIMARY KEY,
    session_id UUID NOT NULL REFERENCES metered_rental_sessions(id),
    event_type VARCHAR(24) NOT NULL CHECK (event_type IN ('STARTED', 'STOPPED')),
    idempotency_key VARCHAR(120) NOT NULL,
    actor_id UUID NOT NULL REFERENCES users(id),
    occurred_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_metered_event_phase UNIQUE(session_id, event_type)
);

CREATE INDEX idx_metered_events_occurred_at
    ON metered_rental_session_events(occurred_at DESC);
