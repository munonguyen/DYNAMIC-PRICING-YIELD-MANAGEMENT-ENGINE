package com.yieldengine.repository.custom;

import com.yieldengine.record.marketplace.SlotListingQuoteDto;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class InventoryRepositoryCustomImpl implements InventoryRepositoryCustom {

    private static final String OPERATING_HOURS_PREDICATE = """
                  AND EXISTS (
                      SELECT 1
                      FROM jsonb_array_elements(COALESCE(rg.operating_hours, '[]'::jsonb)) AS op(opening_window)
                      WHERE (
                            (
                              (op.opening_window->>'dayOfWeek')::int =
                                EXTRACT(ISODOW FROM (ts.slot_start AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh')))::int
                              AND (ts.slot_start AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh')) >=
                                date_trunc('day', ts.slot_start AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh')) + (op.opening_window->>'opensAt')::time
                              AND (ts.slot_end AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh')) <=
                                date_trunc('day', ts.slot_start AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh')) + (op.opening_window->>'closesAt')::time
                                + CASE WHEN COALESCE((op.opening_window->>'closesNextDay')::boolean, false) THEN INTERVAL '1 day' ELSE INTERVAL '0 day' END
                            )
                            OR
                            (
                              COALESCE((op.opening_window->>'closesNextDay')::boolean, false)
                              AND (op.opening_window->>'dayOfWeek')::int =
                                EXTRACT(ISODOW FROM ((ts.slot_start AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh')) - INTERVAL '1 day'))::int
                              AND (ts.slot_start AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh')) >=
                                date_trunc('day', (ts.slot_start AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh')) - INTERVAL '1 day') + (op.opening_window->>'opensAt')::time
                              AND (ts.slot_end AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh')) <=
                                date_trunc('day', (ts.slot_start AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh')) - INTERVAL '1 day') + (op.opening_window->>'closesAt')::time + INTERVAL '1 day'
                            )
                      )
                  )
                """;

    private final NamedParameterJdbcTemplate catalogueJdbc;

    @Override
    public void initCourtRatingSummary(UUID groupId, UUID tenantId) {
        catalogueJdbc.update("""
                INSERT INTO court_rating_summaries (
                    group_id, tenant_id, avg_rating, avg_surface, avg_lighting, avg_service,
                    total_count, star_5_count, star_4_count, star_3_count, star_2_count, star_1_count,
                    with_comment_count, with_media_count, with_reply_count
                ) VALUES (
                    :groupId, :tenantId, 0.00, 0.00, 0.00, 0.00,
                    0, 0, 0, 0, 0, 0, 0, 0, 0
                )
                ON CONFLICT (group_id) DO NOTHING
                """, Map.of("groupId", groupId, "tenantId", tenantId));
    }

    @Override
    public void clearFutureSlotPrices(UUID groupId) {
        catalogueJdbc.update(
                "DELETE FROM slot_price_current WHERE group_id = :id AND slot_start >= now()",
                Map.of("id", groupId)
        );
    }

    @Override
    public List<RawSlotRow> findOpenRawSlots(UUID groupId, Instant minSlotStart, Instant dayEnd) {
        return catalogueJdbc.query("""
                SELECT ts.slot_start, ts.slot_end, ts.total_capacity,
                       GREATEST(0, COALESCE(si.total_capacity - si.held_count - si.confirmed_count, 0)) AS available,
                       COALESCE(sp.current_price, rg.base_price) AS price
                FROM time_slots ts
                JOIN resource_groups rg ON rg.id = ts.group_id
                LEFT JOIN slot_inventory si ON si.group_id = ts.group_id AND si.slot_start = ts.slot_start
                LEFT JOIN slot_price_current sp ON sp.group_id = ts.group_id AND sp.slot_start = ts.slot_start
                WHERE ts.group_id = :groupId
                  AND ts.slot_start > :minStart
                  AND ts.slot_start < :dayEnd
                  AND ts.status = 'OPEN'
                ORDER BY ts.slot_start ASC
                """, Map.of(
                "groupId", groupId,
                "minStart", Timestamp.from(minSlotStart),
                "dayEnd", Timestamp.from(dayEnd)
        ), (rs, idx) -> new RawSlotRow(
                rs.getTimestamp("slot_start").toInstant(),
                rs.getTimestamp("slot_end").toInstant(),
                rs.getInt("total_capacity"),
                rs.getInt("available"),
                rs.getLong("price")
        ));
    }

    @Override
    public List<UUID> findActiveUnitIds(UUID groupId) {
        return catalogueJdbc.queryForList(
                "SELECT id FROM units WHERE group_id = :groupId AND status = 'ACTIVE'",
                Map.of("groupId", groupId),
                UUID.class
        );
    }

    @Override
    public List<UnitLockWindow> findActiveUnitLocks(UUID tenantId, List<UUID> unitIds, Instant fromTs, Instant toTs) {
        if (unitIds == null || unitIds.isEmpty()) {
            return List.of();
        }
        return catalogueJdbc.query("""
                SELECT utl.unit_id, lower(utl.period) AS lock_start, upper(utl.period) AS lock_end
                FROM unit_time_locks utl
                WHERE utl.tenant_id = :tenantId
                  AND utl.unit_id IN (:unitIds)
                  AND utl.period && tstzrange(CAST(:fromTs AS timestamptz), CAST(:toTs AS timestamptz), '[)')
                  AND (utl.expires_at IS NULL OR utl.expires_at > NOW())
                """, Map.of(
                "tenantId", tenantId,
                "unitIds", unitIds,
                "fromTs", Timestamp.from(fromTs),
                "toTs", Timestamp.from(toTs)
        ), (rs, idx) -> new UnitLockWindow(
                rs.getObject("unit_id", UUID.class),
                rs.getTimestamp("lock_start").toInstant(),
                rs.getTimestamp("lock_end").toInstant()
        ));
    }

    @Override
    public boolean insertTimeSlotAndInventoryIfAbsent(
            UUID groupId,
            UUID tenantId,
            Instant slotStart,
            Instant slotEnd,
            int activeCapacity
    ) {
        int inserted = catalogueJdbc.update("""
                INSERT INTO time_slots (group_id, slot_start, tenant_id, slot_end, status, total_capacity, context_multiplier)
                VALUES (:groupId, :slotStart, :tenantId, :slotEnd, 'OPEN', :capacity, 1.00)
                ON CONFLICT (group_id, slot_start) DO NOTHING
                """, Map.of(
                "groupId", groupId,
                "slotStart", Timestamp.from(slotStart),
                "tenantId", tenantId,
                "slotEnd", Timestamp.from(slotEnd),
                "capacity", activeCapacity
        ));
        if (inserted > 0) {
            catalogueJdbc.update("""
                    INSERT INTO slot_inventory (group_id, slot_start, tenant_id, total_capacity, held_count, confirmed_count)
                    VALUES (:groupId, :slotStart, :tenantId, :capacity, 0, 0)
                    ON CONFLICT (group_id, slot_start) DO NOTHING
                    """, Map.of(
                    "groupId", groupId,
                    "slotStart", Timestamp.from(slotStart),
                    "tenantId", tenantId,
                    "capacity", activeCapacity
            ));
            return true;
        }
        return false;
    }

    @Override
    public Map<UUID, Integer> countNonRetiredUnitsByGroupIds(List<UUID> groupIds) {
        Map<UUID, Integer> unitCounts = new HashMap<>();
        if (groupIds == null || groupIds.isEmpty()) {
            return unitCounts;
        }
        catalogueJdbc.query("""
                SELECT group_id, COUNT(*) AS unit_count
                FROM units
                WHERE group_id IN (:groups) AND status <> 'RETIRED'
                GROUP BY group_id
                """, Map.of("groups", groupIds), row -> {
            unitCounts.put(row.getObject("group_id", UUID.class), row.getInt("unit_count"));
        });
        return unitCounts;
    }

    @Override
    public Map<UUID, RatingSnap> findRatingSummariesByGroupIds(List<UUID> groupIds) {
        Map<UUID, RatingSnap> ratings = new HashMap<>();
        if (groupIds == null || groupIds.isEmpty()) {
            return ratings;
        }
        catalogueJdbc.query("""
                SELECT group_id, avg_rating, total_count
                FROM court_rating_summaries
                WHERE group_id IN (:groups)
                """, Map.of("groups", groupIds), row -> {
            ratings.put(
                    row.getObject("group_id", UUID.class),
                    new RatingSnap(
                            row.getBigDecimal("avg_rating") != null ? row.getBigDecimal("avg_rating").doubleValue() : 0.0,
                            row.getInt("total_count")
                    )
            );
        });
        return ratings;
    }

    @Override
    public Map<UUID, SummaryAgg> aggregateUpcomingSlotStats(List<UUID> groupIds, Instant from, Instant to) {
        Map<UUID, SummaryAgg> slotAggs = new HashMap<>();
        if (groupIds == null || groupIds.isEmpty()) {
            return slotAggs;
        }
        Map<String, Object> slotParams = Map.of(
                "groups", groupIds,
                "from", Timestamp.from(from),
                "to", Timestamp.from(to)
        );
        catalogueJdbc.query("""
                SELECT ts.group_id,
                       COUNT(*) FILTER (
                           WHERE GREATEST(0, COALESCE(si.total_capacity - si.held_count - si.confirmed_count, ts.total_capacity)) > 0
                       ) AS open_cnt,
                       COUNT(*) FILTER (
                           WHERE GREATEST(0, COALESCE(si.total_capacity - si.held_count - si.confirmed_count, ts.total_capacity)) > 0
                             AND EXTRACT(HOUR FROM (ts.slot_start AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh'))) < 12
                       ) AS morning_cnt,
                       COUNT(*) FILTER (
                           WHERE GREATEST(0, COALESCE(si.total_capacity - si.held_count - si.confirmed_count, ts.total_capacity)) > 0
                             AND EXTRACT(HOUR FROM (ts.slot_start AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh'))) BETWEEN 12 AND 16
                       ) AS afternoon_cnt,
                       COUNT(*) FILTER (
                           WHERE GREATEST(0, COALESCE(si.total_capacity - si.held_count - si.confirmed_count, ts.total_capacity)) > 0
                             AND EXTRACT(HOUR FROM (ts.slot_start AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh'))) >= 17
                       ) AS evening_cnt,
                       COALESCE(MAX(GREATEST(0, COALESCE(si.total_capacity - si.held_count - si.confirmed_count, ts.total_capacity))), 0) AS max_avail,
                       MIN(COALESCE(sp.current_price, rg.base_price)) FILTER (
                           WHERE GREATEST(0, COALESCE(si.total_capacity - si.held_count - si.confirmed_count, ts.total_capacity)) > 0
                       ) AS lowest_price
                FROM time_slots ts
                JOIN resource_groups rg ON rg.id = ts.group_id
                LEFT JOIN slot_inventory si ON si.group_id = ts.group_id AND si.slot_start = ts.slot_start
                LEFT JOIN slot_price_current sp ON sp.group_id = ts.group_id AND sp.slot_start = ts.slot_start
                WHERE ts.group_id IN (:groups)
                  AND ts.slot_start >= :from AND ts.slot_start < :to
                  AND ts.status = 'OPEN'
                  AND EXTRACT(SECOND FROM ts.slot_start) = 0
                  AND MOD(EXTRACT(MINUTE FROM (ts.slot_start AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh')))::int, 30) = 0
                """ + OPERATING_HOURS_PREDICATE + """
                GROUP BY ts.group_id
                """, slotParams, row -> {
            Number lowObj = (Number) row.getObject("lowest_price");
            slotAggs.put(
                    row.getObject("group_id", UUID.class),
                    new SummaryAgg(
                            row.getInt("open_cnt"),
                            row.getInt("morning_cnt"),
                            row.getInt("afternoon_cnt"),
                            row.getInt("evening_cnt"),
                            row.getInt("max_avail"),
                            lowObj != null ? lowObj.longValue() : null
                    )
            );
        });
        return slotAggs;
    }

    @Override
    public Map<UUID, List<SlotListingQuoteDto>> findTopUpcomingSlots(List<UUID> groupIds, Instant from, Instant to) {
        Map<UUID, List<SlotListingQuoteDto>> slots = new HashMap<>();
        if (groupIds == null || groupIds.isEmpty()) {
            return slots;
        }
        Map<String, Object> slotParams = Map.of(
                "groups", groupIds,
                "from", Timestamp.from(from),
                "to", Timestamp.from(to)
        );
        catalogueJdbc.query("""
                WITH ranked AS (
                    SELECT ts.group_id, ts.slot_start, ts.slot_end, ts.total_capacity,
                           GREATEST(0, COALESCE(si.total_capacity - si.held_count - si.confirmed_count, ts.total_capacity)) AS available,
                           COALESCE(sp.current_price, rg.base_price) AS price,
                           ROW_NUMBER() OVER (
                               PARTITION BY ts.group_id
                               ORDER BY (GREATEST(0, COALESCE(si.total_capacity - si.held_count - si.confirmed_count, ts.total_capacity)) > 0) DESC,
                                        ts.slot_start ASC
                           ) AS rn
                    FROM time_slots ts
                    JOIN resource_groups rg ON rg.id = ts.group_id
                    LEFT JOIN slot_inventory si ON si.group_id = ts.group_id AND si.slot_start = ts.slot_start
                    LEFT JOIN slot_price_current sp ON sp.group_id = ts.group_id AND sp.slot_start = ts.slot_start
                    WHERE ts.group_id IN (:groups)
                      AND ts.slot_start >= :from AND ts.slot_start < :to
                      AND ts.status = 'OPEN'
                      AND EXTRACT(SECOND FROM ts.slot_start) = 0
                      AND MOD(EXTRACT(MINUTE FROM (ts.slot_start AT TIME ZONE COALESCE(NULLIF(rg.timezone, ''), 'Asia/Ho_Chi_Minh')))::int, 30) = 0
                """ + OPERATING_HOURS_PREDICATE + """
                )
                SELECT group_id, slot_start, slot_end, total_capacity, available, price
                FROM ranked
                WHERE rn <= 3
                ORDER BY group_id, slot_start ASC
                """, slotParams, row -> {
            UUID groupId = row.getObject("group_id", UUID.class);
            slots.computeIfAbsent(groupId, id -> new ArrayList<>()).add(new SlotListingQuoteDto(
                    row.getTimestamp("slot_start").toInstant(),
                    row.getTimestamp("slot_end").toInstant(),
                    row.getInt("total_capacity"),
                    row.getInt("available"),
                    row.getLong("price")
            ));
        });
        return slots;
    }

    @Override
    public void purgeExpiredHoldLocksInGroup(UUID groupId, UUID tenantId) {
        catalogueJdbc.update("""
                DELETE FROM unit_time_locks
                WHERE tenant_id = :tenantId
                  AND kind = 'HOLD'
                  AND expires_at IS NOT NULL
                  AND expires_at < NOW()
                  AND unit_id IN (SELECT id FROM units WHERE group_id = :groupId)
                """, Map.of("tenantId", tenantId, "groupId", groupId));
    }

    @Override
    public boolean hasActiveUpcomingLocks(UUID unitId, UUID tenantId) {
        return Boolean.TRUE.equals(catalogueJdbc.queryForObject("""
                SELECT EXISTS (
                    SELECT 1 FROM unit_time_locks
                    WHERE unit_id = :unitId AND tenant_id = :tenantId
                      AND kind IN ('HOLD', 'BOOKING')
                      AND period && tstzrange(NOW(), NULL, '[)')
                      AND (kind <> 'HOLD' OR expires_at IS NULL OR expires_at > NOW())
                )
                """, Map.of("unitId", unitId, "tenantId", tenantId), Boolean.class));
    }

    @Override
    public List<ActiveUnitLockRow> lockActiveUpcomingUnitLocks(UUID unitId, UUID tenantId) {
        return catalogueJdbc.query("""
                SELECT id, period::text AS period_text, lower(period) AS start_ts, reservation_id
                FROM unit_time_locks
                WHERE unit_id = :unitId AND tenant_id = :tenantId
                  AND kind IN ('HOLD', 'BOOKING')
                  AND period && tstzrange(NOW(), NULL, '[)')
                  AND (kind <> 'HOLD' OR expires_at IS NULL OR expires_at > NOW())
                ORDER BY lower(period) ASC
                FOR UPDATE
                """, Map.of("unitId", unitId, "tenantId", tenantId), (rs, idx) -> {
            Timestamp startTs = rs.getTimestamp("start_ts");
            return new ActiveUnitLockRow(
                    rs.getObject("id", UUID.class),
                    rs.getString("period_text"),
                    startTs != null ? startTs.toInstant() : null,
                    rs.getObject("reservation_id", UUID.class)
            );
        });
    }

    @Override
    public Optional<CandidateUnitRow> findFirstFreeSiblingUnitForUpdate(UUID groupId, UUID sourceUnitId, String periodText) {
        return catalogueJdbc.query("""
                SELECT u.id, u.unit_number
                FROM units u
                WHERE u.group_id = :groupId
                  AND u.id <> :sourceUnitId
                  AND u.status = 'ACTIVE'
                  AND NOT EXISTS (
                      SELECT 1 FROM unit_time_locks conflict
                      WHERE conflict.unit_id = u.id
                        AND conflict.period && CAST(:periodText AS tstzrange)
                  )
                ORDER BY u.unit_number ASC
                LIMIT 1
                FOR UPDATE OF u
                """, Map.of(
                "groupId", groupId,
                "sourceUnitId", sourceUnitId,
                "periodText", periodText
        ), (rs, idx) -> new CandidateUnitRow(rs.getObject("id", UUID.class), rs.getString("unit_number")))
                .stream()
                .findFirst();
    }

    @Override
    public void reassignUnitTimeLock(UUID lockId, UUID targetUnitId) {
        catalogueJdbc.update("""
                UPDATE unit_time_locks
                SET unit_id = :targetUnitId
                WHERE id = :lockId
                """, Map.of("targetUnitId", targetUnitId, "lockId", lockId));
    }

    @Override
    public void reassignReservationUnit(UUID reservationId, UUID targetUnitId) {
        catalogueJdbc.update("""
                UPDATE reservations
                SET unit_id = :targetUnitId, updated_at = NOW()
                WHERE id = :reservationId
                """, Map.of("targetUnitId", targetUnitId, "reservationId", reservationId));
    }

    @Override
    public long countUnitReferences(UUID unitId) {
        Long count = catalogueJdbc.queryForObject("""
                SELECT (SELECT COUNT(*) FROM reservations WHERE unit_id = :unitId)
                     + (SELECT COUNT(*) FROM unit_time_locks WHERE unit_id = :unitId)
                """, Map.of("unitId", unitId), Long.class);
        return count != null ? count : 1L;
    }

    @Override
    public Optional<UUID> findGroupIdByUnitId(UUID unitId) {
        return catalogueJdbc.query("""
                SELECT group_id FROM units WHERE id = :unitId
                """, Map.of("unitId", unitId), (rs, row) -> rs.getObject("group_id", UUID.class))
                .stream()
                .findFirst();
    }

    @Override
    public boolean lockResourceGroupForNoKeyUpdate(UUID groupId) {
        return !catalogueJdbc.query(
                "SELECT id FROM resource_groups WHERE id = :id FOR NO KEY UPDATE",
                Map.of("id", groupId),
                (rs, row) -> rs.getObject(1, UUID.class)
        ).isEmpty();
    }

    @Override
    public void syncFutureSlotCapacity(UUID groupId, int activeCount) {
        catalogueJdbc.update("""
                UPDATE slot_inventory
                SET total_capacity = GREATEST(:cap, held_count + confirmed_count),
                    updated_at = NOW()
                WHERE group_id = :groupId AND slot_start >= NOW()
                """, Map.of("groupId", groupId, "cap", activeCount));
        catalogueJdbc.update("""
                UPDATE time_slots ts
                SET total_capacity = COALESCE(
                        (SELECT si.total_capacity FROM slot_inventory si
                         WHERE si.group_id = ts.group_id AND si.slot_start = ts.slot_start),
                        :cap
                    )
                WHERE ts.group_id = :groupId AND ts.slot_start >= NOW() AND ts.status = 'OPEN'
                """, Map.of("groupId", groupId, "cap", activeCount));
    }

    @Override
    public Integer pruneRetiredUnitFromFloorPlan(UUID groupId, UUID unitId) {
        catalogueJdbc.update("""
                UPDATE court_floor_plans
                SET placements = COALESCE(
                        (SELECT jsonb_agg(elem) FROM jsonb_array_elements(placements) elem
                         WHERE elem->>'unitId' <> :unitIdText),
                        '[]'::jsonb
                    ),
                    version = version + 1,
                    updated_at = CURRENT_TIMESTAMP
                WHERE group_id = :groupId
                  AND placements @> CAST(:needle AS jsonb)
                """, Map.of(
                "groupId", groupId,
                "unitIdText", unitId.toString(),
                "needle", "[{\"unitId\":\"" + unitId + "\"}]"
        ));
        return catalogueJdbc.query("""
                SELECT version FROM court_floor_plans WHERE group_id = :groupId
                """, Map.of("groupId", groupId), (rs, row) -> rs.getInt("version"))
                .stream()
                .findFirst()
                .orElse(null);
    }
}

