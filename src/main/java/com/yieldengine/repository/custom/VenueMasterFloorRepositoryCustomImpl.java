package com.yieldengine.repository.custom;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class VenueMasterFloorRepositoryCustomImpl implements VenueMasterFloorRepositoryCustom {

    private final JdbcTemplate jdbc;

    @Override
    public boolean lockTenant(UUID tenantId) {
        return !jdbc.query("SELECT id FROM tenants WHERE id = ? FOR NO KEY UPDATE",
                (rs, row) -> rs.getObject(1, UUID.class), tenantId).isEmpty();
    }

    @Override
    public Optional<StoredMasterFloor> findByTenantId(UUID tenantId) {
        return jdbc.query("""
                SELECT version, draft, published_plan, published_version
                FROM venue_master_floor_plans WHERE tenant_id = ?
                """,
                (rs, row) -> new StoredMasterFloor(
                        rs.getInt("version"),
                        rs.getString("draft"),
                        rs.getString("published_plan"),
                        rs.getObject("published_version", Integer.class)
                ),
                tenantId
        ).stream().findFirst();
    }

    @Override
    public void upsertMasterPlan(
            UUID tenantId,
            int version,
            String draftJson,
            String publishedPlanJson,
            Integer publishedVersion
    ) {
        jdbc.update("""
                INSERT INTO venue_master_floor_plans (tenant_id, version, draft, published_plan, published_version)
                VALUES (?, ?, CAST(? AS jsonb), CAST(? AS jsonb), ?)
                ON CONFLICT (tenant_id) DO UPDATE SET version = EXCLUDED.version, draft = EXCLUDED.draft,
                    published_plan = EXCLUDED.published_plan, published_version = EXCLUDED.published_version,
                    updated_at = now()
                """, tenantId, version, draftJson, publishedPlanJson, publishedVersion);
    }

    @Override
    public void updateMasterPlan(
            UUID tenantId,
            int version,
            String draftJson,
            String publishedPlanJson,
            Integer publishedVersion
    ) {
        jdbc.update("""
                UPDATE venue_master_floor_plans
                SET version = ?, draft = CAST(? AS jsonb), published_plan = CAST(? AS jsonb),
                    published_version = ?, updated_at = now()
                WHERE tenant_id = ?
                """, version, draftJson, publishedPlanJson, publishedVersion, tenantId);
    }

    @Override
    public List<VenueUnitRow> findUnitsForVenue(UUID tenantId) {
        return jdbc.query("""
                SELECT u.id, u.group_id, u.unit_number, g.name AS group_name,
                    COALESCE(s.code, '') AS sport_code, COALESCE(s.name, '') AS sport_name,
                    g.publish_status = 'PUBLISHED' AND t.status = 'ACTIVE' AS public_visible
                FROM units u
                JOIN resource_groups g ON g.id = u.group_id AND g.tenant_id = u.tenant_id
                JOIN tenants t ON t.id = g.tenant_id
                LEFT JOIN sport_types s ON s.id = g.sport_type_id
                WHERE u.tenant_id = ? AND u.status <> 'RETIRED' AND g.status = 'ACTIVE' AND g.deleted_at IS NULL
                ORDER BY s.name, g.name, u.unit_number, u.id
                """,
                (rs, row) -> new VenueUnitRow(
                        rs.getObject("id", UUID.class),
                        rs.getObject("group_id", UUID.class),
                        rs.getString("unit_number"),
                        rs.getString("group_name"),
                        rs.getString("sport_code"),
                        rs.getString("sport_name"),
                        rs.getBoolean("public_visible")
                ),
                tenantId
        );
    }

    @Override
    public List<VenueGroupRow> findGroupsForVenue(UUID tenantId) {
        return jdbc.query("""
                SELECT g.id, g.name, s.code AS sport_code, s.name AS sport_name,
                    g.publish_status = 'PUBLISHED' AND t.status = 'ACTIVE' AS public_visible
                FROM resource_groups g
                JOIN tenants t ON t.id = g.tenant_id
                JOIN sport_types s ON s.id = g.sport_type_id
                WHERE g.tenant_id = ? AND g.status = 'ACTIVE' AND g.deleted_at IS NULL
                ORDER BY s.name, g.name, g.id
                """,
                (rs, row) -> new VenueGroupRow(
                        rs.getObject("id", UUID.class),
                        rs.getString("name"),
                        rs.getString("sport_code"),
                        rs.getString("sport_name"),
                        rs.getBoolean("public_visible")
                ),
                tenantId
        );
    }
}

