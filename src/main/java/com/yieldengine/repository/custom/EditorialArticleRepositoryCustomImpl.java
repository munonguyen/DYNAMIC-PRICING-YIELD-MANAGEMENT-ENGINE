package com.yieldengine.repository.custom;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

@Repository
@RequiredArgsConstructor
public class EditorialArticleRepositoryCustomImpl implements EditorialArticleRepositoryCustom {

    private final JdbcTemplate jdbc;

    @Override
    public List<String> findLatestContents(int limit) {
        return jdbc.query("""
                SELECT content FROM editorial_articles ORDER BY published_at DESC, id DESC LIMIT ?
                """, (rs, i) -> rs.getString(1), limit);
    }

    @Override
    public Optional<String> findContentBySlug(String slug) {
        return jdbc.query("SELECT content FROM editorial_articles WHERE slug = ?",
                (rs, i) -> rs.getString(1), slug).stream().findFirst();
    }

    @Override
    public void insertArticle(String id, String slug, Instant publishedAt, String contentJson) {
        jdbc.update("""
                INSERT INTO editorial_articles (id, slug, published_at, content) VALUES (?, ?, ?, CAST(? AS jsonb))
                """, id, slug, Timestamp.from(publishedAt), contentJson);
    }
}

