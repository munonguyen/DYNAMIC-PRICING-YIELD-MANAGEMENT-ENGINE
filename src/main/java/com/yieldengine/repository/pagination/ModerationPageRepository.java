package com.yieldengine.repository.pagination;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.builder.CommunityAndReviewBuilder;
import com.yieldengine.record.community.*;
import com.yieldengine.record.pagination.*;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Repository;

import java.sql.*;
import java.util.*;

@Repository
@RequiredArgsConstructor
public class ModerationPageRepository {
    private final JdbcPageReader pages;
    private final ObjectMapper json;
    private static final String POSTS =
            """

                SELECT cp.*, rg.name AS linked_group_name, tn.name AS linked_venue_name
                FROM community_posts cp
                LEFT JOIN resource_groups rg ON rg.id = cp.linked_group_id
                LEFT JOIN tenants tn ON tn.id = rg.tenant_id
                WHERE cp.status = 'PENDING_MODERATION'

            """;
    private static final String COMMENTS =
            """

                SELECT id, post_id, parent_comment_id, author_id, author_name, author_role,
                       body, status, risk_score, like_count, report_count, created_at
                FROM community_comments
                WHERE status IN ('PENDING_MODERATION', 'AUTO_HIDDEN')

            """;
    private static final String REPORTS =
            """

                SELECT mr.id, mr.target_type, mr.target_id, mr.reporter_id,
                       COALESCE(NULLIF(trim(concat_ws(' ', rep.first_name, rep.last_name)), ''), rep.username::text) AS reporter_name,
                       mr.reason_code, mr.details, mr.status, mr.created_at,
                       CASE mr.target_type
                           WHEN 'POST' THEN (SELECT cp.author_name FROM community_posts cp WHERE cp.id = mr.target_id)
                           WHEN 'COMMENT' THEN (SELECT cc.author_name FROM community_comments cc WHERE cc.id = mr.target_id)
                           WHEN 'REVIEW' THEN (SELECT cr.author_display_name FROM court_reviews cr WHERE cr.id = mr.target_id)
                       END AS target_author_name,
                       CASE mr.target_type
                           WHEN 'POST' THEN (SELECT cp.author_id FROM community_posts cp WHERE cp.id = mr.target_id)
                           WHEN 'COMMENT' THEN (SELECT cc.author_id FROM community_comments cc WHERE cc.id = mr.target_id)
                           WHEN 'REVIEW' THEN (SELECT cr.user_id FROM court_reviews cr WHERE cr.id = mr.target_id)
                       END AS target_author_id,
                       CASE mr.target_type
                           WHEN 'POST' THEN (SELECT left(COALESCE(cp.title || ' — ', '') || cp.body, 240) FROM community_posts cp WHERE cp.id = mr.target_id)
                           WHEN 'COMMENT' THEN (SELECT left(cc.body, 240) FROM community_comments cc WHERE cc.id = mr.target_id)
                           WHEN 'REVIEW' THEN (SELECT left(cr.comment_text, 240) FROM court_reviews cr WHERE cr.id = mr.target_id)
                       END AS target_excerpt,
                       CASE mr.target_type
                           WHEN 'POST' THEN (SELECT cp.status FROM community_posts cp WHERE cp.id = mr.target_id)
                           WHEN 'COMMENT' THEN (SELECT cc.status FROM community_comments cc WHERE cc.id = mr.target_id)
                           WHEN 'REVIEW' THEN (SELECT cr.status FROM court_reviews cr WHERE cr.id = mr.target_id)
                       END AS target_status
                FROM moderation_reports mr
                JOIN users rep ON rep.id = mr.reporter_id
                WHERE mr.status = 'OPEN'

            """;

    public PageResponse<CommunityPostDto> posts(PageWindow window) {
        return pages.read(
                new PageSql(POSTS, "cp.risk_score DESC,cp.created_at ASC,cp.id ASC", List.of()),
                window,
                (rs, row) -> CommunityAndReviewBuilder.fromPostResultSet(rs, json, null));
    }

    public PageResponse<CommunityCommentDto> comments(PageWindow window) {
        return pages.read(
                new PageSql(COMMENTS, "risk_score DESC,created_at ASC,id ASC", List.of()),
                window,
                (rs, row) -> comment(rs));
    }

    public PageResponse<ModerationReportDto> reports(PageWindow window) {
        return pages.read(
                new PageSql(REPORTS, "mr.created_at ASC,mr.id ASC", List.of()),
                window,
                (rs, row) ->
                        new ModerationReportDto(
                                rs.getObject("id", UUID.class),
                                rs.getString("target_type"),
                                rs.getObject("target_id", UUID.class),
                                rs.getObject("reporter_id", UUID.class),
                                rs.getString("reporter_name"),
                                rs.getString("target_author_name"),
                                rs.getObject("target_author_id", UUID.class),
                                rs.getString("target_excerpt"),
                                rs.getString("target_status"),
                                rs.getString("reason_code"),
                                rs.getString("details"),
                                rs.getString("status"),
                                rs.getTimestamp("created_at").toInstant()));
    }

    private static CommunityCommentDto comment(ResultSet rs) throws SQLException {
        return new CommunityCommentDto(
                rs.getObject("id", UUID.class),
                rs.getObject("post_id", UUID.class),
                rs.getObject("parent_comment_id", UUID.class),
                rs.getObject("author_id", UUID.class),
                rs.getString("author_name"),
                rs.getString("author_role"),
                rs.getString("body"),
                rs.getString("status"),
                rs.getInt("risk_score"),
                rs.getInt("like_count"),
                rs.getInt("report_count"),
                rs.getTimestamp("created_at").toInstant());
    }
}
