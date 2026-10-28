package com.yieldengine.record.account;

import java.time.Instant;
import java.util.UUID;

/**
 * Personal user notification DTO backed by user_notifications table.
 */
public record UserNotificationDto(
        UUID id,
        String category,
        String title,
        String body,
        UUID reservationId,
        String targetTab,
        boolean read,
        Instant readAt,
        Instant createdAt
) {
}

