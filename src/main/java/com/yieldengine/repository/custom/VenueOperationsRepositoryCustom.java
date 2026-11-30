package com.yieldengine.repository.custom;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public interface VenueOperationsRepositoryCustom {

    Instant currentDbTime();

    RevenueRow loadRevenue(
            UUID tenantId,
            Instant now,
            Instant todayStart,
            Instant weekStart,
            Instant monthStart,
            Instant revenueStart
    );

    RevenueRow loadCounterRevenue(UUID tenantId, Instant now, Instant todayStart,
                                 Instant weekStart, Instant monthStart, Instant revenueStart);

    List<DayActivityRow> loadWeeklyActivity(
            UUID tenantId,
            LocalDate monday,
            String zoneId,
            Instant weekStart,
            Instant weekEnd,
            Instant now
    );

    List<CourtUnitRow> findActiveCourtUnits(UUID tenantId, Instant asOf);

    record RevenueRow(long today, long week, long month) {}

    record DayActivityRow(LocalDate day, long scheduled, long arrivals) {}

    record CourtUnitRow(UUID id, UUID groupId, String groupName, String unitNumber, boolean unavailable) {}
}

