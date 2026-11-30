package com.yieldengine.repository.custom;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface EditorialArticleRepositoryCustom {

    List<String> findLatestContents(int limit);

    Optional<String> findContentBySlug(String slug);

    void insertArticle(String id, String slug, Instant publishedAt, String contentJson);
}

