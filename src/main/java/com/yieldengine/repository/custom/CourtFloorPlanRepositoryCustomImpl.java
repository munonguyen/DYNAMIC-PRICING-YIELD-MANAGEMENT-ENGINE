package com.yieldengine.repository.custom;

import com.yieldengine.utils.DbClockUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class CourtFloorPlanRepositoryCustomImpl implements CourtFloorPlanRepositoryCustom {

    private static final String SELECT_FLOORS = """
            SELECT group_id, width_cm, length_cm, placements, version, archetype, venue_model, landmarks
            FROM court_floor_plans
            """;

    private final JdbcTemplate jdbc;

    @Override
    public Instant currentDbTime() {
        return DbClockUtils.now(jdbc);
    }

    @Override
    public Optional<StoredCourtFloorPlan> findByGroupId(UUID groupId) {
        return jdbc.query(SELECT_FLOORS + " WHERE group_id = ?", this::mapStored, groupId)
                .stream()
                .findFirst();
    }

    @Override
    public List<StoredCourtFloorPlan> findByTenantId(UUID tenantId) {
        return jdbc.query(SELECT_FLOORS + " WHERE tenant_id = ?", this::mapStored, tenantId);
    }

    @Override
    public void upsertFloorPlan(
            UUID groupId,
            UUID tenantId,
            int widthCm,
            int lengthCm,
            String placementsJson,
            int version,
            String archetype,
            String venueModelJson,
            String landmarksJson
    ) {
        jdbc.update("""
                INSERT INTO court_floor_plans (
                    group_id, tenant_id, width_cm, length_cm, placements, version, archetype, venue_model, landmarks
                )
                VALUES (?, ?, ?, ?, CAST(? AS jsonb), ?, ?, CAST(? AS jsonb), CAST(? AS jsonb))
                ON CONFLICT (group_id) DO UPDATE SET
                    width_cm = EXCLUDED.width_cm,
                    length_cm = EXCLUDED.length_cm,
                    placements = EXCLUDED.placements,
                    version = EXCLUDED.version,
                    archetype = EXCLUDED.archetype,
                    venue_model = EXCLUDED.venue_model,
                    landmarks = EXCLUDED.landmarks,
                    updated_at = CURRENT_TIMESTAMP
                """,
                groupId,
                tenantId,
                widthCm,
                lengthCm,
                placementsJson,
                version,
                archetype,
                venueModelJson,
                landmarksJson
        );
    }

    @Override
    public boolean existsActiveGroup(UUID tenantId, UUID groupId, boolean forUpdate) {
        List<UUID> group = jdbc.query("""
                SELECT id FROM resource_groups
                WHERE tenant_id = ? AND id = ? AND status = 'ACTIVE' AND deleted_at IS NULL
                """ + (forUpdate ? " FOR UPDATE" : ""),
                (row, index) -> row.getObject(1, UUID.class),
                tenantId,
                groupId
        );
        return !group.isEmpty();
    }

    @Override
    public List<PhysicalCourtRow> findPhysicalCourts(UUID tenantId, UUID groupId) {
        return jdbc.query("""
                SELECT id, unit_number FROM units
                WHERE tenant_id = ? AND group_id = ? AND status <> 'RETIRED'
                ORDER BY unit_number, id
                """,
                (row, index) -> new PhysicalCourtRow(row.getObject("id", UUID.class), row.getString("unit_number")),
                tenantId,
                groupId
        );
    }

    private StoredCourtFloorPlan mapStored(ResultSet row, int index) throws SQLException {
        return new StoredCourtFloorPlan(
                row.getObject("group_id", UUID.class),
                row.getInt("width_cm"),
                row.getInt("length_cm"),
                row.getString("placements"),
                row.getInt("version"),
                row.getString("archetype"),
                row.getString("venue_model"),
                row.getString("landmarks")
        );
    }
}
