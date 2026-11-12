package com.yieldengine.builder;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.entity.Tenant;
import com.yieldengine.record.finance.PartnerEscrowWalletResponse;
import com.yieldengine.record.finance.PersonalIdentityKycDto;
import com.yieldengine.record.finance.PlatformRevenueReportResponse;
import com.yieldengine.record.finance.PlatformRevenueReportResponse.GatewayRevenueRow;
import com.yieldengine.record.finance.PlatformRevenueReportResponse.OrderRevenueCalcRow;
import com.yieldengine.record.finance.PlatformRevenueReportResponse.PartnerPayoutRequestRow;
import com.yieldengine.record.finance.PlatformRevenueReportResponse.PartnerSettlementHistoryRow;
import com.yieldengine.record.finance.PlatformRevenueReportResponse.PartnerSettlementRow;
import com.yieldengine.record.finance.PlatformRevenueReportResponse.VatInvoiceRecordRow;
import com.yieldengine.record.finance.TenantBankKycRequestDto;
import com.yieldengine.repository.custom.AccountantRevenueRepositoryCustom.GatewayAggregateRow;
import com.yieldengine.repository.custom.AccountantRevenueRepositoryCustom.PartnerSeedRow;
import com.yieldengine.repository.custom.AccountantRevenueRepositoryCustom.PartnerSettlementDbRow;
import com.yieldengine.repository.custom.AccountantRevenueRepositoryCustom.PendingPayoutRequestDbRow;
import com.yieldengine.repository.custom.AccountantRevenueRepositoryCustom.RevenueOrderCalcInputRow;
import com.yieldengine.repository.custom.AccountantRevenueRepositoryCustom.TenantDisbursementAggregate;
import com.yieldengine.repository.custom.AccountantRevenueRepositoryCustom.VatInvoiceDbRow;
import com.yieldengine.utils.CommonTextAndPageUtils;

import java.sql.Date;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.UUID;

/**
 * Centralized builders for Finance, Revenue, Escrow Wallet, and Bank/Identity KYC DTOs.
 */
public final class FinanceAndRevenueBuilder {

    private static final TypeReference<List<String>> LIST_STRING_TYPE = new TypeReference<>() {};

    private FinanceAndRevenueBuilder() {
    }

    public static PartnerAccumulator partnerAccumulator(
            PartnerSeedRow seed,
            String maskedBankAccountNumber,
            TenantDisbursementAggregate disbursed
    ) {
        return PartnerAccumulator.builder()
                .tenantId(seed.tenantId())
                .tenantCode(seed.code())
                .tenantName(seed.name())
                .taxCode(seed.taxCode())
                .bankCode(seed.bankCode())
                .bankAccountNumber(maskedBankAccountNumber)
                .bankAccountHolder(seed.bankAccountHolder())
                .commissionRatePct(seed.ratePercent().doubleValue())
                .commissionBasis(seed.commissionBasis())
                .alreadyDisbursed(disbursed.totalDisbursed())
                .lastDisbursedAt(disbursed.lastDisbursedAt())
                .build();
    }

    public static PartnerAccumulator partnerAccumulator(
            RevenueOrderCalcInputRow row,
            String maskedBankAccountNumber,
            double ratePctDouble,
            TenantDisbursementAggregate disbursed
    ) {
        return PartnerAccumulator.builder()
                .tenantId(row.tenantId())
                .tenantCode(row.tenantCode())
                .tenantName(row.tenantName())
                .taxCode(row.tenantTaxCode())
                .bankCode(row.tenantBankCode())
                .bankAccountNumber(maskedBankAccountNumber)
                .bankAccountHolder(row.tenantBankHolder())
                .commissionRatePct(ratePctDouble)
                .commissionBasis(row.ruleBasis())
                .alreadyDisbursed(disbursed.totalDisbursed())
                .lastDisbursedAt(disbursed.lastDisbursedAt())
                .build();
    }

    public static OrderRevenueCalcRow orderRevenueCalcRow(
            RevenueOrderCalcInputRow row,
            String orderCode,
            long addOnAmount,
            long grossOrderAmount,
            long onlinePaid,
            long counterRemaining,
            double ratePct,
            String recognitionState,
            long platformCommission,
            long vatComponent,
            long netPlatformRev,
            long partnerNet,
            boolean vatIssued
    ) {
        return OrderRevenueCalcRow.builder()
                .reservationId(row.reservationId())
                .bookingId(row.bookingId())
                .orderCode(orderCode)
                .slotStart(row.slotStart())
                .createdAt(row.createdAt())
                .tenantId(row.tenantId())
                .tenantName(row.tenantName())
                .groupName(row.groupName())
                .sportName(row.sportName())
                .unitNumber(row.unitNumber())
                .customerName(row.customerName())
                .customerPhone(row.customerPhone())
                .status(row.status())
                .lockedPrice(row.lockedPrice())
                .addOnAmount(addOnAmount)
                .grossOrderAmount(grossOrderAmount)
                .onlinePaid(onlinePaid)
                .counterRemaining(counterRemaining)
                .refundAmount(row.refundAmount())
                .forfeitedAmount(row.forfeitedAmount())
                .commissionRatePct(ratePct)
                .commissionBasis(row.ruleBasis())
                .revenueRecognitionState(recognitionState)
                .platformCommissionAmount(platformCommission)
                .vatComponentAmount(vatComponent)
                .netPlatformRevenue(netPlatformRev)
                .partnerNetAmount(partnerNet)
                .paymentProvider(row.paymentProvider())
                .needVatInvoice(row.needVatInvoice())
                .vatCompanyName(row.vatCompanyName())
                .vatTaxCode(row.vatTaxCode())
                .vatInvoiceIssued(vatIssued)
                .vatInvoiceNumber(row.vatInvoiceNumber())
                .build();
    }

