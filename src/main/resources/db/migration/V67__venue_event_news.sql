-- Nullable ownership keeps historical editorial articles intact. Venue event data
-- uses the existing JSON document; authorization uses these server-owned columns.
ALTER TABLE editorial_articles
    ADD COLUMN author_user_id UUID REFERENCES users(id),
    ADD COLUMN tenant_id UUID REFERENCES tenants(id);

CREATE INDEX idx_editorial_articles_author_published
    ON editorial_articles (author_user_id, published_at DESC, id DESC);
CREATE INDEX idx_editorial_articles_tenant_published
    ON editorial_articles (tenant_id, published_at DESC, id DESC)
    WHERE tenant_id IS NOT NULL;
