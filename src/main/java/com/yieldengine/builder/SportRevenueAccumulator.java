package com.yieldengine.builder;

import com.yieldengine.record.finance.PlatformRevenueReportResponse.SportRevenueRow;
import lombok.Builder;

/**
 * Stateful per-sport revenue accumulator used when building platform/tenant revenue reports.
 */
public final class SportRevenueAccumulator {

    private final String sportCode;
    private final String sportName;
    private long ordersCount;
    private long grossGmv;
    private long onlineCollected;
    private long realizedCommission;
    private long accruedCommission;

    @Builder
    public SportRevenueAccumulator(String sportCode, String sportName) {
        this.sportCode = sportCode;
        this.sportName = sportName;
    }

    public void accumulate(
            String status,
            long grossOrderAmount,
            long forfeitedAmount,
            long depositAmount,
            long onlinePaid,
            long platformCommission
    ) {
        if (!"CANCELLED".equals(status) || forfeitedAmount > 0) {
            ordersCount++;
        }
        if ("COMPLETED".equals(status) || "CONFIRMED".equals(status)) {
            grossGmv += grossOrderAmount;
        } else if ("NO_SHOW".equals(status)) {
            grossGmv += Math.max(forfeitedAmount, depositAmount);
        }
        onlineCollected += onlinePaid;
        if ("CONFIRMED".equals(status)) {
            accruedCommission += platformCommission;
        } else {
            realizedCommission += platformCommission;
        }
    }

    public SportRevenueRow toRow() {
        long totalComm = realizedCommission + accruedCommission;
        double takeRate = grossGmv > 0 ? Math.round((totalComm * 10000.0) / grossGmv) / 100.0 : 0.0;
        return new SportRevenueRow(
                sportCode,
                sportName,
                ordersCount,
                grossGmv,
                onlineCollected,
                realizedCommission,
                accruedCommission,
                totalComm,
                takeRate
        );
    }
}