    public static PartnerEscrowWalletResponse partnerEscrowWallet(
            Tenant tenant,
            PlatformRevenueReportResponse report,
            PartnerSettlementRow snap,
            String resolvedBankCode,
            String resolvedBankName,
            String resolvedMaskedAcc,
            String rawAcc,
            String resolvedHolder,
            List<TenantBankKycRequestDto> bankRequests
    ) {
        return PartnerEscrowWalletResponse.builder()
                .tenantId(tenant.getId())
                .tenantCode(tenant.getCode())
                .tenantName(tenant.getName())
                .legalEntityName(tenant.getLegalEntityName() != null ? tenant.getLegalEntityName() : tenant.getName())
                .taxCode(snap != null && !snap.taxCode().isBlank() ? snap.taxCode() : Objects.toString(tenant.getTaxCode(), "—"))
                .bankCode(resolvedBankCode)
                .bankName(resolvedBankName)
                .maskedBankAccountNumber(resolvedMaskedAcc)
                .bankAccountNumberRaw(rawAcc)
                .bankAccountHolder(resolvedHolder)
                .bankVerified(Boolean.TRUE.equals(tenant.getBankVerified()))
                .bankVerifiedAt(tenant.getBankVerifiedAt())
                .directTransferEnabled(Boolean.TRUE.equals(tenant.getDirectTransferEnabled()))
                .commissionRatePct(snap != null ? snap.commissionRatePct() : 10.0)
                .commissionBasis(snap != null ? snap.commissionBasis() : "COLLECTED_DEPOSIT")
                .completedOrders(report.completedOrders())
                .confirmedOrders(report.confirmedOrders())
                .grossGmv(report.grossMerchandiseValue())
                .onlineEscrowCollected(report.onlineEscrowCollected())
                .realizedCommissionDeducted(report.realizedPlatformRevenue())
                .accruedCommissionPending(report.accruedConfirmedCommission())
                .grossPartnerPayable(report.totalPartnerGrossPayable())
                .alreadyDisbursed(report.totalPartnerDisbursed())
                .withdrawableBalance(report.remainingPartnerPayable())
                .pendingRequests(report.pendingPayoutRequests())
                .settlementHistory(report.settlementHistory())
                .vatInvoices(report.vatInvoices())
                .bankKycRequests(bankRequests)
                .acceptedPaymentProviders(tenant.resolveAcceptedPaymentProviders())
                .build();
    }

    public static PartnerPayoutRequestRow partnerPayoutRequestRow(PendingPayoutRequestDbRow row) {
        return PartnerPayoutRequestRow.builder()
                .requestId(row.id())
                .requestCode(row.requestCode())
                .tenantId(row.tenantId())
                .tenantName(row.tenantName())
                .requestedAmount(row.requestedAmount())
                .note(row.note())
                .status(row.status())
                .requestedAt(row.requestedAt())
                .bankCode(row.bankCode())
                .bankAccountNumber(CommonTextAndPageUtils.maskAccount(row.bankAccountNumber()))
                .bankAccountHolder(row.bankAccountHolder())
                .build();
    }

    public static GatewayRevenueRow gatewayRevenueRow(GatewayAggregateRow row, long grandCollected) {
        return GatewayRevenueRow.builder()
                .provider(row.provider())
                .transactionsCount(row.txCount())
                .collectedVolume(row.collectedVol())
                .refundedVolume(row.refundedVol())
                .netClearedVolume(Math.max(0L, row.collectedVol() - row.refundedVol()))
                .sharePct(grandCollected > 0 ? Math.round(row.collectedVol() * 1000.0 / grandCollected) / 10.0 : 0.0)
                .build();
    }

