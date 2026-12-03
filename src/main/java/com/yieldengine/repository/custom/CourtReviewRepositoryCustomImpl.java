package com.yieldengine.repository.custom;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.builder.CommunityAndReviewBuilder;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.review.CourtRatingSummaryDto;
import com.yieldengine.record.review.CourtReviewItemDto;
import com.yieldengine.record.review.EligibleBookingForReviewDto;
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
public class CourtReviewRepositoryCustomImpl implements CourtReviewRepositoryCustom {

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    @Override
    public Map<UUID, CourtRatingSummaryDto> findAllGroupSummaries() {
        Map<UUID, CourtRatingSummaryDto> result = new LinkedHashMap<>();
        jdbcTemplate.query("""
                SELECT group_id, avg_rating, avg_surface, avg_lighting, avg_service,
                       total_count, star_5_count, star_4_count, star_3_count, star_2_count, star_1_count,
                       with_comment_count, with_media_count, with_reply_count
                FROM court_rating_summaries
                """, rs -> {
            UUID gid = rs.getObject("group_id", UUID.class);
            result.put(gid, mapSummaryRow(gid, rs));
        });
        return result;
    }

    @Override
    public Optional<CourtRatingSummaryDto> findGroupSummary(UUID groupId) {
        return jdbcTemplate.query("""
                SELECT group_id, avg_rating, avg_surface, avg_lighting, avg_service,
                       total_count, star_5_count, star_4_count, star_3_count, star_2_count, star_1_count,
                       with_comment_count, with_media_count, with_reply_count
                FROM court_rating_summaries WHERE group_id = ?
                """, rs -> rs.next() ? Optional.of(mapSummaryRow(groupId, rs)) : Optional.empty(), groupId);
    }

    @Override
    public Optional<EligibleReservationRow> findReservationForReview(UUID reservationId, UUID userId) {
        return jdbcTemplate.query("""
                SELECT r.id, r.tenant_id, r.group_id, r.unit_id, r.slot_start, r.status, r.checked_in_at
                FROM reservations r
                LEFT JOIN bookings b ON b.id = r.booking_id
                WHERE r.id = ?
                  AND COALESCE(r.user_id, b.user_id) = ?
                LIMIT 1
                """, (rs, i) -> {
            Timestamp slotTs = rs.getTimestamp("slot_start");
            Timestamp checkedInTs = rs.getTimestamp("checked_in_at");
            return new EligibleReservationRow(
                    rs.getObject("id", UUID.class),
                    rs.getObject("tenant_id", UUID.class),
                    rs.getObject("group_id", UUID.class),
                    rs.getObject("unit_id", UUID.class),
                    slotTs != null ? slotTs.toInstant() : Instant.now(),
                    rs.getString("status"),
                    checkedInTs != null ? checkedInTs.toInstant() : null
            );
        }, reservationId, userId).stream().findFirst();
    }

