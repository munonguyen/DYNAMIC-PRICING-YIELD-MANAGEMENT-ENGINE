package com.yieldengine.record.finance;

import lombok.Builder;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Builder(toBuilder = true)
public record PartnerEscrowWalletResponse(
        UUID tenantId,
        String tenantCode,
        String tenantName,
        String legalEntityName,
        String taxCode,
        String bankCode,
        String bankName,
        String maskedBankAccountNumber,
        String bankAccountNumberRaw,
        String bankAccountHolder,
        boolean bankVerified,
        Instant bankVerifiedAt,
        boolean directTransferEnabled,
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
        List<PlatformRevenueReportResponse.VatInvoiceRecordRow> vatInvoices,
        List<TenantBankKycRequestDto> bankKycRequests,
        List<String> acceptedPaymentProviders,
        long heldBalance, long reservedBalance, long commissionDebt
) {
    public PartnerEscrowWalletResponse(
            UUID tenantId, String tenantCode, String tenantName, String legalEntityName, String taxCode,
            String bankCode, String bankName, String maskedBankAccountNumber, String bankAccountNumberRaw,
            String bankAccountHolder, boolean bankVerified, Instant bankVerifiedAt, boolean directTransferEnabled,
            double commissionRatePct, String commissionBasis, long completedOrders, long confirmedOrders,
            long grossGmv, long onlineEscrowCollected, long realizedCommissionDeducted, long accruedCommissionPending,
            long grossPartnerPayable, long alreadyDisbursed, long withdrawableBalance,
            List<PlatformRevenueReportResponse.PartnerPayoutRequestRow> pendingRequests,
            List<PlatformRevenueReportResponse.PartnerSettlementHistoryRow> settlementHistory,
            List<PlatformRevenueReportResponse.VatInvoiceRecordRow> vatInvoices,
            List<TenantBankKycRequestDto> bankKycRequests
    ) {
        this(tenantId, tenantCode, tenantName, legalEntityName, taxCode, bankCode, bankName, maskedBankAccountNumber,
                bankAccountNumberRaw, bankAccountHolder, bankVerified, bankVerifiedAt, directTransferEnabled,
                commissionRatePct, commissionBasis, completedOrders, confirmedOrders, grossGmv, onlineEscrowCollected,
                realizedCommissionDeducted, accruedCommissionPending, grossPartnerPayable, alreadyDisbursed,
                withdrawableBalance, pendingRequests, settlementHistory, vatInvoices, bankKycRequests,
                List.of("VIETQR_NAPAS", "MOMO_WALLET", "VNPAY_ESCROW"), 0, 0, 0);
    }

    public record PayoutRequestReceipt(
            UUID requestId,
            String requestCode,
            UUID tenantId,
            long requestedAmount,
            String status,
            Instant requestedAt
    ) {}
}

