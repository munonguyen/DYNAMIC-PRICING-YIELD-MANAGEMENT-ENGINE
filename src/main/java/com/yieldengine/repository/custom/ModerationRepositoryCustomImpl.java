package com.yieldengine.repository.custom;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.builder.CommunityAndReviewBuilder;
import com.yieldengine.record.community.CommunityCommentDto;
import com.yieldengine.record.community.CommunityPostDto;
import com.yieldengine.record.community.ModerationReportDto;
import com.yieldengine.record.community.ToxicKeywordDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class ModerationRepositoryCustomImpl implements ModerationRepositoryCustom {

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    @Override
    public long countPendingPosts() {
        return count("SELECT COUNT(*) FROM community_posts WHERE status = 'PENDING_MODERATION'");
    }

    @Override
    public long countHeldComments() {
        return count("SELECT COUNT(*) FROM community_comments WHERE status IN ('PENDING_MODERATION', 'AUTO_HIDDEN')");
    }

    @Override
    public long countOpenReports() {
        return count("SELECT COUNT(*) FROM moderation_reports WHERE status = 'OPEN'");
    }

    @Override
    public long countActiveKeywords() {
        return count("SELECT COUNT(*) FROM toxic_keyword_rules WHERE active = true");
    }

    @Override
    public long countMutedUsers() {
        return count("SELECT COUNT(*) FROM user_community_profiles WHERE muted_until > now()");
    }

    @Override
    public List<CommunityPostDto> findPendingPosts(int limit) {
        return jdbcTemplate.query("""
                SELECT cp.*, rg.name AS linked_group_name, tn.name AS linked_venue_name
                FROM community_posts cp
                LEFT JOIN resource_groups rg ON rg.id = cp.linked_group_id
                LEFT JOIN tenants tn ON tn.id = rg.tenant_id
                WHERE cp.status = 'PENDING_MODERATION'
                ORDER BY cp.risk_score DESC, cp.created_at ASC
                LIMIT ?
                """, (rs, i) -> mapPostRow(rs), limit);
    }

    @Override
    public List<CommunityCommentDto> findFlaggedComments(int limit) {
        return jdbcTemplate.query("""
                SELECT id, post_id, parent_comment_id, author_id, author_name, author_role,
                       body, status, risk_score, like_count, report_count, created_at
                FROM community_comments
                WHERE status IN ('PENDING_MODERATION', 'AUTO_HIDDEN')
                ORDER BY risk_score DESC, created_at ASC
                LIMIT ?
                """, (rs, i) -> mapCommentRow(rs), limit);
    }

    @Override
    public List<ModerationReportDto> findOpenReports(int limit) {
        return jdbcTemplate.query("""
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
                ORDER BY mr.created_at ASC
                LIMIT ?
                """, (rs, i) -> new ModerationReportDto(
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
                rs.getTimestamp("created_at").toInstant()
        ), limit);
    }

    @Override
    public void approvePost(UUID postId, UUID moderatorId, String note) {
        jdbcTemplate.update("""
                UPDATE community_posts
                SET status = 'APPROVED',
                    published_at = COALESCE(published_at, now()),
                    moderated_by = ?, moderated_at = now(), moderation_note = ?, updated_at = now()
                WHERE id = ?
                """, moderatorId, note, postId);
    }

    @Override
    public Optional<PostState> lockPostState(UUID postId) {
        return jdbcTemplate.query("SELECT author_id, status FROM community_posts WHERE id=? FOR UPDATE",
                (rs, row) -> new PostState(rs.getObject("author_id", UUID.class), rs.getString("status")),
                postId).stream().findFirst();
    }

    @Override
    public void refreshApprovedPostCount(UUID authorId) {
        // Serialize decisions on different posts of one author before reading the count.
        jdbcTemplate.update("INSERT INTO user_community_profiles(user_id) VALUES(?) ON CONFLICT DO NOTHING", authorId);
        jdbcTemplate.queryForObject("SELECT user_id FROM user_community_profiles WHERE user_id=? FOR UPDATE", UUID.class, authorId);
        jdbcTemplate.update("""
                UPDATE user_community_profiles SET approved_post_count=(
                    SELECT count(*) FROM community_posts WHERE author_id=? AND status='APPROVED'
                ), updated_at=now() WHERE user_id=?
                """, authorId, authorId);
    }

    @Override
    public void rejectOrHidePost(UUID postId, String status, UUID moderatorId, String note) {
        jdbcTemplate.update("""
                UPDATE community_posts
                SET status = ?, moderated_by = ?, moderated_at = now(), moderation_note = ?, updated_at = now()
                WHERE id = ?
                """, status, moderatorId, note, postId);
    }

    @Override
    public Optional<UUID> findCommentPostId(UUID commentId) {
        return jdbcTemplate.query(
                "SELECT post_id FROM community_comments WHERE id = ?",
                (rs, i) -> rs.getObject("post_id", UUID.class),
                commentId
        ).stream().findFirst();
    }

    @Override
    public void updateCommentStatus(UUID commentId, String status) {
        jdbcTemplate.update("UPDATE community_comments SET status = ? WHERE id = ?", status, commentId);
    }

    @Override
    public Optional<CommunityCommentDto> findCommentById(UUID commentId) {
        return jdbcTemplate.query("""
                SELECT id, post_id, parent_comment_id, author_id, author_name, author_role,
                       body, status, risk_score, like_count, report_count, created_at
                FROM community_comments WHERE id = ?
                """, (rs, i) -> mapCommentRow(rs), commentId).stream().findFirst();
    }

    @Override
    public Integer findPostCommentCount(UUID postId) {
        return jdbcTemplate.queryForObject(
                "SELECT comment_count FROM community_posts WHERE id = ?",
                Integer.class, postId
        );
    }

    @Override
    public Optional<ReviewScope> findReviewScope(UUID reviewId) {
        return jdbcTemplate.query(
                "SELECT group_id, tenant_id FROM court_reviews WHERE id = ?",
                (rs, i) -> new ReviewScope(
                        rs.getObject("group_id", UUID.class),
                        rs.getObject("tenant_id", UUID.class)
                ),
                reviewId
        ).stream().findFirst();
    }

    @Override
    public void updateReviewStatus(UUID reviewId, String status, String note) {
        jdbcTemplate.update(
                "UPDATE court_reviews SET status = ?, report_reason = ?, updated_at = now() WHERE id = ?",
                status, note, reviewId
        );
    }

    @Override
    public Optional<ReportTarget> findReportTarget(UUID reportId) {
        return jdbcTemplate.query(
                "SELECT target_type, target_id FROM moderation_reports WHERE id = ?",
                (rs, i) -> new ReportTarget(
                        rs.getString("target_type"),
                        rs.getObject("target_id", UUID.class)
                ),
                reportId
        ).stream().findFirst();
    }

    @Override
    public void dismissReport(UUID reportId, UUID moderatorId, String note) {
        jdbcTemplate.update("""
                UPDATE moderation_reports
                SET status = 'DISMISSED', resolved_by = ?, resolution_note = ?, resolved_at = now()
                WHERE id = ?
                """, moderatorId, note, reportId);
    }

    @Override
    public void resolveOpenReportsForTarget(String targetType, UUID targetId, UUID modId, String status, String note) {
        jdbcTemplate.update("""
                UPDATE moderation_reports
                SET status = ?, resolved_by = ?, resolution_note = ?, resolved_at = now()
                WHERE target_type = ? AND target_id = ? AND status = 'OPEN'
                """, status, modId, note, targetType, targetId);
    }

    @Override
    public void unmuteUserProfile(UUID targetUserId, UUID moderatorId) {
        jdbcTemplate.update("""
                INSERT INTO user_community_profiles (user_id, muted_until, mute_reason, muted_by, updated_at)
                VALUES (?, NULL, NULL, ?, now())
                ON CONFLICT (user_id) DO UPDATE SET
                    muted_until = NULL, mute_reason = NULL, muted_by = EXCLUDED.muted_by, updated_at = now()
                """, targetUserId, moderatorId);
    }

    @Override
    public void muteUserProfile(UUID targetUserId, Instant mutedUntil, String reason, UUID moderatorId) {
        jdbcTemplate.update("""
                INSERT INTO user_community_profiles (user_id, muted_until, mute_reason, muted_by, strike_count, updated_at)
                VALUES (?, ?, ?, ?, 1, now())
                ON CONFLICT (user_id) DO UPDATE SET
                    muted_until = EXCLUDED.muted_until,
                    mute_reason = EXCLUDED.mute_reason,
                    muted_by = EXCLUDED.muted_by,
                    strike_count = user_community_profiles.strike_count + 1,
                    updated_at = now()
                """, targetUserId, Timestamp.from(mutedUntil), reason, moderatorId);
    }

    @Override
    public void upsertKeywordRule(UUID id, String pattern, String category, String severity, boolean active, UUID moderatorId) {
        jdbcTemplate.update("""
                INSERT INTO toxic_keyword_rules (id, pattern, category, severity, active, created_by)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (pattern) DO UPDATE SET
                    category = EXCLUDED.category,
                    severity = EXCLUDED.severity,
                    active = EXCLUDED.active
                """, id, pattern, category, severity, active, moderatorId);
    }

    @Override
    public Optional<ToxicKeywordDto> findKeywordRuleByPattern(String pattern) {
        return jdbcTemplate.query("""
                SELECT id, pattern, category, severity, active FROM toxic_keyword_rules WHERE pattern = ?
                """, (rs, i) -> new ToxicKeywordDto(
                rs.getObject("id", UUID.class),
                rs.getString("pattern"),
                rs.getString("category"),
                rs.getString("severity"),
                rs.getBoolean("active")
        ), pattern).stream().findFirst();
    }

    @Override
    public int deleteKeywordRuleById(UUID ruleId) {
        return jdbcTemplate.update("DELETE FROM toxic_keyword_rules WHERE id = ?", ruleId);
    }

    private long count(String sql) {
        Long val = jdbcTemplate.queryForObject(sql, Long.class);
        return val != null ? val : 0L;
    }

    private CommunityPostDto mapPostRow(ResultSet rs) throws SQLException {
        return CommunityAndReviewBuilder.fromPostResultSet(rs, objectMapper, null);
    }

    private static CommunityCommentDto mapCommentRow(ResultSet rs) throws SQLException {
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
                rs.getTimestamp("created_at").toInstant()
        );
    }
}

