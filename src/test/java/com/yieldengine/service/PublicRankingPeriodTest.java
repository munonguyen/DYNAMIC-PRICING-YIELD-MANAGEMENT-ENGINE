package com.yieldengine.service;

import org.junit.jupiter.api.Test;

import java.time.Instant;

import static org.junit.jupiter.api.Assertions.assertEquals;

class PublicRankingPeriodTest {
    @Test
    void weeklyAndMonthlyWindowsBeginAtVietnamMidnight() {
        Instant before = Instant.parse("2026-11-30T16:59:59Z");
        Instant after = Instant.parse("2026-11-30T17:00:00Z");

        assertEquals(Instant.parse("2026-11-29T17:00:00Z"),
                PublicRankingService.periodStart(PublicRankingService.Period.WEEK, before));
        assertEquals(Instant.parse("2026-11-29T17:00:00Z"),
                PublicRankingService.periodStart(PublicRankingService.Period.WEEK, after));
        assertEquals(Instant.parse("2026-10-31T17:00:00Z"),
                PublicRankingService.periodStart(PublicRankingService.Period.MONTH, before));
        assertEquals(after, PublicRankingService.periodStart(PublicRankingService.Period.MONTH, after));
    }
}
