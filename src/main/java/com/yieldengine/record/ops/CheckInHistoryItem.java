package com.yieldengine.record.ops;

import lombok.Builder;

import java.time.Instant;
import java.util.UUID;

@Builder
public record CheckInHistoryItem(
        UUID checkInId,
        UUID reservationId,
        String orderId,
        UUID groupId,
        String groupName,
        String groupCheckinMode,
        String unitNumber,
        String customerName,
        String customerPhoneLast4,
        String method,
        UUID qrJti,
        String scannedByName,
        Instant slotStart,
        Instant scannedAt
) {
}

