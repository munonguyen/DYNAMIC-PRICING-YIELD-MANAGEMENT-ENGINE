package com.yieldengine.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.Arrays;
import java.util.List;

@Service
@RequiredArgsConstructor
public class PublicRankingService {
    private static final ZoneId RANKING_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final String ACTIVITY = """
            WITH activity AS (
                SELECT r.user_id, r.tenant_id,
                       CASE WHEN r.checked_in_at IS NOT NULL AND r.status = 'COMPLETED'
                            THEN EXTRACT(EPOCH FROM (COALESCE(ts.slot_end, r.slot_start) - r.slot_start)) / 60
                            ELSE 0 END AS played_minutes,
                       r.checked_in_at IS NOT NULL AND r.status = 'COMPLETED' AS played
                FROM reservations r
                JOIN tenants t ON t.id = r.tenant_id AND t.status = 'ACTIVE'
                JOIN resource_groups g ON g.id = r.group_id AND g.tenant_id = r.tenant_id
                    AND g.status = 'ACTIVE' AND g.publish_status = 'PUBLISHED' AND g.deleted_at IS NULL
                LEFT JOIN time_slots ts ON ts.group_id = r.group_id AND ts.slot_start = r.slot_start
                WHERE r.slot_start >= ? AND r.slot_start < ?
                  AND r.status IN ('CONFIRMED', 'COMPLETED', 'NO_SHOW')
            )
            """;

    private final JdbcTemplate jdbc;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Snapshot load(Period period) {
        Instant until = Instant.now();
        Instant since = periodStart(period, until);
        Timestamp start = Timestamp.from(since);
        Timestamp end = Timestamp.from(until);
        List<Player> players = jdbc.query(ACTIVITY + """
                SELECT LEFT(u.username::text, 2) || '•••-' || RIGHT(MD5(u.id::text), 6) AS name,
                       COUNT(*) AS bookings, COUNT(*) FILTER (WHERE a.played) AS check_ins,
                       ROUND(SUM(a.played_minutes)) AS minutes
                FROM activity a
                JOIN users u ON u.id = a.user_id AND u.status = 'ACTIVE'
                GROUP BY u.id, u.username
                HAVING COUNT(*) FILTER (WHERE a.played) > 0
                ORDER BY check_ins DESC, minutes DESC, bookings DESC, u.id
                LIMIT 50
                """, (row, index) -> new Player(row.getString("name"), row.getLong("bookings"),
                row.getLong("check_ins"), row.getLong("minutes")), start, end);

        List<Venue> venues = jdbc.query(ACTIVITY + """
                , top_venues AS (
                    SELECT tenant_id, COUNT(*) AS bookings, COUNT(*) FILTER (WHERE played) AS check_ins
                    FROM activity
                    GROUP BY tenant_id
                    ORDER BY check_ins DESC, bookings DESC, tenant_id
                    LIMIT 50
                )
                SELECT t.id::text AS venue_id, t.name, v.bookings, v.check_ins,
                       ARRAY(SELECT g.id::text FROM resource_groups g
                             WHERE g.tenant_id = t.id AND g.status = 'ACTIVE'
                               AND g.publish_status = 'PUBLISHED' AND g.deleted_at IS NULL
                             ORDER BY g.id) AS group_ids
                FROM top_venues v JOIN tenants t ON t.id = v.tenant_id
                ORDER BY v.check_ins DESC, v.bookings DESC, t.id
                """, (row, index) -> new Venue(row.getString("venue_id"), row.getString("name"),
                row.getLong("bookings"), row.getLong("check_ins"),
                Arrays.asList((String[]) row.getArray("group_ids").getArray())), start, end);
        return new Snapshot(period, since, until, players, venues);
    }

    static Instant periodStart(Period period, Instant now) {
        var today = now.atZone(RANKING_ZONE).toLocalDate();
        return switch (period) {
            case WEEK -> today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).atStartOfDay(RANKING_ZONE).toInstant();
            case MONTH -> today.withDayOfMonth(1).atStartOfDay(RANKING_ZONE).toInstant();
            case ALL_TIME -> Instant.EPOCH;
        };
    }

    public enum Period { WEEK, MONTH, ALL_TIME }
    public record Player(String name, long bookings, long checkIns, long minutes) {}
    public record Venue(String venueId, String name, long bookings, long checkIns, List<String> groupIds) {}
    public record Snapshot(Period period, Instant since, Instant until, List<Player> players, List<Venue> venues) {}
}
