package com.yieldengine.repository.custom;

import com.yieldengine.utils.DbClockUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class VenueOperationsRepositoryCustomImpl implements VenueOperationsRepositoryCustom {

    private final JdbcTemplate dbClock;
    private final NamedParameterJdbcTemplate jdbc;

    @Override
    public Instant currentDbTime() {
        return DbClockUtils.now(dbClock);
    }

    @Override
    public RevenueRow loadRevenue(
            UUID tenantId,
            Instant now,
            Instant todayStart,
            Instant weekStart,
            Instant monthStart,
            Instant revenueStart
    ) {
        var parameters = new MapSqlParameterSource("tenant", tenantId)
                .addValue("now", Timestamp.from(now))
                .addValue("today", Timestamp.from(todayStart))
                .addValue("week", Timestamp.from(weekStart))
                .addValue("month", Timestamp.from(monthStart))
                .addValue("revenueStart", Timestamp.from(revenueStart));

        return jdbc.queryForObject("""
                SELECT COALESCE(SUM(net) FILTER (WHERE verified_at >= :today), 0) AS today,
                       COALESCE(SUM(net) FILTER (WHERE verified_at >= :week), 0) AS week,
                       COALESCE(SUM(net) FILTER (WHERE verified_at >= :month), 0) AS month
                FROM (
                    SELECT financially_confirmed_at AS verified_at,
                           CASE WHEN payment_type = 'REFUND' THEN -amount ELSE amount END AS net
                    FROM payment_confirmation_facts
                    WHERE tenant_id = :tenant AND status = 'SUCCESS'
                      AND financially_confirmed_at IS NOT NULL
                      AND financially_confirmed_at >= :revenueStart AND financially_confirmed_at <= :now
                ) confirmed_payments
                """, parameters, (row, index) -> new RevenueRow(
                row.getLong("today"),
                row.getLong("week"),
                row.getLong("month")
        ));
    }

    @Override
    public RevenueRow loadCounterRevenue(UUID tenantId, Instant now, Instant todayStart,
                                         Instant weekStart, Instant monthStart, Instant revenueStart) {
        var parameters = new MapSqlParameterSource("tenant", tenantId)
                .addValue("now", Timestamp.from(now)).addValue("today", Timestamp.from(todayStart))
                .addValue("week", Timestamp.from(weekStart)).addValue("month", Timestamp.from(monthStart))
                .addValue("revenueStart", Timestamp.from(revenueStart));
        return jdbc.queryForObject("""
                SELECT COALESCE(SUM(amount) FILTER (WHERE received_at >= :today), 0) AS today,
                       COALESCE(SUM(amount) FILTER (WHERE received_at >= :week), 0) AS week,
                       COALESCE(SUM(amount) FILTER (WHERE received_at >= :month), 0) AS month
                FROM counter_rental_receipts
                WHERE tenant_id = :tenant AND received_at >= :revenueStart AND received_at <= :now
                """, parameters, (row, index) -> new RevenueRow(row.getLong("today"), row.getLong("week"), row.getLong("month")));
    }

    @Override
    public List<DayActivityRow> loadWeeklyActivity(
            UUID tenantId,
            LocalDate monday,
            String zoneId,
            Instant weekStart,
            Instant weekEnd,
            Instant now
    ) {
        var parameters = new MapSqlParameterSource("tenant", tenantId)
                .addValue("monday", monday)
                .addValue("zone", zoneId)
                .addValue("week", Timestamp.from(weekStart))
                .addValue("weekEnd", Timestamp.from(weekEnd))
                .addValue("now", Timestamp.from(now));

        return jdbc.query("""
                WITH days AS (
                    SELECT CAST(:monday AS date) + n AS day FROM generate_series(0, 6) AS n
                ), scheduled AS (
                    SELECT (slot_start AT TIME ZONE :zone)::date AS day, COUNT(*) AS total
                    FROM reservations
                    WHERE tenant_id = :tenant AND slot_start >= :week AND slot_start < :weekEnd
                      AND status IN ('CONFIRMED', 'COMPLETED', 'NO_SHOW')
                    GROUP BY 1
                ), arrivals AS (
                    SELECT (checked_in_at AT TIME ZONE :zone)::date AS day, COUNT(*) AS total
                    FROM reservations
                    WHERE tenant_id = :tenant AND checked_in_at IS NOT NULL
                      AND checked_in_at >= :week AND checked_in_at <= :now
                    GROUP BY 1
                )
                SELECT days.day, COALESCE(scheduled.total, 0) AS scheduled, COALESCE(arrivals.total, 0) AS arrivals
                FROM days LEFT JOIN scheduled USING (day) LEFT JOIN arrivals USING (day)
                ORDER BY days.day
                """, parameters, (row, index) -> new DayActivityRow(
                row.getObject("day", LocalDate.class),
                row.getLong("scheduled"),
                row.getLong("arrivals")
        ));
    }

    @Override
    public List<CourtUnitRow> findActiveCourtUnits(UUID tenantId, Instant asOf) {
        return dbClock.query("""
                SELECT u.id, u.group_id, u.unit_number, g.name AS group_name,
                       u.status <> 'ACTIVE' OR g.publish_status <> 'PUBLISHED' OR EXISTS (
                           SELECT 1 FROM unit_time_locks utl
                           WHERE utl.unit_id = u.id AND utl.tenant_id = u.tenant_id
                             AND utl.kind = 'MAINTENANCE' AND utl.period @> CAST(? AS timestamptz)
                       ) AS unavailable
                FROM units u
                JOIN resource_groups g ON g.id = u.group_id AND g.tenant_id = u.tenant_id
                WHERE u.tenant_id = ? AND u.status <> 'RETIRED'
                  AND g.status = 'ACTIVE' AND g.deleted_at IS NULL
                ORDER BY g.name, g.id, u.unit_number
                """, (row, index) -> new CourtUnitRow(
                row.getObject("id", UUID.class),
                row.getObject("group_id", UUID.class),
                row.getString("group_name"),
                row.getString("unit_number"),
                row.getBoolean("unavailable")
        ), Timestamp.from(asOf), tenantId);
    }
}

