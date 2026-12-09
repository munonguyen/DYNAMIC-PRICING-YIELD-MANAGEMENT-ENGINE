package com.yieldengine.repository;

import com.yieldengine.entity.UnitTimeLock;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UnitTimeLockRepository extends JpaRepository<UnitTimeLock, UUID> {

    Optional<UnitTimeLock> findByReservationId(UUID reservationId);

    @Modifying
    @Query(value="""
        UPDATE unit_time_locks SET kind='BOOKING',expires_at=NULL
        WHERE reservation_id=:reservation AND tenant_id=:tenant AND unit_id=:unit AND kind='HOLD'
          AND lower(period)=:start AND upper(period)=:end
        """,nativeQuery=true)
    int confirmCompleteHold(@Param("reservation") UUID reservation,@Param("tenant") UUID tenant,
                            @Param("unit") UUID unit,@Param("start") Instant start,@Param("end") Instant end);

    @Modifying
    @Query(value = """
        INSERT INTO unit_time_locks (id, tenant_id, unit_id, slot_start, period, kind, reservation_id)
        VALUES (:id, :tenantId, :unitId, :slotStart, CAST(:period AS tstzrange), 'BOOKING', :reservationId)
        ON CONFLICT DO NOTHING
        """, nativeQuery = true)
    int insertBookingIfAvailable(@Param("id") UUID id, @Param("tenantId") UUID tenantId,
            @Param("unitId") UUID unitId, @Param("slotStart") Instant slotStart,
            @Param("period") String period, @Param("reservationId") UUID reservationId);

    @Modifying
    @Query(value = """
        DELETE FROM unit_time_locks
        WHERE unit_id = :unitId
          AND kind = 'HOLD'
          AND expires_at IS NOT NULL
          AND expires_at < NOW()
        """, nativeQuery = true)
    int deleteExpiredHoldLocksForUnit(@Param("unitId") UUID unitId);

    @Modifying
    @Query(value = """
        DELETE FROM unit_time_locks
        WHERE kind = 'HOLD'
          AND reservation_id IN (:reservationIds)
        """, nativeQuery = true)
    int deleteHoldLocksByReservationIds(@Param("reservationIds") java.util.List<UUID> reservationIds);

    @Modifying
    @Query(value = """
        UPDATE unit_time_locks
        SET period = tstzrange(lower(period), CAST(:stoppedAt AS timestamptz), '[)')
        WHERE reservation_id = :reservationId
          AND kind = 'BOOKING'
          AND lower(period) < CAST(:stoppedAt AS timestamptz)
          AND upper(period) > CAST(:stoppedAt AS timestamptz)
        """, nativeQuery = true)
    int truncateBookingLockAt(@Param("reservationId") UUID reservationId, @Param("stoppedAt") Instant stoppedAt);

    @Modifying
    @Query(value = """
        DELETE FROM unit_time_locks
        WHERE reservation_id = :reservationId
          AND kind = 'BOOKING'
          AND lower(period) >= CAST(:stoppedAt AS timestamptz)
        """, nativeQuery = true)
    int deleteBookingLocksAtOrAfter(@Param("reservationId") UUID reservationId, @Param("stoppedAt") Instant stoppedAt);
}

