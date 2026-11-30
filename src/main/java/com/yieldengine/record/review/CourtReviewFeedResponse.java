package com.yieldengine.record.review;

import java.util.List;

/**
 * Cursor-paginated court review feed response bundled with rating summary and caller's eligible bookings.
 */
public record CourtReviewFeedResponse(
        CourtRatingSummaryDto summary,
        List<CourtReviewItemDto> items,
        String nextCursor,
        List<EligibleBookingForReviewDto> eligibleBookings
) {}

