package com.yieldengine.repository.custom;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface AccountantRevenueRepositoryCustom {

    Map<UUID, TenantDisbursementAggregate> findTenantDisbursements(UUID tenantId, Instant from, Instant to);

    List<PartnerSeedRow> findPartnerSeeds(UUID filterTenantId);

    List<RevenueOrderCalcInputRow> findRevenueOrderCalcInputs(UUID tenantId, Instant from, Instant to);

    List<RevenueOrderCalcInputRow> findBookingRevenueOrderCalcInputs(UUID bookingId);

    List<DailyCashflowRow> findDailyCashflows(UUID tenantId, Instant from, Instant to);

    record DailyCashflowRow(String date, long collected, long refunded) {}

    CommissionAuditTotals findCommissionAuditTotals(UUID tenantId, Instant from, Instant to);

    List<com.yieldengine.record.finance.CommissionAuditResponse.Entry> findCommissionAuditEntries(
            UUID tenantId, Instant from, Instant to, int limit, int offset);

    void lockBookingForInvoice(UUID bookingId);

    java.util.Optional<IssuedInvoiceRow> findIssuedInvoice(UUID bookingId);

    void insertPartnerPayoutRequest(
            UUID requestId,
            String requestCode,
            UUID tenantId,
            UUID requestedBy,
            long requestedAmount,
            String note
    );

    List<UUID> findActiveFinanceUserIds();

    void insertPartnerSettlement(
            UUID settlementId,
            String settlementCode,
            UUID tenantId,
            UUID journalId,
            String periodLabel,
            long grossGmvSnapshot,
            long escrowCollectedSnapshot,
            long platformCommissionSnapshot,
            long disbursedAmount,
            long remainingAfterSnapshot,
            String bankCode,
            String bankAccountNumber,
            String bankAccountHolder,
            String bankTransferRef,
            String note,
            UUID disbursedBy
    );

    void resolvePendingPayoutRequest(UUID settlementId, UUID tenantId, UUID requestId);

    List<UUID> findActiveTenantManagerUserIds(UUID tenantId);

    BookingReservationTotalsRow findBookingReservationTotals(UUID bookingId, long fallbackGross, long fallbackDep);

    void upsertVatInvoice(
            UUID invoiceId,
            String invoiceNumber,
            UUID bookingId,
            UUID reservationId,
            UUID tenantId,
            String buyerCompanyName,
            String buyerTaxCode,
            long grossOrderAmount,
            long taxableCommissionAmount,
            long vatAmount,
            long netRevenueAfterVat,
            String note,
            UUID issuedBy
    );

    List<PendingPayoutRequestDbRow> findPendingPayoutRequests(UUID tenantId);

    List<PartnerSettlementDbRow> findPartnerSettlementHistory(UUID tenantId, Instant from, Instant to);

    List<VatInvoiceDbRow> findVatInvoiceRecords(UUID tenantId, Instant from, Instant to);

    List<GatewayAggregateRow> findGatewayBreakdown(UUID tenantId, Instant from, Instant to);

    record TenantDisbursementAggregate(long totalDisbursed, Instant lastDisbursedAt) {}

    record CommissionAuditTotals(long entryCount, long journalCount, long credits, long debits, long unbalancedJournals) {}

    record PartnerSeedRow(
            UUID tenantId,
            String code,
            String name,
            String taxCode,
            String bankCode,
            String bankAccountNumber,
            String bankAccountHolder,
            BigDecimal ratePercent,
            String commissionBasis
    ) {}

    record RevenueOrderCalcInputRow(
            UUID reservationId,
            UUID bookingId,
            UUID tenantId,
            String tenantCode,
            String tenantName,
            String tenantTaxCode,
            String tenantBankCode,
            String tenantBankAcc,
            String tenantBankHolder,
            String groupName,
            String sportCode,
            String sportName,
            String unitNumber,
            Instant slotStart,
            Instant eventTs,
            Instant createdAt,
            String status,
            long lockedPrice,
            long depositAmount,
            long refundAmount,
            long forfeitedAmount,
            long bookingTotalAmount,
            long bookingSumLocked,
            int bookingResCnt,
            long bookingPaidAmt,
            String paymentProvider,
            long ledgerCommAmt,
            BigDecimal ruleRatePct,
            String ruleBasis,
            boolean ruleForfeit,
            String customerName,
            String customerPhone,
            boolean needVatInvoice,
            String vatCompanyName,
            String vatTaxCode,
            String vatInvoiceNumber,
            long refundDueAmount,
            boolean ledgerAllocationRecorded,
            long ledgerVenuePayableAmt
    ) {}

    record IssuedInvoiceRow(String invoiceNumber, String companyName, String taxCode, long vatAmount, Instant issuedAt, String status) {}

    record BookingReservationTotalsRow(UUID firstReservationId, long grossAmt, long depAmt) {}

    record PendingPayoutRequestDbRow(
            UUID id,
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

    record PartnerSettlementDbRow(
            UUID id,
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

    record VatInvoiceDbRow(
            UUID id,
            String invoiceNumber,
            UUID bookingId,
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

    record GatewayAggregateRow(String provider, long txCount, long collectedVol, long refundedVol) {}
}

