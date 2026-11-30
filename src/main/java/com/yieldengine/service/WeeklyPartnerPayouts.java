package com.yieldengine.service;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;
import java.util.UUID;

/** Queues the weekly bank run for finance staff. A queued request is a reservation of funds. */
@Service
@RequiredArgsConstructor
public class WeeklyPartnerPayouts {
    private final JdbcTemplate jdbc;
    private final TransactionTemplate transactions;

    @Scheduled(cron = "0 0 9-17 * * MON", zone = "Asia/Ho_Chi_Minh")
    public void queueAvailableFunds() {
        var tenants = jdbc.queryForList("SELECT tenant_id FROM partner_settlement_balances WHERE available>=1000 ORDER BY tenant_id", UUID.class);
        for (UUID tenant : tenants) {
            transactions.executeWithoutResult(tx -> {
                jdbc.queryForObject("SELECT id FROM tenants WHERE id=? FOR UPDATE", UUID.class, tenant);
                jdbc.update("""
                    INSERT INTO partner_payout_requests(id,request_code,tenant_id,requested_by,requested_amount,note,status,payout_week)
                    SELECT gen_random_uuid(), 'WK-' || substr(gen_random_uuid()::text,1,32),t.id,m.user_id,
                           b.available,'Quyết toán tuần','PENDING',date_trunc('week',now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date
                    FROM tenants t JOIN partner_settlement_balances b ON b.tenant_id=t.id
                    JOIN LATERAL (SELECT ur.user_id FROM user_roles ur JOIN roles r ON r.id=ur.role_id
                        WHERE ur.tenant_id=t.id AND ur.revoked_at IS NULL AND r.code='MANAGER' ORDER BY ur.user_id LIMIT 1) m ON true
                    WHERE t.id=? AND t.bank_verified AND t.bank_account_number IS NOT NULL AND b.available>=1000
                    ON CONFLICT (tenant_id,payout_week) WHERE payout_week IS NOT NULL DO NOTHING
                    """, tenant);
            });
        }
    }
}
