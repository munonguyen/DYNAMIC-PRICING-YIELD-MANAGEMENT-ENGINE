package com.yieldengine.service;

import com.yieldengine.repository.custom.VenueOperationsRepositoryCustom;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class VenueOperationsDashboard {
    private static final ZoneId VENUE_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final VenueOperationsRepositoryCustom repository;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Snapshot load(UUID tenantId) {
        Instant asOf = repository.currentDbTime();
        LocalDate today = asOf.atZone(VENUE_ZONE).toLocalDate();
        LocalDate monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        LocalDate monthStart = today.withDayOfMonth(1);
        LocalDate revenueStart = monday.isBefore(monthStart) ? monday : monthStart;

        VenueOperationsRepositoryCustom.RevenueRow revenueRow = repository.loadRevenue(
                tenantId,
                asOf,
                boundary(today),
                boundary(monday),
                boundary(monthStart),
                boundary(revenueStart)
        );
        Revenue revenue = new Revenue(revenueRow.today(), revenueRow.week(), revenueRow.month());
        var counter = repository.loadCounterRevenue(tenantId, asOf, boundary(today), boundary(monday),
                boundary(monthStart), boundary(revenueStart));
        Revenue counterRevenue = new Revenue(counter.today(), counter.week(), counter.month());
        Revenue totalRevenue = new Revenue(revenue.today() + counter.today(),
                revenue.week() + counter.week(), revenue.month() + counter.month());

        List<DayActivity> activity = repository.loadWeeklyActivity(
                tenantId,
                monday,
                VENUE_ZONE.getId(),
                boundary(monday),
                boundary(monday.plusWeeks(1)),
                asOf
        ).stream().map(row -> new DayActivity(row.day(), row.scheduled(), row.arrivals())).toList();

        return new Snapshot(asOf, today, revenue, activity, counterRevenue, totalRevenue);
    }

    private Instant boundary(LocalDate day) {
        return day.atStartOfDay(VENUE_ZONE).toInstant();
    }

    public record Snapshot(Instant updatedAt, LocalDate today, Revenue revenue, List<DayActivity> activity,
                           Revenue counterRevenue, Revenue totalRevenue) {}
    public record Revenue(long today, long week, long month) {}
    public record DayActivity(LocalDate day, long scheduled, long arrivals) {}
}