    public static PartnerSettlementHistoryRow partnerSettlementHistoryRow(
            PartnerSettlementDbRow row,
            String maskedBankAccountNumber
    ) {
        return PartnerSettlementHistoryRow.builder()
                .settlementId(row.id())
                .settlementCode(row.settlementCode())
                .tenantId(row.tenantId())
                .tenantName(row.tenantName())
                .journalId(row.journalId())
                .periodLabel(row.periodLabel())
                .disbursedAmount(row.disbursedAmount())
                .remainingAfterSnapshot(row.remainingAfterSnapshot())
                .bankCode(row.bankCode())
                .bankAccountNumber(maskedBankAccountNumber)
                .bankAccountHolder(row.bankAccountHolder())
                .bankTransferRef(row.bankTransferRef())
                .status(row.status())
                .note(row.note())
                .disbursedAt(row.disbursedAt())
                .build();
    }

    public static VatInvoiceRecordRow vatInvoiceRecordRow(VatInvoiceDbRow row) {
        UUID bookingId = row.bookingId();
        String orderCode = "ORD-" + bookingId.toString().replace("-", "").substring(0, 8).toUpperCase(Locale.ROOT);
        return VatInvoiceRecordRow.builder()
                .invoiceId(row.id())
                .invoiceNumber(row.invoiceNumber())
                .bookingId(bookingId)
                .orderCode(orderCode)
                .tenantId(row.tenantId())
                .tenantName(row.tenantName())
                .buyerCompanyName(row.buyerCompanyName())
                .buyerTaxCode(row.buyerTaxCode())
                .grossOrderAmount(row.grossOrderAmount())
                .taxableCommissionAmount(row.taxableCommissionAmount())
                .vatAmount(row.vatAmount())
                .netRevenueAfterVat(row.netRevenueAfterVat())
                .status(row.status())
                .issuedAt(row.issuedAt())
                .build();
    }

    public static TenantBankKycRequestDto bankKycRequestFromResultSet(ResultSet rs, ObjectMapper objectMapper)
            throws SQLException {
        String rawAcc = rs.getString("bank_account_number");
        String rawCccd = rs.getString("representative_cccd");
        Timestamp revTs = rs.getTimestamp("reviewed_at");
        return TenantBankKycRequestDto.builder()
                .id(rs.getObject("id", UUID.class))
                .requestCode(rs.getString("request_code"))
                .tenantId(rs.getObject("tenant_id", UUID.class))
                .tenantName(rs.getString("tenant_name"))
                .submittedBy(rs.getObject("submitted_by", UUID.class))
                .submittedByName(rs.getString("submitted_by_name"))
                .bankCode(rs.getString("bank_code"))
                .bankName(rs.getString("bank_name"))
                .bankAccountNumber(rawAcc)
                .maskedBankAccountNumber(maskTail(rawAcc, 4))
                .bankAccountHolder(rs.getString("bank_account_holder"))
                .branchName(rs.getString("branch_name"))
                .maskedRepresentativeCccd(maskTail(rawCccd, 4))
                .representativeName(rs.getString("representative_name"))
                .taxCode(rs.getString("tax_code"))
                .proofNote(rs.getString("proof_note"))
                .holderMatchScore(rs.getInt("holder_match_score"))
                .autoCheckFlags(fromJsonList(objectMapper, rs.getString("auto_check_flags")))
                .status(rs.getString("status"))
                .reviewNote(rs.getString("review_note"))
                .reviewedAt(revTs != null ? revTs.toInstant() : null)
                .createdAt(rs.getTimestamp("created_at").toInstant())
                .build();
    }

    public static PersonalIdentityKycDto personalIdentityKycFromResultSet(ResultSet rs, ObjectMapper objectMapper)
            throws SQLException {
        Date dob = rs.getDate("date_of_birth");
        Timestamp verTs = rs.getTimestamp("verified_at");
        return PersonalIdentityKycDto.builder()
                .id(rs.getObject("id", UUID.class))
                .submissionCode(rs.getString("submission_code"))
                .userId(rs.getObject("user_id", UUID.class))
                .username(rs.getString("username"))
                .fullName(rs.getString("full_name"))
                .maskedCccdNumber(maskTail(rs.getString("cccd_number"), 4))
                .dateOfBirth(dob != null ? dob.toLocalDate() : null)
                .gender(rs.getString("gender"))
                .permanentAddress(rs.getString("permanent_address"))
                .verificationNote(rs.getString("verification_note"))
                .riskFlags(fromJsonList(objectMapper, rs.getString("risk_flags")))
                .status(rs.getString("status"))
                .reviewNote(rs.getString("review_note"))
                .verifiedAt(verTs != null ? verTs.toInstant() : null)
                .createdAt(rs.getTimestamp("created_at").toInstant())
                .build();
    }

    private static String maskTail(String raw, int keep) {
        if (raw == null || raw.isBlank()) return "—";
        String t = raw.trim();
        if (t.length() <= keep) return t;
        return "*".repeat(Math.min(6, t.length() - keep)) + t.substring(t.length() - keep);
    }

    private static List<String> fromJsonList(ObjectMapper objectMapper, String json) {
        if (json == null || json.isBlank()) return List.of();
        try {
            return objectMapper.readValue(json, LIST_STRING_TYPE);
        } catch (Exception ex) {
            return List.of();
        }
    }
}

