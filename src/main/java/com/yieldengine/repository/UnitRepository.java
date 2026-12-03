package com.yieldengine.repository;

import com.yieldengine.entity.Unit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UnitRepository extends JpaRepository<Unit, UUID> {
    String ACTIVE_SLOT_LOCK = """
            utl.unit_id = u.id AND utl.tenant_id = u.tenant_id
            AND utl.period && tstzrange(CAST(:slotStart AS timestamptz), CAST(:slotEnd AS timestamptz), '[)')
            AND (utl.expires_at IS NULL OR utl.expires_at > NOW())
            """;
    String OVERLAPPING_LOCK = "EXISTS (SELECT 1 FROM unit_time_locks utl WHERE " + ACTIVE_SLOT_LOCK + ")";
    String ACTIVE_METERED_SESSION = "EXISTS (SELECT 1 FROM metered_rental_sessions mrs "
            + "WHERE mrs.unit_id = u.id AND mrs.status = 'ACTIVE' AND mrs.started_at < CAST(:slotEnd AS timestamptz))";


    List<Unit> findByResourceGroupId(UUID groupId);

    @Query(value = "SELECT * FROM units WHERE id = :unitId FOR NO KEY UPDATE", nativeQuery = true)
    Optional<Unit> lockForManagement(@Param("unitId") UUID unitId);

    @Query(value = """
        SELECT u.* FROM units u
        WHERE u.group_id = :groupId
          AND u.status = 'ACTIVE'
          AND NOT
        """ + OVERLAPPING_LOCK + " AND NOT " + ACTIVE_METERED_SESSION + """
        ORDER BY u.unit_number ASC
        LIMIT 1
        FOR UPDATE SKIP LOCKED
        """, nativeQuery = true)
    Optional<Unit> findAndLockFirstAvailableUnit(
            @Param("groupId") UUID groupId,
            @Param("slotStart") Instant slotStart,
            @Param("slotEnd") Instant slotEnd
    );

    @Query(value = """
        SELECT u.* FROM units u
        WHERE u.group_id = :groupId AND u.id = :unitId AND u.status = 'ACTIVE' AND NOT
        """ + OVERLAPPING_LOCK + " AND NOT " + ACTIVE_METERED_SESSION + " FOR UPDATE SKIP LOCKED", nativeQuery = true)
    Optional<Unit> findAndLockAvailableUnit(@Param("groupId") UUID groupId, @Param("unitId") UUID unitId,
            @Param("slotStart") Instant slotStart, @Param("slotEnd") Instant slotEnd);

    @Query(value = """
        SELECT u.id AS id, u.unit_number AS "unitNumber", u.status AS status,
               locks.maintenance, locks.occupied
        FROM units u
        CROSS JOIN LATERAL (
            SELECT COALESCE(bool_or(utl.kind = 'MAINTENANCE'), false) AS maintenance,
                   (COALESCE(bool_or(utl.kind IN ('HOLD', 'BOOKING')), false)
                    OR EXISTS (SELECT 1 FROM metered_rental_sessions mrs
                               WHERE mrs.unit_id = u.id AND mrs.status = 'ACTIVE'
                                 AND mrs.started_at < CAST(:slotEnd AS timestamptz))) AS occupied
            FROM unit_time_locks utl
            WHERE
        """ + ACTIVE_SLOT_LOCK + """
        ) locks
        WHERE u.group_id = :groupId AND u.status <> 'RETIRED'
        ORDER BY u.unit_number, u.id
        """, nativeQuery = true)
    List<AvailabilityRow> findAvailability(@Param("groupId") UUID groupId,
            @Param("slotStart") Instant slotStart, @Param("slotEnd") Instant slotEnd);

    interface AvailabilityRow {
        UUID getId();
        String getUnitNumber();
        String getStatus();
        boolean getOccupied();
        boolean getMaintenance();
    }
}
