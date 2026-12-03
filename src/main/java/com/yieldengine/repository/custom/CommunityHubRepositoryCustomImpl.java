package com.yieldengine.repository.custom;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.builder.CommunityAndReviewBuilder;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.community.CommunityCommentDto;
import com.yieldengine.record.community.CommunityPostDto;
import com.yieldengine.record.community.UserMuteStatusDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

@Repository
@RequiredArgsConstructor
public class CommunityHubRepositoryCustomImpl implements CommunityHubRepositoryCustom {

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    @Override
    public List<CommunityPostDto> findPostsByAuthor(UUID userId) {
        return jdbcTemplate.query("""
                SELECT cp.*, rg.name AS linked_group_name, tn.name AS linked_venue_name,
                       COALESCE(NULLIF(trim(profile_author.first_name || ' ' || profile_author.last_name), ''), cp.author_name) AS current_author_name,
                       CASE WHEN pm.revision IS NOT NULL THEN '/api/v1/community/profiles/' || cp.author_id || '/media/AVATAR/' || pm.revision END AS author_avatar_url
                FROM community_posts cp
                LEFT JOIN users profile_author ON profile_author.id=cp.author_id
                LEFT JOIN user_profile_media pm ON pm.user_id=cp.author_id AND pm.kind='AVATAR'
                LEFT JOIN resource_groups rg ON rg.id = cp.linked_group_id
                LEFT JOIN tenants tn ON tn.id = rg.tenant_id
                WHERE cp.author_id = ?
                ORDER BY cp.created_at DESC
                LIMIT 40
                """, (rs, i) -> mapPostRow(rs, null), userId);
    }

    @Override
    public List<CommunityPostDto> findProfilePosts(UUID userId, boolean owner, Instant cursorTime, UUID cursorId, int fetchLimit) {
        StringBuilder sql = new StringBuilder("""
                SELECT cp.*, rg.name AS linked_group_name, tn.name AS linked_venue_name,
                       COALESCE(NULLIF(trim(profile_author.first_name || ' ' || profile_author.last_name), ''), cp.author_name) AS current_author_name,
                       CASE WHEN pm.revision IS NOT NULL THEN '/api/v1/community/profiles/' || cp.author_id || '/media/AVATAR/' || pm.revision END AS author_avatar_url
                FROM community_posts cp
                JOIN users profile_author ON profile_author.id=cp.author_id AND profile_author.status='ACTIVE'
                LEFT JOIN user_profile_media pm ON pm.user_id=cp.author_id AND pm.kind='AVATAR'
                LEFT JOIN resource_groups rg ON rg.id=cp.linked_group_id
                LEFT JOIN tenants tn ON tn.id=rg.tenant_id
                WHERE cp.author_id=?
                """);
        sql.append(owner ? " AND cp.status <> 'DELETED'" : " AND cp.status='APPROVED'");
        List<Object> parameters=new ArrayList<>();parameters.add(userId);
        if(cursorTime!=null && cursorId!=null){
            sql.append(" AND (cp.created_at < ? OR (cp.created_at = ? AND cp.id < ?))");
            parameters.add(Timestamp.from(cursorTime));parameters.add(Timestamp.from(cursorTime));parameters.add(cursorId);
        }
        sql.append(" ORDER BY cp.created_at DESC,cp.id DESC LIMIT ?");parameters.add(fetchLimit);
        return jdbcTemplate.query(sql.toString(),(rs,index)->mapPostRow(rs,null),parameters.toArray());
    }

    @Override
    public long countProfilePosts(UUID userId,boolean owner){
        Long count=jdbcTemplate.queryForObject("SELECT count(*) FROM community_posts cp JOIN users u ON u.id=cp.author_id AND u.status='ACTIVE' WHERE cp.author_id=? AND "
                +(owner ? "cp.status <> 'DELETED'" : "cp.status='APPROVED'"),Long.class,userId);
        return count==null?0L:count;
    }

