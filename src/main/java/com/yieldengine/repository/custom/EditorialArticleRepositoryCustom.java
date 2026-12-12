package com.yieldengine.repository.custom;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EditorialArticleRepositoryCustom {

    List<String> findLatestContents(int limit);

    Optional<String> findContentBySlug(String slug);

    void insertArticle(String id, String slug, Instant publishedAt, String contentJson, UUID authorUserId, UUID tenantId);

    List<String> findLatestContentsByAuthor(UUID authorUserId, int limit);

    Optional<Authorship> findAuthorshipBySlug(String slug);

    void updateContent(String slug, String contentJson, UUID tenantId);

    record Authorship(UUID authorUserId, UUID tenantId) {}
}

