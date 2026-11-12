ALTER TABLE outbox_events
    ADD COLUMN next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    ADD COLUMN failed_at TIMESTAMPTZ,
    ADD COLUMN last_error_code VARCHAR(100);

CREATE INDEX idx_outbox_ready_to_relay
    ON outbox_events (next_attempt_at, id)
    WHERE published_at IS NULL AND failed_at IS NULL;
