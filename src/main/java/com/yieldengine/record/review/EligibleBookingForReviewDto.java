package com.yieldengine.record.review;

import java.time.Instant;
import java.util.UUID;

/**
 * Represents a completed or checked-in booking eligible for verified review submission.
 */
public record EligibleBookingForReviewDto(
        UUID reservationId,
        UUID groupId,
        String groupName,
        String unitNumber,
        Instant slotStart,
        String status,
        boolean alreadyReviewed,
        UUID existingReviewId
) {}

