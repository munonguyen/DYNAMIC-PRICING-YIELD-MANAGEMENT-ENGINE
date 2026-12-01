package com.yieldengine.repository;

import com.yieldengine.entity.VnPayTransaction;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface VnPayTransactionRepository extends JpaRepository<VnPayTransaction, UUID> {

    Optional<VnPayTransaction> findByTxnRef(String txnRef);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT t FROM VnPayTransaction t WHERE t.txnRef = :ref")
    Optional<VnPayTransaction> lockByTxnRef(@Param("ref") String ref);

    Optional<VnPayTransaction> findFirstByReservationIdOrderByCreatedAtDesc(UUID reservationId);

    boolean existsByReservationIdAndStatus(UUID reservationId, com.yieldengine.enums.VnPayTransactionStatus status);

    List<VnPayTransaction> findByReservationIdOrderByCreatedAtDesc(UUID reservationId);

    @Query("""
            SELECT t FROM VnPayTransaction t
            WHERE t.status = com.yieldengine.enums.VnPayTransactionStatus.PENDING
              AND t.createdAt <= :createdBefore
              AND (t.lastQueryDrAt IS NULL OR t.lastQueryDrAt <= :retryBefore)
            ORDER BY t.createdAt ASC
            """)
    List<VnPayTransaction> findStuckPendingForQueryDr(
            @Param("createdBefore") Instant createdBefore,
            @Param("retryBefore") Instant retryBefore,
            Pageable pageable
    );
}
