package com.yieldengine.record.community;

import java.time.Instant;
import java.util.UUID;

/**
 * Community post comment or nested reply DTO.
 */
public record CommunityCommentDto(
        UUID id,
        UUID postId,
        UUID parentCommentId,
        UUID authorId,
        String authorName,
        String authorRole,
        String body,
        String status,
        int riskScore,
        int likeCount,
        int reportCount,
        Instant createdAt
) {}

