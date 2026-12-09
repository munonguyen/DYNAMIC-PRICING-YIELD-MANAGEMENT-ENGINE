package com.yieldengine.builder;

import com.yieldengine.record.finance.PlatformRevenueReportResponse.DailyRevenueCalcPoint;

/**
 * Stateful daily revenue accumulator used when building platform/tenant revenue reports.
 */
public final class DailyRevenueAccumulator {

    private final String date;
    private long ordersCount;
    private long gmv;
    private long onlineCollected;
    private long realizedCommission;
    private long accruedCommission;
    private long partnerNet;
    private long refundAmount;

    public DailyRevenueAccumulator(String date) {
        this.date = date;
    }

    public void accumulate(
            String status,
            long grossOrderAmount,
            long forfeitedAmount,
            long onlinePaid,
            long platformCommission,
            long orderPartnerNet,
            long orderRefundAmount
    ) {
        ordersCount++;
        if (!"CANCELLED".equals(status)) {
            gmv += ("NO_SHOW".equals(status) ? forfeitedAmount : grossOrderAmount);
        }
        onlineCollected += onlinePaid;
        if ("CONFIRMED".equals(status)) {
            accruedCommission += platformCommission;
        } else {
            realizedCommission += platformCommission;
        }
        partnerNet += orderPartnerNet;
        refundAmount += orderRefundAmount;
    }

    public DailyRevenueCalcPoint toPoint() {
        return new DailyRevenueCalcPoint(
                date,
                ordersCount,
                gmv,
                onlineCollected,
                realizedCommission,
                accruedCommission,
                realizedCommission + accruedCommission,
                partnerNet,
                refundAmount
        );
    }

    public void setCashflow(long collected, long refunded) {
        onlineCollected = collected;
        refundAmount = refunded;
    }
}

