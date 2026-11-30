package com.yieldengine.record.marketplace;

import java.time.Instant;

/**
 * Compact per-court availability & pricing summary computed directly in PostgreSQL
 * so catalog cards scale cleanly to 1,000+ venues without rendering long slot lists.
 */
public record ListingSlotSummaryDto(
        int openSlotCount,
        int morningOpenCount,
        int afternoonOpenCount,
        int eveningOpenCount,
        int maxAvailableCourts,
        Long lowestUpcomingPrice,
        Instant nextSlotStart,
        Instant nextSlotEnd,
        int nextSlotAvailable,
        Long nextSlotPrice
) {
}

