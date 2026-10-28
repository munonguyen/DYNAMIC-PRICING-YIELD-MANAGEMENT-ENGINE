package com.yieldengine.record.ops;

import java.time.Instant;
import java.util.UUID;

public record ConversationSummaryResponse(
        UUID id,
        UUID tenantId,
        String venueName,
        UUID userId,
        String customerName,
        String customerPhoneLast4,
        UUID bookingId,
        String status,
        Instant lastMessageAt,
        String lastMessageBody,
        String lastSenderRole,
        long unreadCount
) {
}

