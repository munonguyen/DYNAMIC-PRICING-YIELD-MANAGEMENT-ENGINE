package com.yieldengine.record.review;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request payload for a venue manager/owner to post an official reply to a player review.
 */
public record LessorReplyRequest(
        @NotBlank @Size(max = 1000) String replyText
) {}

