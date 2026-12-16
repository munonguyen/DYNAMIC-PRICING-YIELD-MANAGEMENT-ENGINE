package com.yieldengine.repository.custom;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class EditorialArticleRepositoryCustomImpl implements EditorialArticleRepositoryCustom {

    private final JdbcTemplate jdbc;

    public static final String FEED = """
            SELECT CASE WHEN content->'event'->'registration'->>'mode' IS NOT NULL
                THEN jsonb_set(content, '{event,registered}', to_jsonb((SELECT count(*) FROM venue_tournament_entries r
                    WHERE r.article_id=a.id))) ELSE content END AS content
            FROM editorial_articles a
            """;

    @Override
    public List<String> findLatestContents(int limit) {
        return jdbc.query(FEED + """
                WHERE a.id IN (SELECT id FROM editorial_articles ORDER BY published_at DESC,id DESC LIMIT ?)
                   OR (content->>'category' IN ('MATCH','TOURNAMENT') AND content->'event'->>'status'='SCHEDULED'
                       AND (content->'event'->>'endsAt')::timestamptz >= now()-interval '1 day')
                ORDER BY published_at DESC,id DESC
                """, (rs, i) -> rs.getString(1), limit);
    }

    @Override
    public Optional<String> findContentBySlug(String slug) {
        return jdbc.query(FEED + " WHERE slug = ?",
                (rs, i) -> rs.getString(1), slug).stream().findFirst();
    }

    @Override
    public Optional<String> findContentById(String id) {
        return jdbc.query(FEED + " WHERE a.id=?", (rs, i) -> rs.getString(1), id).stream().findFirst();
    }

    @Override
    public void insertArticle(String id, String slug, Instant publishedAt, String contentJson, UUID authorUserId, UUID tenantId) {
        jdbc.update("""
                INSERT INTO editorial_articles (id, slug, published_at, content, author_user_id, tenant_id)
                VALUES (?, ?, ?, CAST(? AS jsonb), ?, ?)
                """, id, slug, Timestamp.from(publishedAt), contentJson, authorUserId, tenantId);
    }

    @Override
    public List<String> findLatestContentsByAuthor(UUID authorUserId, int limit) {
        return jdbc.query(FEED + """
                WHERE author_user_id = ?
                ORDER BY published_at DESC, id DESC LIMIT ?
                """, (rs, i) -> rs.getString(1), authorUserId, limit);
    }

    @Override
    public List<String> findLatestEventContentsByTenants(List<UUID> tenantIds, int limit) {
        if (tenantIds == null || tenantIds.isEmpty()) return List.of();
        String placeholders = String.join(",", java.util.Collections.nCopies(tenantIds.size(), "?"));
        var args = new java.util.ArrayList<Object>(tenantIds);
        args.add(limit);
        return jdbc.query(FEED + " WHERE a.tenant_id IN (" + placeholders + ")"
                        + " AND content->>'category' IN ('MATCH','TOURNAMENT','NOTICE')"
                        + " ORDER BY a.published_at DESC,a.id DESC LIMIT ?",
                (rs, i) -> rs.getString(1), args.toArray());
    }

    @Override
    public Optional<Authorship> findAuthorshipBySlug(String slug) {
        return jdbc.query("""
                SELECT author_user_id, tenant_id FROM editorial_articles WHERE slug = ? FOR UPDATE
                """, (rs, i) -> new Authorship(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class)), slug)
                .stream().findFirst();
    }

    @Override
    public void updateContent(String slug, String contentJson, UUID tenantId) {
        jdbc.update("UPDATE editorial_articles SET content = CAST(? AS jsonb), tenant_id = ? WHERE slug = ?",
                contentJson, tenantId, slug);
    }
}

