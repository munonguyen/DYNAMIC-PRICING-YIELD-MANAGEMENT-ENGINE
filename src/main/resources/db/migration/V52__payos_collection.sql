-- payOS collection only, not a custody/payout facility. This migration has not been deployed.
CREATE SEQUENCE payos_order_code_seq START WITH 1000000000000 MAXVALUE 9007199254740991 NO CYCLE;

CREATE TABLE payos_payment_links (
    order_code BIGINT PRIMARY KEY DEFAULT nextval('payos_order_code_seq'),
    payment_id UUID UNIQUE REFERENCES payments(id),
    reservation_id UUID,
    debt_tenant_id UUID REFERENCES tenants(id),
    channel_fingerprint VARCHAR(64) NOT NULL,
    amount BIGINT NOT NULL CHECK (amount > 0),
    description VARCHAR(9) NOT NULL,
    return_url TEXT NOT NULL,
    cancel_url TEXT NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    payment_link_id VARCHAR(100),
    account_number VARCHAR(64),
    checkout_url TEXT,
    qr_code TEXT,
    state VARCHAR(20) NOT NULL DEFAULT 'NEW' CHECK (state IN ('NEW','CREATING','READY','UNKNOWN','REJECTED')),
    initializing_until TIMESTAMPTZ,
    applied_reference VARCHAR(200),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (channel_fingerprint, payment_link_id),
    CHECK ((payment_id IS NOT NULL AND reservation_id IS NOT NULL AND debt_tenant_id IS NULL)
        OR (payment_id IS NULL AND reservation_id IS NULL AND debt_tenant_id IS NOT NULL))
);
CREATE INDEX payos_links_reservation ON payos_payment_links(reservation_id);

CREATE TABLE payos_webhook_events (
    id UUID PRIMARY KEY,
    channel_fingerprint VARCHAR(64) NOT NULL,
    reference VARCHAR(200) NOT NULL,
    order_code BIGINT NOT NULL,
    reservation_id UUID,
    amount BIGINT NOT NULL,
    payload_digest VARCHAR(64) NOT NULL,
    outcome VARCHAR(25) NOT NULL CHECK (outcome IN ('RECEIVED','APPLIED','REVIEW_REQUIRED')),
    reason VARCHAR(64),
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    resolved_at TIMESTAMPTZ,
    resolved_by UUID REFERENCES users(id),
    resolution_note VARCHAR(500),
    UNIQUE (channel_fingerprint, reference)
);
CREATE INDEX payos_events_review ON payos_webhook_events(outcome, received_at DESC);
CREATE INDEX payos_events_reservation ON payos_webhook_events(reservation_id, order_code, outcome);
