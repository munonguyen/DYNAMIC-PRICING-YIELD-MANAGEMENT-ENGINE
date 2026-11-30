package com.yieldengine.repository;

import com.yieldengine.exception.BusinessConflictException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class PartnerSettlementRepository {
    private final JdbcTemplate jdbc;

    public record Balance(long held, long reserved, long available, long debt, long net) {}

    public Balance balance(UUID tenant) {
        return jdbc.queryForObject("SELECT * FROM partner_settlement_balances WHERE tenant_id=?",
                (r, i) -> new Balance(r.getLong("held"), r.getLong("reserved"), r.getLong("available"),
                        r.getLong("debt"), r.getLong("net")), tenant);
    }

    public void requireVerifiedBankAndLock(UUID tenant) {
        boolean verified = Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT bank_verified AND NULLIF(trim(bank_account_number),'') IS NOT NULL
                       AND NULLIF(trim(bank_code),'') IS NOT NULL AND NULLIF(trim(bank_account_holder),'') IS NOT NULL
                FROM tenants WHERE id=? FOR UPDATE
                """, Boolean.class, tenant));
        if (!verified) throw new BusinessConflictException("Cần xác minh tài khoản ngân hàng nhận tiền.");
    }

    public void requireNoOtherDirectBooking(UUID owner) {
        jdbc.query("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", rs -> null, "direct-customer:" + owner);
        boolean occupied = Boolean.TRUE.equals(jdbc.queryForObject("""
                SELECT EXISTS(SELECT 1 FROM reservations WHERE user_id=? AND status='CONFIRMED'
                    AND policy_snapshot->>'payAtVenue'='true' AND slot_end>now())
                """, Boolean.class, owner));
        if (occupied) throw new BusinessConflictException("Bạn đang có một lịch trả tại sân. Vui lòng chọn thanh toán online cho lịch mới.");
    }

    public void requireCapacityForDirectBooking(UUID tenant, long fee) {
        String entity = jdbc.queryForObject("SELECT COALESCE(NULLIF(trim(tax_code),''), id::text) FROM tenants WHERE id=?",
                String.class, tenant);
        jdbc.query("SELECT pg_advisory_xact_lock(hashtextextended(?,0))", rs -> null, "commission:" + entity);
        Long exposure = jdbc.queryForObject("""
                WITH venues AS (SELECT id FROM tenants WHERE COALESCE(NULLIF(trim(tax_code),''),id::text)=?)
                SELECT (SELECT COALESCE(sum(debt),0) FROM partner_settlement_balances WHERE tenant_id IN (SELECT id FROM venues))
                     + (SELECT COALESCE(sum(round(locked_price * (policy_snapshot->>'rentalCommissionPct')::numeric / 100)),0)
                        FROM reservations WHERE tenant_id IN (SELECT id FROM venues) AND deposit_amount=0
                        AND status='CONFIRMED' AND COALESCE(policy_snapshot->>'balancePaymentMode','AT_VENUE') NOT IN ('ONLINE_REQUIRED','FULL_PREPAY')
                        AND policy_snapshot->>'rentalCommissionPct' IS NOT NULL)
                """, Long.class, entity);
        if (exposure + fee > 500_000L) throw new BusinessConflictException(
                "Cơ sở đã đạt hạn mức đặt không cọc. Vui lòng chọn thanh toán online.");
    }

    public void recordCounterReceipt(UUID reservation, UUID tenant, long amount, UUID actor) {
        jdbc.update("INSERT INTO counter_rental_receipts(reservation_id,tenant_id,amount,received_by) VALUES (?,?,?,?)",
                reservation, tenant, amount, actor);
    }

    public UUID rejectPending(UUID id) {
        var tenants = jdbc.queryForList("""
                UPDATE partner_payout_requests SET status='REJECTED',resolved_at=clock_timestamp()
                WHERE id=? AND status='PENDING' RETURNING tenant_id
                """, UUID.class, id);
        if (tenants.isEmpty()) throw new BusinessConflictException("Lệnh chi không còn chờ xử lý.");
        return tenants.get(0);
    }

    public long reservedFor(UUID tenant, UUID requestId, long amount) {
        if (requestId == null) return 0;
        var amounts = jdbc.queryForList("""
                SELECT requested_amount FROM partner_payout_requests
                WHERE tenant_id=? AND id=? AND status='PENDING'
                  AND (bank_account_at_request IS NULL OR EXISTS (SELECT 1 FROM tenants t WHERE t.id=tenant_id
                    AND t.bank_account_number=bank_account_at_request AND t.bank_code=bank_code_at_request))
                FOR UPDATE
                """, Long.class, tenant, requestId);
        if (amounts.size()!=1 || amounts.get(0)!=amount)
            throw new BusinessConflictException("Yêu cầu rút đã thay đổi hoặc số tiền không khớp.");
        return amount;
    }
}
