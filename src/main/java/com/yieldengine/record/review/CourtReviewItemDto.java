package com.yieldengine.record.review;

import lombok.Builder;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Individual Shopee-style verified court review item with sub-ratings, media, helpful count, and lessor reply.
 */
@Builder(toBuilder = true)
public record CourtReviewItemDto(
        UUID id,
        UUID reservationId,
        UUID groupId,
        String groupName,
        String unitNumber,
        UUID userId,
        String authorDisplayName,
        boolean anonymous,
        int overallRating,
        int surfaceRating,
        int lightingRating,
        int serviceRating,
        List<String> quickTags,
        String commentText,
        List<String> mediaUrls,
        int helpfulCount,
        boolean viewerHelpful,
        String lessorReply,
        Instant lessorRepliedAt,
        String status,
        Instant playedAt,
        Instant createdAt,
        boolean editable
) {}

