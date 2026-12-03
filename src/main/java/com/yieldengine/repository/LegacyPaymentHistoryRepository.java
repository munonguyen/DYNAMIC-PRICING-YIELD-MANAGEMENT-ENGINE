package com.yieldengine.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.UUID;

/** Read-only cutover guards. Historical tables/data stay intact; no legacy gateway code or HTTP. */
@Repository
@RequiredArgsConstructor
public class LegacyPaymentHistoryRepository {
    private final JdbcTemplate jdbc;

    public boolean hasPending(UUID reservationId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM vnpay_transactions WHERE reservation_id=? AND status='PENDING')
                    OR EXISTS(SELECT 1 FROM payments p JOIN reservations r ON r.booking_id=p.booking_id
                        WHERE r.id=? AND p.provider<>'PAYOS' AND p.status='PENDING' AND p.payment_type<>'REFUND')
                """, Boolean.class, reservationId, reservationId));
    }

    public boolean hasAnyAttempt(UUID reservationId) {
        return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM vnpay_transactions WHERE reservation_id=?)",
                Boolean.class, reservationId));
    }

    public long pendingBankReviewCount() {
        return jdbc.queryForObject("SELECT count(*) FROM vietqr_bank_transfers WHERE status='REVIEW_REQUIRED'",Long.class);
    }
}
