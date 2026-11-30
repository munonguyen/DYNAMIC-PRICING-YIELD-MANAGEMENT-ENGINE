package com.yieldengine.repository.custom;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Custom PostgreSQL persistence & lookup operations for venue-wide master floor plans.
 */
public interface VenueMasterFloorRepositoryCustom {

    boolean lockTenant(UUID tenantId);

    Optional<StoredMasterFloor> findByTenantId(UUID tenantId);

    void upsertMasterPlan(
            UUID tenantId,
            int version,
            String draftJson,
            String publishedPlanJson,
            Integer publishedVersion
    );

    void updateMasterPlan(
            UUID tenantId,
            int version,
            String draftJson,
            String publishedPlanJson,
            Integer publishedVersion
    );

    List<VenueUnitRow> findUnitsForVenue(UUID tenantId);

    List<VenueGroupRow> findGroupsForVenue(UUID tenantId);

    record StoredMasterFloor(int version, String draftJson, String publishedPlanJson, Integer publishedVersion) {}

    record VenueUnitRow(
            UUID id,
            UUID groupId,
            String unitNumber,
            String groupName,
            String sportCode,
            String sportName,
            boolean publicVisible
    ) {}

    record VenueGroupRow(
            UUID groupId,
            String groupName,
            String sportCode,
            String sportName,
            boolean publicVisible
    ) {}
}

