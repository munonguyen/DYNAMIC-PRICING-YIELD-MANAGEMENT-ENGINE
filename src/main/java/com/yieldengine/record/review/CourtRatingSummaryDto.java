package com.yieldengine.record.review;

import lombok.Builder;

import java.util.UUID;

/**
 * O(1) pre-aggregated Shopee-style star rating summary for a court group.
 */
@Builder
public record CourtRatingSummaryDto(
        UUID groupId,
        double avgRating,
        double avgSurface,
        double avgLighting,
        double avgService,
        int totalCount,
        int star5Count,
        int star4Count,
        int star3Count,
        int star2Count,
        int star1Count,
        int withCommentCount,
        int withMediaCount,
        int withReplyCount
) {
    public static CourtRatingSummaryDto empty(UUID groupId) {
        return CourtRatingSummaryDto.builder().groupId(groupId).build();
    }
}

