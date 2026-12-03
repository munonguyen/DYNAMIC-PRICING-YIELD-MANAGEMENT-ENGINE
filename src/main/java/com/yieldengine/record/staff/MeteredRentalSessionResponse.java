package com.yieldengine.record.staff;

import java.time.Instant;
import java.util.UUID;

public record MeteredRentalSessionResponse(
        UUID sessionId,
        UUID reservationId,
        UUID groupId,
        UUID unitId,
        String status,
        Instant scheduledStart,
        Instant hardEndAt,
        Instant startedAt,
        Instant stoppedAt,
        Instant serverTime,
        long elapsedSeconds,
        Integer billableMinutes,
        Long hourlyRateVnd,
        Long grossRentalAmountVnd,
        Long paidAmountVnd,
        Long amountDueVnd,
        Long refundDueVnd,
        String settlementStatus,
        long version
) {
}
