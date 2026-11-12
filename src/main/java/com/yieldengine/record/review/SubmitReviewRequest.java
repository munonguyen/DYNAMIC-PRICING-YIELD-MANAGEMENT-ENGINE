package com.yieldengine.record.review;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * Request payload to submit or update a verified player review for a completed court reservation.
 */
public record SubmitReviewRequest(
        @NotNull UUID reservationId,
        @Min(1) @Max(5) int overallRating,
        @Min(1) @Max(5) Integer surfaceRating,
        @Min(1) @Max(5) Integer lightingRating,
        @Min(1) @Max(5) Integer serviceRating,
        @Size(max = 8) List<String> quickTags,
        @Size(max = 1500) String commentText,
        @Size(max = 6) List<String> mediaUrls,
        Boolean anonymous
) {}

