package com.yieldengine.builder;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.community.CommunityPostDto;
import com.yieldengine.record.review.CourtRatingSummaryDto;
import com.yieldengine.record.review.CourtReviewItemDto;

import lombok.AccessLevel;
import lombok.NoArgsConstructor;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Centralized builders for Community Hub & Court Review DTOs.
 */
@NoArgsConstructor(access = AccessLevel.PRIVATE)
public final class CommunityAndReviewBuilder {

    private static final TypeReference<List<String>> LIST_STRING_TYPE = new TypeReference<>() {};

    public static CommunityPostDto fromPostResultSet(ResultSet rs, ObjectMapper objectMapper, String viewerReaction)
            throws SQLException {
        Timestamp pubTs = rs.getTimestamp("published_at");
        Timestamp createdTs = rs.getTimestamp("created_at");
        return CommunityPostDto.builder()
                .id(rs.getObject("id", UUID.class))
                .authorId(rs.getObject("author_id", UUID.class))
                .authorName(rs.getString("author_name"))
                .authorRole(rs.getString("author_role"))
                .postType(rs.getString("post_type"))
                .sportCode(rs.getString("sport_code"))
                .title(rs.getString("title"))
                .body(rs.getString("body"))
                .districtArea(rs.getString("district_area"))
                .playTimeText(rs.getString("play_time_text"))
                .skillLevel(rs.getString("skill_level"))
                .slotsNeeded(rs.getInt("slots_needed"))
                .slotsFilled(rs.getInt("slots_filled"))
                .matchOpen(rs.getBoolean("match_open"))
                .linkedGroupId(rs.getObject("linked_group_id", UUID.class))
                .linkedGroupName(rs.getString("linked_group_name"))
                .linkedGroupVenueName(rs.getString("linked_venue_name"))
                .mediaUrls(fromJsonList(objectMapper, rs.getString("media_urls")))
                .status(rs.getString("status"))
                .riskScore(rs.getInt("risk_score"))
                .riskFlags(fromJsonList(objectMapper, rs.getString("risk_flags")))
                .moderationNote(rs.getString("moderation_note"))
                .likeCount(rs.getInt("like_count"))
                .fireCount(rs.getInt("fire_count"))
                .loveCount(rs.getInt("love_count"))
                .hahaCount(rs.getInt("haha_count"))
                .wowCount(rs.getInt("wow_count"))
                .sadCount(rs.getInt("sad_count"))
                .angryCount(rs.getInt("angry_count"))
                .commentCount(rs.getInt("comment_count"))
                .reportCount(rs.getInt("report_count"))
                .viewerReaction(viewerReaction)
                .publishedAt(pubTs != null ? pubTs.toInstant() : null)
                .createdAt(createdTs != null ? createdTs.toInstant() : Instant.now())
                .build();
    }

    public static CommunityPostDto withViewerReaction(CommunityPostDto post, String viewerReaction) {
        return post.toBuilder()
                .viewerReaction(viewerReaction)
                .build();
    }

    public static CourtReviewItemDto fromReviewResultSet(
            ResultSet rs,
            ObjectMapper objectMapper,
            boolean viewerHelpful,
            UUID viewerId
    ) throws SQLException {
        UUID userId = rs.getObject("user_id", UUID.class);
        boolean anon = rs.getBoolean("is_anonymous");
        String rawName = rs.getString("author_display_name");
        String publicName = anon && (viewerId == null || !viewerId.equals(userId))
                ? maskName(rawName)
                : rawName;
        Timestamp repliedTs = rs.getTimestamp("lessor_replied_at");
        Timestamp playedTs = rs.getTimestamp("played_at");
        Timestamp createdTs = rs.getTimestamp("created_at");

        return CourtReviewItemDto.builder()
                .id(rs.getObject("id", UUID.class))
                .reservationId(rs.getObject("reservation_id", UUID.class))
                .groupId(rs.getObject("group_id", UUID.class))
                .groupName(rs.getString("group_name"))
                .unitNumber(rs.getString("unit_number"))
                .userId(userId)
                .authorDisplayName(publicName)
                .anonymous(anon)
                .overallRating(rs.getInt("overall_rating"))
                .surfaceRating(rs.getInt("surface_rating"))
                .lightingRating(rs.getInt("lighting_rating"))
                .serviceRating(rs.getInt("service_rating"))
                .quickTags(fromJsonList(objectMapper, rs.getString("quick_tags")))
                .commentText(rs.getString("comment_text"))
                .mediaUrls(fromJsonList(objectMapper, rs.getString("media_urls")))
                .helpfulCount(rs.getInt("helpful_count"))
                .viewerHelpful(viewerHelpful)
                .lessorReply(rs.getString("lessor_reply"))
                .lessorRepliedAt(repliedTs != null ? repliedTs.toInstant() : null)
                .status(rs.getString("status"))
                .playedAt(playedTs != null ? playedTs.toInstant() : null)
                .createdAt(createdTs != null ? createdTs.toInstant() : Instant.now())
                .editable(viewerId != null && viewerId.equals(userId))
                .build();
    }

    public static CourtReviewItemDto withViewerOverlay(CourtReviewItemDto item, boolean viewerHelpful, UUID viewerId) {
        return item.toBuilder()
                .viewerHelpful(viewerHelpful)
                .editable(viewerId != null && viewerId.equals(item.userId()))
                .build();
    }

    public static CourtRatingSummaryDto fromRatingSummaryResultSet(UUID groupId, ResultSet rs) throws SQLException {
        return CourtRatingSummaryDto.builder()
                .groupId(groupId)
                .avgRating(rs.getDouble("avg_rating"))
                .avgSurface(rs.getDouble("avg_surface"))
                .avgLighting(rs.getDouble("avg_lighting"))
                .avgService(rs.getDouble("avg_service"))
                .totalCount(rs.getInt("total_count"))
                .star5Count(rs.getInt("star_5_count"))
                .star4Count(rs.getInt("star_4_count"))
                .star3Count(rs.getInt("star_3_count"))
                .star2Count(rs.getInt("star_2_count"))
                .star1Count(rs.getInt("star_1_count"))
                .withCommentCount(rs.getInt("with_comment_count"))
                .withMediaCount(rs.getInt("with_media_count"))
                .withReplyCount(rs.getInt("with_reply_count"))
                .build();
    }

    private static String maskName(String raw) {
        if (raw == null || raw.isBlank()) return Messages.get("review.anonymous_author");
        String t = raw.trim();
        if (t.length() <= 2) return t.charAt(0) + "***";
        return t.charAt(0) + "***" + t.substring(t.length() - 2);
    }

    private static List<String> fromJsonList(ObjectMapper objectMapper, String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, LIST_STRING_TYPE);
        } catch (Exception ex) {
            return List.of();
        }
    }
}

