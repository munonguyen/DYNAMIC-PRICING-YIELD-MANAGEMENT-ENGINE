package com.yieldengine.record.account;

import java.util.UUID;

/**
 * Synchronous domain event emitted by booking/payment transactions to persist user notifications.
 */
public record AccountActivityNotificationEvent(
        UUID userId,
        String category,
        String title,
        String body,
        UUID reservationId,
        String targetTab
) {
}

