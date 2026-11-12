package com.yieldengine.builder;

import com.yieldengine.record.finance.PlatformRevenueReportResponse.PartnerSettlementRow;
import lombok.Builder;
import lombok.Getter;

import java.time.Instant;
import java.util.UUID;

/**
 * Stateful per-tenant partner settlement accumulator with Lombok builder initialization.
 */
@Getter
public final class PartnerAccumulator {

    private final UUID tenantId;
    private final String tenantCode;
    private final String tenantName;
    private final String taxCode;
    private final String bankCode;
    private final String bankAccountNumber;
    private final String bankAccountHolder;
    private final double commissionRatePct;
    private final String commissionBasis;
    private final long alreadyDisbursed;
    private final Instant lastDisbursedAt;

    private long completedOrders;
    private long confirmedOrders;
    private long cancelledOrNoShowOrders;
    private long grossGmv;
    private long onlineEscrowCollected;
    private long customerRefunds;
    private long realizedCommission;
    private long accruedCommission;
    private long grossPartnerPayable;

    @Builder
    public PartnerAccumulator(
            UUID tenantId,
            String tenantCode,
            String tenantName,
            String taxCode,
            String bankCode,
            String bankAccountNumber,
            String bankAccountHolder,
            double commissionRatePct,
            String commissionBasis,
            long alreadyDisbursed,
            Instant lastDisbursedAt
    ) {
        this.tenantId = tenantId;
        this.tenantCode = tenantCode;
        this.tenantName = tenantName;
        this.taxCode = taxCode;
        this.bankCode = bankCode;
        this.bankAccountNumber = bankAccountNumber;
        this.bankAccountHolder = bankAccountHolder;
        this.commissionRatePct = commissionRatePct;
        this.commissionBasis = commissionBasis;
        this.alreadyDisbursed = alreadyDisbursed;
        this.lastDisbursedAt = lastDisbursedAt;
    }

    public void accumulate(
            String status,
            long grossOrderAmount,
            long forfeitedAmount,
            long depositAmount,
            long onlinePaid,
            long refundAmount,
            long platformCommission,
            long partnerNet
    ) {
        if ("COMPLETED".equals(status)) {
            completedOrders++;
            grossGmv += grossOrderAmount;
            realizedCommission += platformCommission;
            grossPartnerPayable += partnerNet;
        } else if ("CONFIRMED".equals(status)) {
            confirmedOrders++;
            grossGmv += grossOrderAmount;
            accruedCommission += platformCommission;
        } else {
            cancelledOrNoShowOrders++;
            if ("NO_SHOW".equals(status)) {
                grossGmv += Math.max(forfeitedAmount, depositAmount);
            }
            realizedCommission += platformCommission;
            grossPartnerPayable += partnerNet;
        }
        onlineEscrowCollected += onlinePaid;
        customerRefunds += refundAmount;
    }

    public PartnerSettlementRow toRow() {
        long effectivePayable = Math.max(grossPartnerPayable, 0L);
        long remaining = Math.max(0L, effectivePayable - alreadyDisbursed);
        return PartnerSettlementRow.builder()
                .tenantId(tenantId)
                .tenantCode(tenantCode)
                .tenantName(tenantName)
                .taxCode(taxCode)
                .bankCode(bankCode)
                .bankAccountNumber(bankAccountNumber)
                .bankAccountHolder(bankAccountHolder)
                .commissionRatePct(commissionRatePct)
                .commissionBasis(commissionBasis)
                .completedOrders(completedOrders)
                .confirmedOrders(confirmedOrders)
                .cancelledOrNoShowOrders(cancelledOrNoShowOrders)
                .grossGmv(grossGmv)
                .onlineEscrowCollected(onlineEscrowCollected)
                .customerRefunds(customerRefunds)
                .realizedCommission(realizedCommission)
                .accruedCommission(accruedCommission)
                .grossPartnerPayable(effectivePayable)
                .alreadyDisbursed(alreadyDisbursed)
                .remainingPayable(remaining)
                .lastDisbursedAt(lastDisbursedAt)
                .build();
    }
}

