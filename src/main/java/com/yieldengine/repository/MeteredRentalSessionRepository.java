package com.yieldengine.repository;

import com.yieldengine.entity.MeteredRentalSession;
import com.yieldengine.enums.MeteredRentalStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface MeteredRentalSessionRepository extends JpaRepository<MeteredRentalSession, UUID> {

    Optional<MeteredRentalSession> findByReservationIdAndReservationSlotStart(UUID reservationId, Instant slotStart);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("""
        SELECT s FROM MeteredRentalSession s
        WHERE s.reservationId = :reservationId AND s.reservationSlotStart = :slotStart
        """)
    Optional<MeteredRentalSession> lockByReservation(
            @Param("reservationId") UUID reservationId,
            @Param("slotStart") Instant slotStart
    );

    boolean existsByUnitIdAndStatus(UUID unitId, MeteredRentalStatus status);
}
