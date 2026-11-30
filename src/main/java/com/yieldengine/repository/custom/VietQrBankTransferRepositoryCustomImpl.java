package com.yieldengine.repository.custom;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class VietQrBankTransferRepositoryCustomImpl implements VietQrBankTransferRepositoryCustom {

    private final JdbcTemplate jdbc;

    @Override
    public boolean insertPendingIfAbsent(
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
    ) {
        int inserted = jdbc.update("""
                INSERT INTO vietqr_bank_transfers (
                    id, mode, transaction_id, reference_number, bank_account, direction,
                    amount, content, order_code, transaction_time, status
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'REVIEW_REQUIRED')
                ON CONFLICT DO NOTHING
                """,
                id,
                mode,
                transactionId,
                referenceNumber,
                bankAccount,
                direction,
                amount,
                content,
                orderCode,
                Timestamp.from(transactionTime)
        );
        return inserted > 0;
    }

    @Override
    public List<TransferAttemptCandidate> findAttemptCandidates(
            String mode,
            String orderCode,
            String bankAccount,
            String content
    ) {
        return jdbc.query("""
                SELECT r.id, p.provider_ref
                FROM payments p
                JOIN reservations r ON r.booking_id = p.booking_id
                WHERE p.provider = 'VIETQR_NAPAS'
                  AND p.raw_payload->>'mode' = ?
                  AND ((? <> '' AND p.provider_ref = ?) OR
                       (? = '' AND (p.raw_payload->>'bankAccount' = ? OR p.raw_payload->>'virtualAccount' = ?)
                        AND p.raw_payload->>'content' = ?))
                LIMIT 2
                """,
                (row, index) -> new TransferAttemptCandidate(
                        row.getObject("id", UUID.class),
                        row.getString("provider_ref")
                ),
                mode, orderCode, orderCode, orderCode, bankAccount, bankAccount, content
        );
    }
}

