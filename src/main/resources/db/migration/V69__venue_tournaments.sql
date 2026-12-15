-- The public article contains entry rules only. Roster data stays private.
CREATE TABLE venue_tournament_entries (
    article_id VARCHAR(50) NOT NULL REFERENCES editorial_articles(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    consented_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    consent_version VARCHAR(40) NOT NULL DEFAULT 'venue-tournament-entry-v1',
    entry JSONB NOT NULL,
    PRIMARY KEY (article_id, user_id)
);
CREATE UNIQUE INDEX venue_team_once ON venue_tournament_entries(article_id, lower(btrim(entry->>'teamName')))
    WHERE entry->>'teamName' IS NOT NULL;
CREATE INDEX venue_entries_order ON venue_tournament_entries(article_id, submitted_at, user_id);
CREATE INDEX venue_entries_user ON venue_tournament_entries(user_id);
CREATE TABLE venue_news_followers (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    PRIMARY KEY (tenant_id, user_id)
);
CREATE INDEX venue_following ON venue_news_followers(user_id);
-- Removing a follow also drops undelivered posts. One recipient per post.
CREATE TABLE venue_news_delivery (
    article_id VARCHAR(50) NOT NULL REFERENCES editorial_articles(id) ON DELETE CASCADE,
    tenant_id UUID NOT NULL,
    user_id UUID NOT NULL,
    available_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    attempts INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY(article_id,user_id),
    FOREIGN KEY(tenant_id,user_id) REFERENCES venue_news_followers(tenant_id,user_id) ON DELETE CASCADE
);
CREATE INDEX venue_news_pending ON venue_news_delivery(available_at) WHERE attempts < 6;
CREATE INDEX venue_delivery_follow ON venue_news_delivery(tenant_id,user_id);
