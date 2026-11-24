package com.yieldengine.service;

import com.yieldengine.repository.PartnerSettlementRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.UUID;

/** Queues the weekly bank run for finance staff. A queued request is a reservation of funds. */
@Service
@RequiredArgsConstructor
public class WeeklyPartnerPayouts {
    private final PartnerSettlementRepository settlements;
    private final TransactionTemplate transactions;

    @Scheduled(cron = "0 0 9-17 * * MON", zone = "Asia/Ho_Chi_Minh")
    public void queueAvailableFunds() {
        for (UUID tenant : settlements.findTenantsWithAvailableBalance()) {
            transactions.executeWithoutResult(tx -> settlements.queueWeeklyPayout(tenant));
        }
    }
}
