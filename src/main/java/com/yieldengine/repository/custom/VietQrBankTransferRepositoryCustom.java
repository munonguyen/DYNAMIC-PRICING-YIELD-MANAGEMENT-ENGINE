package com.yieldengine.repository.custom;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Custom PostgreSQL persistence operations for VietQR bank transfer deduplication and reconciliation.
 */
public interface VietQrBankTransferRepositoryCustom {

    /**
     * Inserts a new incoming VietQR transfer with status {@code REVIEW_REQUIRED} if no conflicting
     * transaction ID or bank reference exists in the current mode.
     *
     * @return {@code true} if the row was inserted, {@code false} if a duplicate already exists
     */
    boolean insertPendingIfAbsent(
            UUID id,
            String mode,
            String transactionId,
            String referenceNumber,
            String bankAccount,
            String direction,
            long amount,
            String content,
            String orderCode,
            Instant transactionTime
    );

    /**
     * Finds up to 2 matching VietQR payment attempts by order code or virtual account + transfer content.
     */
    List<TransferAttemptCandidate> findAttemptCandidates(
            String mode,
            String orderCode,
            String bankAccount,
            String content
    );

    record TransferAttemptCandidate(UUID reservationId, String orderCode) {}
}

