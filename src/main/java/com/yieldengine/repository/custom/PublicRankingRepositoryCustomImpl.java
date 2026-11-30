package com.yieldengine.repository.custom;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;

@Repository
@RequiredArgsConstructor
public class PublicRankingRepositoryCustomImpl implements PublicRankingRepositoryCustom {

    private static final String ACTIVITY_CTE = """
            WITH activity AS (
                SELECT r.user_id, r.tenant_id,
                       CASE WHEN r.checked_in_at IS NOT NULL AND r.status = 'COMPLETED'
                            THEN EXTRACT(EPOCH FROM (COALESCE(r.slot_end, ts.slot_end, r.slot_start) - r.slot_start)) / 60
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

    @Override
    public List<PlayerRow> findTopPlayers(Instant start, Instant end) {
        return jdbc.query(ACTIVITY_CTE + """
                SELECT LEFT(u.username::text, 2) || '•••-' || RIGHT(MD5(u.id::text), 6) AS name,
                       COUNT(*) AS bookings, COUNT(*) FILTER (WHERE a.played) AS check_ins,
                       ROUND(SUM(a.played_minutes)) AS minutes
                FROM activity a
                JOIN users u ON u.id = a.user_id AND u.status = 'ACTIVE'
                GROUP BY u.id, u.username
                HAVING COUNT(*) FILTER (WHERE a.played) > 0
                ORDER BY check_ins DESC, minutes DESC, bookings DESC, u.id
                LIMIT 50
                """, (row, index) -> new PlayerRow(
                row.getString("name"),
                row.getLong("bookings"),
                row.getLong("check_ins"),
                row.getLong("minutes")
        ), Timestamp.from(start), Timestamp.from(end));
    }

    @Override
    public List<VenueRow> findTopVenues(Instant start, Instant end) {
        return jdbc.query(ACTIVITY_CTE + """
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
                """, (row, index) -> new VenueRow(
                row.getString("venue_id"),
                row.getString("name"),
                row.getLong("bookings"),
                row.getLong("check_ins"),
                Arrays.asList((String[]) row.getArray("group_ids").getArray())
        ), Timestamp.from(start), Timestamp.from(end));
    }
}