    @Override
    public boolean isActiveResourceGroup(UUID groupId) {
        Integer exists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM resource_groups WHERE id = ? AND status = 'ACTIVE'",
                Integer.class,
                groupId
        );
        return exists != null && exists > 0;
    }

    @Override
    public void insertPost(
            UUID postId,
            UUID authorId,
            String authorName,
            String authorRole,
            String postType,
            String sportCode,
            String title,
            String body,
            String districtArea,
            String playTimeText,
            String skillLevel,
            int slotsNeeded,
            int slotsFilled,
            UUID linkedGroupId,
            String mediaUrlsJson,
            int riskScore,
            String riskFlagsJson
    ) {
        jdbcTemplate.update("""
                INSERT INTO community_posts (
                    id, author_id, author_name, author_role, post_type, sport_code,
                    title, body, district_area, play_time_text, skill_level,
                    slots_needed, slots_filled, match_open, linked_group_id, media_urls,
                    status, risk_score, risk_flags
                ) VALUES (
                    ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?,
                    ?, ?, true, ?, CAST(? AS jsonb),
                    'PENDING_MODERATION', ?, CAST(? AS jsonb)
                )
                """,
                postId, authorId, authorName, authorRole, postType, sportCode,
                title, body, districtArea, playTimeText, skillLevel,
                slotsNeeded, slotsFilled, linkedGroupId, mediaUrlsJson,
                riskScore, riskFlagsJson
        );
    }

    @Override
    public Optional<PostMatchRow> findPostMatchInfo(UUID postId) {
        return jdbcTemplate.query("""
                SELECT author_id, slots_needed, slots_filled, match_open
                FROM community_posts WHERE id = ?
                """, (rs, i) -> new PostMatchRow(
                rs.getObject("author_id", UUID.class),
                rs.getInt("slots_needed"),
                rs.getInt("slots_filled"),
                rs.getBoolean("match_open")
        ), postId).stream().findFirst();
    }

    @Override
    public void updatePostMatchStatus(UUID postId, int slotsFilled, boolean matchOpen) {
        jdbcTemplate.update(
                "UPDATE community_posts SET slots_filled = ?, match_open = ?, updated_at = now() WHERE id = ?",
                slotsFilled, matchOpen, postId
        );
    }

    @Override
    public List<CommunityCommentDto> findApprovedCommentsByPost(UUID postId) {
        return jdbcTemplate.query("""
                SELECT id, post_id, parent_comment_id, author_id, author_name, author_role,
                       body, status, risk_score, like_count, report_count, created_at
                FROM community_comments
                WHERE post_id = ? AND status = 'APPROVED'
                ORDER BY created_at ASC, id ASC
                LIMIT 200
                """, (rs, i) -> mapCommentRow(rs), postId);
    }

    @Override
    public Optional<PostCommentTargetRow> findPostForComment(UUID postId) {
        return jdbcTemplate.query(
                "SELECT id, status, author_id FROM community_posts WHERE id = ?",
                (rs, i) -> new PostCommentTargetRow(
                        rs.getObject("id", UUID.class),
                        rs.getString("status"),
                        rs.getObject("author_id", UUID.class)
                ),
                postId
        ).stream().findFirst();
    }

    @Override
    public boolean commentExistsInPost(UUID commentId, UUID postId) {
        Integer parentExists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM community_comments WHERE id = ? AND post_id = ?",
                Integer.class,
                commentId, postId
        );
        return parentExists != null && parentExists > 0;
    }

    @Override
    public void insertComment(
            UUID commentId,
            UUID postId,
            UUID parentCommentId,
            UUID authorId,
            String authorName,
            String authorRole,
            String body,
            String status,
            int riskScore
    ) {
        jdbcTemplate.update("""
                INSERT INTO community_comments (
                    id, post_id, parent_comment_id, author_id, author_name, author_role,
                    body, status, risk_score
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                commentId, postId, parentCommentId, authorId, authorName, authorRole,
                body, status, riskScore
        );
    }

    @Override
    public void incrementPostCommentCount(UUID postId) {
        jdbcTemplate.update(
                "UPDATE community_posts SET comment_count = comment_count + 1, updated_at = now() WHERE id = ?",
                postId
        );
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
    public int findPostCommentCount(UUID postId) {
        Integer totalComments = jdbcTemplate.queryForObject(
                "SELECT comment_count FROM community_posts WHERE id = ?",
                Integer.class,
                postId
        );
        return totalComments != null ? totalComments : 1;
    }

    @Override
    public boolean isApprovedPost(UUID postId) {
        Integer postExists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM community_posts WHERE id = ? AND status = 'APPROVED'",
                Integer.class,
                postId
        );
        return postExists != null && postExists > 0;
    }

    @Override
    public Optional<String> findViewerReactionForPost(UUID postId, UUID userId) {
        return jdbcTemplate.queryForList(
                "SELECT reaction_type FROM community_post_reactions WHERE post_id = ? AND user_id = ?",
                String.class,
                postId, userId
        ).stream().findFirst();
    }

    @Override
    public void deletePostReaction(UUID postId, UUID userId) {
        jdbcTemplate.update(
                "DELETE FROM community_post_reactions WHERE post_id = ? AND user_id = ?",
                postId, userId
        );
    }

    @Override
    public void upsertPostReaction(UUID postId, UUID userId, String reactionType) {
        jdbcTemplate.update("""
                INSERT INTO community_post_reactions (post_id, user_id, reaction_type)
                VALUES (?, ?, ?)
                ON CONFLICT (post_id, user_id) DO UPDATE SET reaction_type = EXCLUDED.reaction_type, created_at = now()
                """, postId, userId, reactionType);
    }

    @Override
    public ReactionCountsRow recomputeAndFetchPostReactionCounts(UUID postId) {
        jdbcTemplate.update("""
                WITH agg AS (
                    SELECT
                        COALESCE(COUNT(*) FILTER (WHERE reaction_type = 'LIKE'), 0)  AS like_cnt,
                        COALESCE(COUNT(*) FILTER (WHERE reaction_type = 'FIRE'), 0)  AS fire_cnt,
                        COALESCE(COUNT(*) FILTER (WHERE reaction_type = 'LOVE'), 0)  AS love_cnt,
                        COALESCE(COUNT(*) FILTER (WHERE reaction_type = 'HAHA'), 0)  AS haha_cnt,
                        COALESCE(COUNT(*) FILTER (WHERE reaction_type = 'WOW'), 0)   AS wow_cnt,
                        COALESCE(COUNT(*) FILTER (WHERE reaction_type = 'SAD'), 0)   AS sad_cnt,
                        COALESCE(COUNT(*) FILTER (WHERE reaction_type = 'ANGRY'), 0) AS angry_cnt
                    FROM community_post_reactions
                    WHERE post_id = ?
                )
                UPDATE community_posts cp SET
                    like_count  = agg.like_cnt,
                    fire_count  = agg.fire_cnt,
                    love_count  = agg.love_cnt,
                    haha_count  = agg.haha_cnt,
                    wow_count   = agg.wow_cnt,
                    sad_count   = agg.sad_cnt,
                    angry_count = agg.angry_cnt
                FROM agg
                WHERE cp.id = ?
                """, postId, postId);

        Map<String, Object> counts = jdbcTemplate.queryForMap(
                "SELECT like_count, fire_count, love_count, haha_count, wow_count, sad_count, angry_count FROM community_posts WHERE id = ?",
                postId
        );
        return new ReactionCountsRow(
                ((Number) counts.get("like_count")).intValue(),
                ((Number) counts.get("fire_count")).intValue(),
                ((Number) counts.get("love_count")).intValue(),
                ((Number) counts.get("haha_count")).intValue(),
                ((Number) counts.get("wow_count")).intValue(),
                ((Number) counts.get("sad_count")).intValue(),
                ((Number) counts.get("angry_count")).intValue()
        );
    }

    @Override
    public boolean reportTargetExists(String targetType, UUID targetId) {
        String sql = switch (targetType) {
            case "POST" -> "SELECT COUNT(*) FROM community_posts WHERE id = ?";
            case "COMMENT" -> "SELECT COUNT(*) FROM community_comments WHERE id = ?";
            case "REVIEW" -> "SELECT COUNT(*) FROM court_reviews WHERE id = ?";
            default -> throw new IllegalArgumentException(Messages.get("community.report_target_invalid"));
        };
        Integer count = jdbcTemplate.queryForObject(sql, Integer.class, targetId);
        return count != null && count > 0;
    }

    @Override
    public int insertModerationReportIfAbsent(
            UUID reportId,
            String targetType,
            UUID targetId,
            UUID reporterId,
            String reasonCode,
            String details
    ) {
        return jdbcTemplate.update("""
                INSERT INTO moderation_reports (id, target_type, target_id, reporter_id, reason_code, details)
                VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (target_type, target_id, reporter_id) DO NOTHING
                """, reportId, targetType, targetId, reporterId, reasonCode, details);
    }

    @Override
    public void incrementPostReportCount(UUID postId) {
        jdbcTemplate.update("UPDATE community_posts SET report_count = report_count + 1 WHERE id = ?", postId);
    }

    @Override
    public Optional<CommentReportStateRow> incrementAndFetchCommentReportState(UUID commentId) {
        jdbcTemplate.update("UPDATE community_comments SET report_count = report_count + 1 WHERE id = ?", commentId);
        return jdbcTemplate.query(
                "SELECT post_id, report_count, status FROM community_comments WHERE id = ?",
                (rs, i) -> new CommentReportStateRow(
                        rs.getObject("post_id", UUID.class),
                        rs.getInt("report_count"),
                        rs.getString("status")
                ),
                commentId
        ).stream().findFirst();
    }

    @Override
    public void autoHideComment(UUID commentId) {
        jdbcTemplate.update("UPDATE community_comments SET status = 'AUTO_HIDDEN' WHERE id = ?", commentId);
    }

    @Override
    public int countOpenReviewReports(UUID reviewId) {
        Integer reportCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM moderation_reports WHERE target_type = 'REVIEW' AND target_id = ? AND status = 'OPEN'",
                Integer.class,
                reviewId
        );
        return reportCount != null ? reportCount : 0;
    }

    @Override
    public void markReviewReportedIfVisible(UUID reviewId, String reasonCode) {
        jdbcTemplate.update(
                "UPDATE court_reviews SET status = 'REPORTED', report_reason = ? WHERE id = ? AND status = 'VISIBLE'",
                reasonCode,
                reviewId
        );
    }

    @Override
    public Optional<UUID> findReviewGroupId(UUID reviewId) {
        return jdbcTemplate.query(
                "SELECT group_id FROM court_reviews WHERE id = ?",
                (rs, i) -> rs.getObject("group_id", UUID.class),
                reviewId
        ).stream().findFirst();
    }

    @Override
    public UserMuteStatusDto loadUserSafety(UUID userId) {
        if (userId == null) {
            return new UserMuteStatusDto(false, null, null, 0, 0);
        }
        return jdbcTemplate.query("""
                SELECT muted_until, mute_reason, strike_count, approved_post_count
                FROM user_community_profiles WHERE user_id = ?
                """, rs -> {
            if (!rs.next()) {
                return new UserMuteStatusDto(false, null, null, 0, 0);
            }
            Timestamp mutedTs = rs.getTimestamp("muted_until");
            Instant mutedUntil = mutedTs != null ? mutedTs.toInstant() : null;
            boolean isMuted = mutedUntil != null && mutedUntil.isAfter(Instant.now());
            return new UserMuteStatusDto(
                    isMuted,
                    mutedUntil,
                    rs.getString("mute_reason"),
                    rs.getInt("strike_count"),
                    rs.getInt("approved_post_count")
            );
        }, userId);
    }

    @Override
    public Optional<CommunityPostDto> findPostById(UUID postId) {
        return jdbcTemplate.query("""
                SELECT cp.*, rg.name AS linked_group_name, tn.name AS linked_venue_name,
                       COALESCE(NULLIF(trim(profile_author.first_name || ' ' || profile_author.last_name), ''), cp.author_name) AS current_author_name,
                       CASE WHEN pm.revision IS NOT NULL THEN '/api/v1/community/profiles/' || cp.author_id || '/media/AVATAR/' || pm.revision END AS author_avatar_url
                FROM community_posts cp
                LEFT JOIN users profile_author ON profile_author.id=cp.author_id
                LEFT JOIN user_profile_media pm ON pm.user_id=cp.author_id AND pm.kind='AVATAR'
                LEFT JOIN resource_groups rg ON rg.id = cp.linked_group_id
                LEFT JOIN tenants tn ON tn.id = rg.tenant_id
                WHERE cp.id = ?
                """, (rs, i) -> mapPostRow(rs, null), postId).stream().findFirst();
    }

    @Override
    public void recomputePostCommentCount(UUID postId) {
        jdbcTemplate.update("""
                UPDATE community_posts
                SET comment_count = (
                    SELECT COUNT(*) FROM community_comments WHERE post_id = ? AND status = 'APPROVED'
                )
                WHERE id = ?
                """, postId, postId);
    }

    @Override
    public List<CommunityPostDto> findPublicApprovedPosts(
            String sportCode,
            String postType,
            String searchQuery,
            Instant cursorTime,
            UUID cursorId,
            int fetchLimit
    ) {
        StringBuilder sql = new StringBuilder("""
                SELECT cp.*, rg.name AS linked_group_name, tn.name AS linked_venue_name,
                       COALESCE(NULLIF(trim(profile_author.first_name || ' ' || profile_author.last_name), ''), cp.author_name) AS current_author_name,
                       CASE WHEN pm.revision IS NOT NULL THEN '/api/v1/community/profiles/' || cp.author_id || '/media/AVATAR/' || pm.revision END AS author_avatar_url
                FROM community_posts cp
                LEFT JOIN users profile_author ON profile_author.id=cp.author_id
                LEFT JOIN user_profile_media pm ON pm.user_id=cp.author_id AND pm.kind='AVATAR'
                LEFT JOIN resource_groups rg ON rg.id = cp.linked_group_id
                LEFT JOIN tenants tn ON tn.id = rg.tenant_id
                WHERE cp.status = 'APPROVED'
                """);
        List<Object> params = new ArrayList<>();

        if (!"ALL".equals(sportCode)) {
            sql.append(" AND cp.sport_code = ?");
            params.add(sportCode);
        }
        if (!"ALL".equals(postType)) {
            sql.append(" AND cp.post_type = ?");
            params.add(postType);
        }
        if (searchQuery != null && !searchQuery.isEmpty()) {
            sql.append(" AND (cp.title ILIKE ? OR cp.body ILIKE ? OR COALESCE(cp.district_area, '') ILIKE ?)");
            String like = "%" + searchQuery + "%";
            params.add(like);
            params.add(like);
            params.add(like);
        }

        if (cursorTime != null && cursorId != null) {
            sql.append(" AND (cp.published_at < ? OR (cp.published_at = ? AND cp.id < ?))");
            params.add(Timestamp.from(cursorTime));
            params.add(Timestamp.from(cursorTime));
            params.add(cursorId);
        }

        sql.append(" ORDER BY cp.published_at DESC NULLS LAST, cp.id DESC LIMIT ?");
        params.add(fetchLimit);

        return jdbcTemplate.query(sql.toString(), (rs, idx) -> mapPostRow(rs, null), params.toArray());
    }

    @Override
    public Map<UUID, String> findViewerReactions(UUID viewerId, List<UUID> postIds) {
        if (viewerId == null || postIds == null || postIds.isEmpty()) return Map.of();
        String placeholders = String.join(",", Collections.nCopies(postIds.size(), "?"));
        List<Object> params = new ArrayList<>();
        params.add(viewerId);
        params.addAll(postIds);
        Map<UUID, String> map = new HashMap<>();
        jdbcTemplate.query(
                "SELECT post_id, reaction_type FROM community_post_reactions WHERE user_id = ? AND post_id IN (" + placeholders + ")",
                rs -> {
                    map.put(rs.getObject("post_id", UUID.class), rs.getString("reaction_type"));
                },
                params.toArray()
        );
        return map;
    }

    @Override
    public String resolveAuthorName(UUID userId, String fallback) {
        return jdbcTemplate.query("""
                SELECT left(trim(concat_ws(' ', first_name, last_name)),120) AS full_name, username
                FROM users WHERE id = ?
                """, rs -> {
            if (rs.next()) {
                String full = rs.getString("full_name");
                if (full != null && !full.isBlank()) return full;
                return rs.getString("username");
            }
            return fallback != null ? fallback : Messages.get("common.player");
        }, userId);
    }

    private CommunityPostDto mapPostRow(ResultSet rs, String viewerReaction) throws SQLException {
        return CommunityAndReviewBuilder.fromPostResultSet(rs, objectMapper, viewerReaction).toBuilder()
                .authorName(rs.getString("current_author_name"))
                .authorAvatarUrl(rs.getString("author_avatar_url"))
                .build();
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

