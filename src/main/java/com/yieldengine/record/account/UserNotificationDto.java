package com.yieldengine.record.account;

import lombok.Builder;

import java.time.Instant;
import java.util.UUID;

/**
 * Personal user notification DTO backed by MongoDB {@code user_notifications} or PostgreSQL fallback.
 */
@Builder
public record UserNotificationDto(
        UUID id,
        String category,
        String title,
        String body,
        UUID reservationId,
        String targetTab,
        boolean read,
        Instant readAt,
        Instant createdAt,
        String roleScope,
        String priority,
        String targetPage,
        String entityType,
        String entityId
) {
}
