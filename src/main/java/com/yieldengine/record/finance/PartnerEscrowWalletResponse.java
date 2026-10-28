package com.yieldengine.record.finance;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record PartnerEscrowWalletResponse(
        UUID tenantId,
        String tenantCode,
        String tenantName,
        String legalEntityName,
        String taxCode,
        String bankCode,
        String maskedBankAccountNumber,
        String bankAccountHolder,
        double commissionRatePct,
        String commissionBasis,
        long completedOrders,
        long confirmedOrders,
        long grossGmv,
        long onlineEscrowCollected,
        long realizedCommissionDeducted,
        long accruedCommissionPending,
        long grossPartnerPayable,
        long alreadyDisbursed,
        long withdrawableBalance,
        List<PlatformRevenueReportResponse.PartnerPayoutRequestRow> pendingRequests,
        List<PlatformRevenueReportResponse.PartnerSettlementHistoryRow> settlementHistory,
        List<PlatformRevenueReportResponse.VatInvoiceRecordRow> vatInvoices
) {
    public record PayoutRequestReceipt(
            UUID requestId,
            String requestCode,
            UUID tenantId,
            long requestedAmount,
            String status,
            Instant requestedAt
    ) {}
}

