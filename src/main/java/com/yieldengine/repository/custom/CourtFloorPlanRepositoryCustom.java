package com.yieldengine.repository.custom;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Custom PostgreSQL persistence & lookup operations for court floor plans.
 */
public interface CourtFloorPlanRepositoryCustom {

    Instant currentDbTime();

    Optional<StoredCourtFloorPlan> findByGroupId(UUID groupId);

    List<StoredCourtFloorPlan> findByTenantId(UUID tenantId);

    void upsertFloorPlan(
            UUID groupId,
            UUID tenantId,
            int widthCm,
            int lengthCm,
            String placementsJson,
            int version,
            String archetype,
            String venueModelJson,
            String landmarksJson
    );

    boolean existsActiveGroup(UUID tenantId, UUID groupId, boolean forUpdate);

    List<PhysicalCourtRow> findPhysicalCourts(UUID tenantId, UUID groupId);

    record StoredCourtFloorPlan(
            UUID groupId,
            int widthCm,
            int lengthCm,
            String placementsJson,
            int version,
            String archetype,
            String venueModelJson,
            String landmarksJson
    ) {}

    record PhysicalCourtRow(UUID id, String unitNumber) {}
}
