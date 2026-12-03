package com.yieldengine.record.finance;

import lombok.Builder;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Builder
public record PlatformRevenueReportResponse(
        UUID tenantId,
        Instant fromTime,
        Instant toTime,
        long queryExecutionMs,
        long totalActiveOrders,
        long completedOrders,
        long confirmedOrders,
        long cancelledOrders,
        long noShowOrders,
        long vatInvoiceRequiredCount,
        long vatInvoiceIssuedCount,
        long grossMerchandiseValue,
        long onlineEscrowCollected,
        long counterRemainingCash,
        long totalCustomerRefunded,
        long pendingCustomerRefunds,
        long totalForfeitedDeposits,
        long realizedCompletedCommission,
        long realizedForfeitCommission,
        long realizedPlatformRevenue,
        long accruedConfirmedCommission,
        long grossSystemRevenue,
        double effectiveTakeRatePct,
        long estimatedVatPayable,
        long estimatedGatewayFeeCost,
        long netPlatformRevenueAfterVat,
        String taxTreatmentStatus,
        String taxTreatmentNote,
        long totalPartnerGrossPayable,
        long totalPartnerAccruedPayable,
        long totalPartnerDisbursed,
        long remainingPartnerPayable,
        boolean doubleEntryBalanced,
        List<DailyRevenueCalcPoint> dailySeries,
        List<PartnerSettlementRow> partnerSettlements,
        List<PartnerPayoutRequestRow> pendingPayoutRequests,
        List<PartnerSettlementHistoryRow> settlementHistory,
        List<SportRevenueRow> sportBreakdown,
        List<GatewayRevenueRow> gatewayBreakdown,
        List<OrderRevenueCalcRow> orderRows,
        List<VatInvoiceRecordRow> vatInvoices
) {
    @Builder
    public record PartnerPayoutRequestRow(
            UUID requestId,
            String requestCode,
            UUID tenantId,
            String tenantName,
            long requestedAmount,
            String note,
            String status,
            Instant requestedAt,
            String bankCode,
            String bankAccountNumber,
            String bankAccountHolder
    ) {}
    public record DailyRevenueCalcPoint(
            String date,
            long ordersCount,
            long gmv,
            long onlineCollected,
            long realizedCommission,
            long accruedCommission,
            long totalPlatformRevenue,
            long partnerNet,
            long refundAmount
    ) {}

    @Builder
    public record PartnerSettlementRow(
            UUID tenantId,
            String tenantCode,
            String tenantName,
            String taxCode,
            String bankCode,
            String bankAccountNumber,
            String bankAccountHolder,
            double commissionRatePct,
            String commissionBasis,
            long completedOrders,
            long confirmedOrders,
            long cancelledOrNoShowOrders,
            long grossGmv,
            long onlineEscrowCollected,
            long customerRefunds,
            long realizedCommission,
            long accruedCommission,
            long grossPartnerPayable,
            long alreadyDisbursed,
            long remainingPayable,
            Instant lastDisbursedAt
    ) {}

    @Builder
    public record PartnerSettlementHistoryRow(
            UUID settlementId,
            String settlementCode,
            UUID tenantId,
            String tenantName,
            UUID journalId,
            String periodLabel,
            long disbursedAmount,
            long remainingAfterSnapshot,
            String bankCode,
            String bankAccountNumber,
            String bankAccountHolder,
            String bankTransferRef,
            String status,
            String note,
            Instant disbursedAt
    ) {}

    public record SportRevenueRow(
            String sportCode,
            String sportName,
            long ordersCount,
            long grossGmv,
            long onlineCollected,
            long realizedCommission,
            long accruedCommission,
            long totalCommission,
            double effectiveTakeRatePct
    ) {}

    @Builder
    public record GatewayRevenueRow(
            String provider,
            long transactionsCount,
            long collectedVolume,
            long refundedVolume,
            long netClearedVolume,
            double sharePct
    ) {}

    @Builder
    public record OrderRevenueCalcRow(
            UUID reservationId,
            UUID bookingId,
            String orderCode,
            Instant slotStart,
            Instant createdAt,
            UUID tenantId,
            String tenantName,
            String groupName,
            String sportName,
            String unitNumber,
            String customerName,
            String customerPhone,
            String status,
            long lockedPrice,
            long addOnAmount,
            long grossOrderAmount,
            long onlinePaid,
            long counterRemaining,
            long refundAmount,
            long forfeitedAmount,
            double commissionRatePct,
            String commissionBasis,
            String revenueRecognitionState,
            long platformCommissionAmount,
            long vatComponentAmount,
            long netPlatformRevenue,
            long partnerNetAmount,
            String paymentProvider,
            boolean needVatInvoice,
            String vatCompanyName,
            String vatTaxCode,
            boolean vatInvoiceIssued,
            String vatInvoiceNumber
    ) {}

    @Builder
    public record VatInvoiceRecordRow(
            UUID invoiceId,
            String invoiceNumber,
            UUID bookingId,
            String orderCode,
            UUID tenantId,
            String tenantName,
            String buyerCompanyName,
            String buyerTaxCode,
            long grossOrderAmount,
            long taxableCommissionAmount,
            long vatAmount,
            long netRevenueAfterVat,
            String status,
            Instant issuedAt
    ) {}
}
