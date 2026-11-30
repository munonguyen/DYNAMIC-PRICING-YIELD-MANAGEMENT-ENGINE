package com.yieldengine.record.community;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/**
 * Request payload to add a top-level comment or threaded reply under a community post.
 */
public record CreateCommentRequest(
        UUID parentCommentId,
        @NotBlank @Size(max = 1000) String body
) {}

