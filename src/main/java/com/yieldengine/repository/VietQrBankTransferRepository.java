package com.yieldengine.repository;

import com.yieldengine.entity.VietQrBankTransfer;
import com.yieldengine.repository.custom.VietQrBankTransferRepositoryCustom;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
public interface VietQrBankTransferRepository extends JpaRepository<VietQrBankTransfer, UUID>, VietQrBankTransferRepositoryCustom {

    @Query("""
            SELECT t FROM VietQrBankTransfer t
            WHERE t.mode = :mode
              AND (t.transactionId = :transactionId
                   OR (t.bankAccount = :bankAccount AND t.direction = :direction AND t.referenceNumber = :referenceNumber))
            """)
    List<VietQrBankTransfer> findDuplicateMatches(
            @Param("mode") String mode,
            @Param("transactionId") String transactionId,
            @Param("bankAccount") String bankAccount,
            @Param("direction") String direction,
            @Param("referenceNumber") String referenceNumber
    );

    @Modifying
    @Query("""
            UPDATE VietQrBankTransfer t
            SET t.reservationId = :reservationId, t.status = :status, t.reason = :reason
            WHERE t.id = :id
            """)
    int updateOutcome(
            @Param("id") UUID id,
            @Param("reservationId") UUID reservationId,
            @Param("status") String status,
            @Param("reason") String reason
    );

    List<VietQrBankTransfer> findTop100ByModeAndStatusOrderByReceivedAtDescIdAsc(String mode, String status);

    boolean existsByReservationIdAndModeAndStatus(UUID reservationId, String mode, String status);

    @Query("""
            SELECT CASE WHEN COUNT(t) > 0 THEN true ELSE false END
            FROM VietQrBankTransfer t
            WHERE t.reservationId = :reservationId
              AND t.mode = :mode
              AND t.status = 'REVIEW_REQUIRED'
              AND (t.orderCode = :orderCode OR t.content = :content)
            """)
    boolean existsPendingReviewForOrderOrContent(
            @Param("reservationId") UUID reservationId,
            @Param("mode") String mode,
            @Param("orderCode") String orderCode,
            @Param("content") String content
    );

    @Modifying
    @Query("""
            UPDATE VietQrBankTransfer t
            SET t.status = 'RESOLVED',
                t.resolvedBy = :resolvedBy,
                t.resolutionNote = :resolutionNote,
                t.resolvedAt = CURRENT_TIMESTAMP
            WHERE t.id = :id
              AND t.mode = :mode
              AND t.status = 'REVIEW_REQUIRED'
            """)
    int closePendingReview(
            @Param("id") UUID id,
            @Param("resolvedBy") UUID resolvedBy,
            @Param("resolutionNote") String resolutionNote,
            @Param("mode") String mode
    );
    long countByStatus(String status);
}