    @Override
    public boolean reviewExistsForReservation(UUID reservationId) {
        Integer existingCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM court_reviews WHERE reservation_id = ?",
                Integer.class,
                reservationId
        );
        return existingCount != null && existingCount > 0;
    }

    @Override
    public void insertReview(
            UUID reviewId,
            UUID reservationId,
            UUID tenantId,
            UUID groupId,
            UUID unitId,
            UUID userId,
            String authorDisplayName,
            boolean anonymous,
            int overallRating,
            int surfaceRating,
            int lightingRating,
            int serviceRating,
            String quickTagsJson,
            String commentText,
            String mediaUrlsJson,
            String status,
            Instant playedAt
    ) {
        jdbcTemplate.update("""
                INSERT INTO court_reviews (
                    id, reservation_id, tenant_id, group_id, unit_id, user_id,
                    author_display_name, is_anonymous, overall_rating, surface_rating, lighting_rating, service_rating,
                    quick_tags, comment_text, media_urls, helpful_count, status, played_at
                ) VALUES (
                    ?, ?, ?, ?, ?, ?,
                    ?, ?, ?, ?, ?, ?,
                    CAST(? AS jsonb), ?, CAST(? AS jsonb), 0, ?, ?
                )
                """,
                reviewId, reservationId, tenantId, groupId, unitId, userId,
                authorDisplayName, anonymous, overallRating, surfaceRating, lightingRating, serviceRating,
                quickTagsJson, commentText, mediaUrlsJson, status, Timestamp.from(playedAt)
        );
    }

    @Override
    public Optional<ReviewEditTargetRow> findReviewForEdit(UUID reviewId) {
        return jdbcTemplate.query(
                "SELECT id, user_id, group_id, tenant_id, edit_count FROM court_reviews WHERE id = ?",
                (rs, i) -> new ReviewEditTargetRow(
                        rs.getObject("id", UUID.class),
                        rs.getObject("user_id", UUID.class),
                        rs.getObject("group_id", UUID.class),
                        rs.getObject("tenant_id", UUID.class),
                        rs.getInt("edit_count")
                ),
                reviewId
        ).stream().findFirst();
    }

    @Override
    public void updateReview(
            UUID reviewId,
            int overallRating,
            int surfaceRating,
            int lightingRating,
            int serviceRating,
            String quickTagsJson,
            String commentText,
            String mediaUrlsJson,
            boolean anonymous
    ) {
        jdbcTemplate.update("""
                UPDATE court_reviews
                SET overall_rating = ?, surface_rating = ?, lighting_rating = ?, service_rating = ?,
                    quick_tags = CAST(? AS jsonb), comment_text = ?, media_urls = CAST(? AS jsonb),
                    is_anonymous = ?, edit_count = edit_count + 1, updated_at = now()
                WHERE id = ?
                """,
                overallRating, surfaceRating, lightingRating, serviceRating,
                quickTagsJson, commentText, mediaUrlsJson, anonymous, reviewId
        );
    }

    @Override
    public Optional<UUID> findVisibleReviewGroupId(UUID reviewId) {
        return jdbcTemplate.query(
                "SELECT group_id FROM court_reviews WHERE id = ? AND status <> 'HIDDEN_BY_MOD'",
                (rs, i) -> rs.getObject("group_id", UUID.class),
                reviewId
        ).stream().findFirst();
    }

    @Override
    public int deleteHelpfulVote(UUID reviewId, UUID userId) {
        return jdbcTemplate.update(
                "DELETE FROM court_review_helpful_votes WHERE review_id = ? AND user_id = ?",
                reviewId, userId
        );
    }

    @Override
    public void insertHelpfulVoteIfAbsent(UUID reviewId, UUID userId) {
        jdbcTemplate.update(
                "INSERT INTO court_review_helpful_votes (review_id, user_id) VALUES (?, ?) ON CONFLICT DO NOTHING",
                reviewId, userId
        );
    }

    @Override
    public int countAndSyncHelpfulVotes(UUID reviewId) {
        Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM court_review_helpful_votes WHERE review_id = ?",
                Integer.class,
                reviewId
        );
        int helpfulCount = count != null ? count : 0;
        jdbcTemplate.update("UPDATE court_reviews SET helpful_count = ? WHERE id = ?", helpfulCount, reviewId);
        return helpfulCount;
    }

    @Override
    public List<CourtReviewItemDto> findTenantReviews(UUID tenantId, Integer star, boolean unrepliedOnly, int limit) {
        StringBuilder sql = new StringBuilder("""
                SELECT cr.*, rg.name AS group_name, u.unit_number
                FROM court_reviews cr
                JOIN resource_groups rg ON rg.id = cr.group_id
                LEFT JOIN units u ON u.id = cr.unit_id
                WHERE cr.tenant_id = ? AND cr.status <> 'HIDDEN_BY_MOD'
                """);
        List<Object> params = new ArrayList<>();
        params.add(tenantId);
        if (star != null && star >= 1 && star <= 5) {
            sql.append(" AND cr.overall_rating = ?");
            params.add(star);
        }
        if (unrepliedOnly) {
            sql.append(" AND (cr.lessor_reply IS NULL OR length(btrim(cr.lessor_reply)) = 0)");
        }
        sql.append(" ORDER BY cr.created_at DESC LIMIT ?");
        params.add(limit);

        return jdbcTemplate.query(sql.toString(), (rs, i) -> mapReviewRow(rs, false, null), params.toArray());
    }

    @Override
    public Optional<ReviewReplyTargetRow> findReviewReplyTarget(UUID reviewId) {
        return jdbcTemplate.query(
                "SELECT group_id, tenant_id, user_id FROM court_reviews WHERE id = ?",
                (rs, i) -> new ReviewReplyTargetRow(
                        rs.getObject("group_id", UUID.class),
                        rs.getObject("tenant_id", UUID.class),
                        rs.getObject("user_id", UUID.class)
                ),
                reviewId
        ).stream().findFirst();
    }

    @Override
    public void updateLessorReply(UUID reviewId, UUID managerId, String replyText) {
        jdbcTemplate.update("""
                UPDATE court_reviews
                SET lessor_reply = ?, lessor_replied_at = now(), lessor_replied_by = ?, updated_at = now()
                WHERE id = ?
                """, replyText, managerId, reviewId);
    }

    @Override
    public CourtRatingSummaryDto recomputeAndFetchGroupSummary(UUID groupId, UUID tenantId) {
        jdbcTemplate.update("""
                INSERT INTO court_rating_summaries (
                    group_id, tenant_id, avg_rating, avg_surface, avg_lighting, avg_service,
                    total_count, star_5_count, star_4_count, star_3_count, star_2_count, star_1_count,
                    with_comment_count, with_media_count, with_reply_count, updated_at
                )
                SELECT
                    ?, ?,
                    COALESCE(ROUND(AVG(overall_rating)::numeric, 2), 0.00),
                    COALESCE(ROUND(AVG(surface_rating)::numeric, 2), 0.00),
                    COALESCE(ROUND(AVG(lighting_rating)::numeric, 2), 0.00),
                    COALESCE(ROUND(AVG(service_rating)::numeric, 2), 0.00),
                    COUNT(*),
                    COUNT(*) FILTER (WHERE overall_rating = 5),
                    COUNT(*) FILTER (WHERE overall_rating = 4),
                    COUNT(*) FILTER (WHERE overall_rating = 3),
                    COUNT(*) FILTER (WHERE overall_rating = 2),
                    COUNT(*) FILTER (WHERE overall_rating = 1),
                    COUNT(*) FILTER (WHERE length(btrim(comment_text)) > 0),
                    COUNT(*) FILTER (WHERE jsonb_array_length(media_urls) > 0),
                    COUNT(*) FILTER (WHERE lessor_reply IS NOT NULL AND length(btrim(lessor_reply)) > 0),
                    now()
                FROM court_reviews
                WHERE group_id = ? AND status <> 'HIDDEN_BY_MOD'
                ON CONFLICT (group_id) DO UPDATE SET
                    avg_rating = EXCLUDED.avg_rating,
                    avg_surface = EXCLUDED.avg_surface,
                    avg_lighting = EXCLUDED.avg_lighting,
                    avg_service = EXCLUDED.avg_service,
                    total_count = EXCLUDED.total_count,
                    star_5_count = EXCLUDED.star_5_count,
                    star_4_count = EXCLUDED.star_4_count,
                    star_3_count = EXCLUDED.star_3_count,
                    star_2_count = EXCLUDED.star_2_count,
                    star_1_count = EXCLUDED.star_1_count,
                    with_comment_count = EXCLUDED.with_comment_count,
                    with_media_count = EXCLUDED.with_media_count,
                    with_reply_count = EXCLUDED.with_reply_count,
                    updated_at = now()
                """, groupId, tenantId, groupId);

        return findGroupSummary(groupId).orElse(CourtRatingSummaryDto.empty(groupId));
    }

    @Override
    public List<CourtReviewItemDto> findGroupReviews(
            UUID groupId,
            Integer star,
            boolean hasComment,
            boolean hasMedia,
            boolean hasReply,
            Instant cursorTime,
            UUID cursorId,
            int fetchLimit
    ) {
        StringBuilder sql = new StringBuilder("""
                SELECT cr.*, rg.name AS group_name, u.unit_number
                FROM court_reviews cr
                JOIN resource_groups rg ON rg.id = cr.group_id
                LEFT JOIN units u ON u.id = cr.unit_id
                WHERE cr.group_id = ? AND cr.status <> 'HIDDEN_BY_MOD'
                """);
        List<Object> params = new ArrayList<>();
        params.add(groupId);

        if (star != null && star >= 1 && star <= 5) {
            sql.append(" AND cr.overall_rating = ?");
            params.add(star);
        }
        if (hasComment) {
            sql.append(" AND length(btrim(cr.comment_text)) > 0");
        }
        if (hasMedia) {
            sql.append(" AND jsonb_array_length(cr.media_urls) > 0");
        }
        if (hasReply) {
            sql.append(" AND cr.lessor_reply IS NOT NULL AND length(btrim(cr.lessor_reply)) > 0");
        }

        if (cursorTime != null && cursorId != null) {
            sql.append(" AND (cr.created_at < ? OR (cr.created_at = ? AND cr.id < ?))");
            params.add(Timestamp.from(cursorTime));
            params.add(Timestamp.from(cursorTime));
            params.add(cursorId);
        }

        sql.append(" ORDER BY cr.created_at DESC, cr.id DESC LIMIT ?");
        params.add(fetchLimit);

        return jdbcTemplate.query(
                sql.toString(),
                (rs, idx) -> mapReviewRow(rs, false, null),
                params.toArray()
        );
    }

    @Override
    public List<EligibleBookingForReviewDto> findReviewableBookingsForUser(UUID userId, UUID filterGroupId) {
        StringBuilder sql = new StringBuilder("""
                SELECT r.id AS reservation_id, r.group_id, rg.name AS group_name, u.unit_number,
                       r.slot_start, r.status, cr.id AS existing_review_id
                FROM reservations r
                JOIN resource_groups rg ON rg.id = r.group_id
                JOIN units u ON u.id = r.unit_id
                LEFT JOIN bookings b ON b.id = r.booking_id
                LEFT JOIN court_reviews cr ON cr.reservation_id = r.id
                WHERE COALESCE(r.user_id, b.user_id) = ?
                  AND (r.status = 'COMPLETED' OR r.checked_in_at IS NOT NULL)
                """);
        List<Object> params = new ArrayList<>();
        params.add(userId);
        if (filterGroupId != null) {
            sql.append(" AND r.group_id = ?");
            params.add(filterGroupId);
        }
        sql.append(" ORDER BY r.slot_start DESC LIMIT 20");

        return jdbcTemplate.query(sql.toString(), (rs, i) -> {
            UUID existingReviewId = rs.getObject("existing_review_id", UUID.class);
            return new EligibleBookingForReviewDto(
                    rs.getObject("reservation_id", UUID.class),
                    rs.getObject("group_id", UUID.class),
                    rs.getString("group_name"),
                    rs.getString("unit_number"),
                    rs.getTimestamp("slot_start").toInstant(),
                    rs.getString("status"),
                    existingReviewId != null,
                    existingReviewId
            );
        }, params.toArray());
    }

    @Override
    public Set<UUID> findViewerHelpfulVoteReviewIds(UUID viewerId, List<UUID> reviewIds) {
        if (viewerId == null || reviewIds == null || reviewIds.isEmpty()) return Set.of();
        String placeholders = String.join(",", Collections.nCopies(reviewIds.size(), "?"));
        List<Object> params = new ArrayList<>();
        params.add(viewerId);
        params.addAll(reviewIds);
        return new HashSet<>(jdbcTemplate.queryForList(
                "SELECT review_id FROM court_review_helpful_votes WHERE user_id = ? AND review_id IN (" + placeholders + ")",
                UUID.class,
                params.toArray()
        ));
    }

    @Override
    public Optional<CourtReviewItemDto> findReviewById(UUID reviewId, UUID viewerId) {
        return jdbcTemplate.query("""
                SELECT cr.*, rg.name AS group_name, u.unit_number
                FROM court_reviews cr
                JOIN resource_groups rg ON rg.id = cr.group_id
                LEFT JOIN units u ON u.id = cr.unit_id
                WHERE cr.id = ?
                """, (rs, i) -> mapReviewRow(rs, false, viewerId), reviewId).stream().findFirst();
    }

    @Override
    public String resolveAuthorName(UUID userId) {
        return jdbcTemplate.query("""
                SELECT trim(concat_ws(' ', first_name, last_name)) AS full_name, username
                FROM users WHERE id = ?
                """, rs -> {
            if (rs.next()) {
                String full = rs.getString("full_name");
                if (full != null && !full.isBlank()) return full;
                return rs.getString("username");
            }
            return Messages.get("common.arenapulse_player");
        }, userId);
    }

    private CourtReviewItemDto mapReviewRow(ResultSet rs, boolean viewerHelpful, UUID viewerId) throws SQLException {
        return CommunityAndReviewBuilder.fromReviewResultSet(rs, objectMapper, viewerHelpful, viewerId);
    }

    private static CourtRatingSummaryDto mapSummaryRow(UUID groupId, ResultSet rs) throws SQLException {
        return CommunityAndReviewBuilder.fromRatingSummaryResultSet(groupId, rs);
    }
}

