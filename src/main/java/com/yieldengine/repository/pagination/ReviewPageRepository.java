package com.yieldengine.repository.pagination;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.builder.CommunityAndReviewBuilder;
import com.yieldengine.record.pagination.*;
import com.yieldengine.record.review.CourtReviewItemDto;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class ReviewPageRepository {
    private final JdbcPageReader pages;
    private final ObjectMapper json;

    public PageResponse<CourtReviewItemDto> reviews(
            UUID tenant, Integer star, boolean unreplied, PageWindow window) {
        if (star != null && (star < 1 || star > 5))
            throw new IllegalArgumentException("star must be 1..5");
        String body =
                """
                SELECT cr.*,rg.name AS group_name,u.unit_number FROM court_reviews cr
                JOIN resource_groups rg ON rg.id=cr.group_id
                LEFT JOIN units u ON u.id=cr.unit_id
                WHERE cr.status<>'HIDDEN_BY_MOD'
                """;
        if (unreplied) body += " AND (cr.lessor_reply IS NULL OR length(btrim(cr.lessor_reply))=0)";
        var query =
                new PageFilters()
                        .equal("cr.tenant_id", tenant)
                        .equal("cr.overall_rating", star)
                        .apply(body, "cr.created_at DESC,cr.id DESC");
        return pages.read(
                query,
                window,
                (rs, row) -> CommunityAndReviewBuilder.fromReviewResultSet(rs, json, false, null));
    }
}
