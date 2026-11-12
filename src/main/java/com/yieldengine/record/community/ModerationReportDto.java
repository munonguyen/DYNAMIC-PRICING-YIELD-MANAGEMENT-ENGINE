package com.yieldengine.record.community;

import java.time.Instant;
import java.util.UUID;

/**
 * User-submitted report item surfaced in the MODERATOR queue.
 */
public record ModerationReportDto(
        UUID id,
        String targetType,
        UUID targetId,
        UUID reporterId,
        String reporterName,
        String targetAuthorName,
        UUID targetAuthorId,
        String targetExcerpt,
        String targetStatus,
        String reasonCode,
        String details,
        String status,
        Instant createdAt
) {}

