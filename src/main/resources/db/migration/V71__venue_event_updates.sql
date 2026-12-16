-- Signup updates must reach entrants even if they do not follow the venue.
-- Queue writes share the article transaction. Delivery retries are idempotent.
CREATE TABLE venue_event_updates (
    revision_id UUID NOT NULL,
    article_id VARCHAR(50) NOT NULL REFERENCES editorial_articles(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    change_kind VARCHAR(12) NOT NULL CHECK (change_kind IN ('UPDATED', 'CANCELLED')),
    title TEXT NOT NULL,
    slug TEXT NOT NULL,
    available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    attempts INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (revision_id, user_id)
);
CREATE INDEX venue_event_updates_pending ON venue_event_updates(available_at) WHERE attempts < 6;
