package com.yieldengine.builder;

import com.yieldengine.record.finance.PlatformRevenueReportResponse;
import com.yieldengine.record.finance.PlatformRevenueReportResponse.*;
import com.yieldengine.record.finance.ReconciliationReportResponse;
import com.yieldengine.repository.custom.AccountantRevenueRepositoryCustom.PartnerSeedRow;
import com.yieldengine.repository.custom.AccountantRevenueRepositoryCustom.RevenueOrderCalcInputRow;
import com.yieldengine.repository.custom.AccountantRevenueRepositoryCustom.TenantDisbursementAggregate;
import com.yieldengine.utils.CommonTextAndPageUtils;
import com.yieldengine.utils.MoneyMathUtils;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.TimeUnit;

/**
 * Encapsulates multi-dimensional revenue aggregation and builds {@link PlatformRevenueReportResponse}.
 */
public final class RevenueReportAccumulator {

    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter DAY_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private static final BigDecimal DEFAULT_COMMISSION_RATE = BigDecimal.valueOf(10.00);

    private final Map<UUID, TenantDisbursementAggregate> disbursedByTenant;
    private final Map<UUID, PartnerAccumulator> partnerMap = new LinkedHashMap<>();
    private final Map<String, DailyRevenueAccumulator> dailyMap = new TreeMap<>();
    private final Map<String, SportRevenueAccumulator> sportMap = new LinkedHashMap<>();
    private final List<OrderRevenueCalcRow> orderRows = new ArrayList<>();

    private long completedOrders;
    private long confirmedOrders;
    private long cancelledOrders;
    private long noShowOrders;
    private long vatInvoiceRequiredCount;
    private long vatInvoiceIssuedCount;
    private long grossMerchandiseValue;
    private long onlineEscrowCollected;
    private long counterRemainingCash;
    private long totalCustomerRefunded;
    private long totalForfeitedDeposits;
    private long realizedCompletedCommission;
    private long realizedForfeitCommission;
    private long accruedConfirmedCommission;
    private long totalPartnerGrossPayable;
    private long totalPartnerAccruedPayable;

    public RevenueReportAccumulator(Map<UUID, TenantDisbursementAggregate> disbursedByTenant) {
        this.disbursedByTenant = disbursedByTenant;
    }

    public void seedPartners(List<PartnerSeedRow> seeds) {
        for (PartnerSeedRow seed : seeds) {
            TenantDisbursementAggregate disb = disbursedByTenant.getOrDefault(
                    seed.tenantId(), new TenantDisbursementAggregate(0L, null));
            partnerMap.put(seed.tenantId(), FinanceAndRevenueBuilder.partnerAccumulator(
                    seed, CommonTextAndPageUtils.maskAccount(seed.bankAccountNumber()), disb));
        }
    }

    public void accept(RevenueOrderCalcInputRow row) {
        long lockedPrice = row.lockedPrice();
        long depositAmount = row.depositAmount();
        long refundAmount = row.refundAmount();
        long forfeitedAmount = row.forfeitedAmount();
        int resCnt = Math.max(1, row.bookingResCnt());

        long addOnAmount = Math.max(0L, row.bookingTotalAmount() - row.bookingSumLocked()) / resCnt;
        long onlinePaid = resolveOnlinePaid(row, resCnt);
        long grossOrderAmount = lockedPrice + addOnAmount;
        long counterRemaining = ("COMPLETED".equals(row.status()) || "CONFIRMED".equals(row.status()))
                ? Math.max(0L, grossOrderAmount - onlinePaid)
                : 0L;

        BigDecimal ratePct = row.ruleRatePct() != null ? row.ruleRatePct() : DEFAULT_COMMISSION_RATE;
        OrderRecognition calc = recognizeOrder(row, grossOrderAmount, onlinePaid, counterRemaining, ratePct);

        long vatComponent = Math.round(calc.platformCommission() * 10.0 / 110.0);
        long netPlatformRev = calc.platformCommission() - vatComponent;

        String vatInvoiceNumber = row.vatInvoiceNumber();
        boolean vatIssued = vatInvoiceNumber != null && !vatInvoiceNumber.isBlank();
        if (row.needVatInvoice() || vatIssued) vatInvoiceRequiredCount++;
        if (vatIssued) vatInvoiceIssuedCount++;

        UUID codeSource = row.bookingId() != null ? row.bookingId() : row.reservationId();
        String orderCode = "ORD-" + codeSource.toString().replace("-", "").substring(0, 8).toUpperCase(Locale.ROOT);
        orderRows.add(FinanceAndRevenueBuilder.orderRevenueCalcRow(
                row, orderCode, addOnAmount, grossOrderAmount, onlinePaid, counterRemaining,
                ratePct.doubleValue(), calc.state(), calc.platformCommission(), vatComponent,
                netPlatformRev, calc.partnerNet(), vatIssued));

        Instant eventTs = row.eventTs() != null ? row.eventTs() : Instant.now();
        String dayKey = DAY_FMT.format(eventTs.atZone(VN_ZONE).toLocalDate());
        dailyMap.computeIfAbsent(dayKey, DailyRevenueAccumulator::new)
                .accumulate(row.status(), grossOrderAmount, forfeitedAmount, depositAmount,
                        onlinePaid, calc.platformCommission(), calc.partnerNet(), refundAmount);

        TenantDisbursementAggregate disb = disbursedByTenant.getOrDefault(
                row.tenantId(), new TenantDisbursementAggregate(0L, null));
        partnerMap.computeIfAbsent(row.tenantId(), id -> FinanceAndRevenueBuilder.partnerAccumulator(
                        row, CommonTextAndPageUtils.maskAccount(row.tenantBankAcc()), ratePct.doubleValue(), disb))
                .accumulate(row.status(), grossOrderAmount, forfeitedAmount, depositAmount,
                        onlinePaid, refundAmount, calc.platformCommission(), calc.partnerNet());

        sportMap.computeIfAbsent(row.sportCode(), code -> SportRevenueAccumulator.builder()
                        .sportCode(code)
                        .sportName(row.sportName())
                        .build())
                .accumulate(row.status(), grossOrderAmount, forfeitedAmount, depositAmount,
                        onlinePaid, calc.platformCommission());
    }

    public PlatformRevenueReportResponse buildReport(
            UUID tenantId,
            Instant effectiveFrom,
            Instant effectiveTo,
            ReconciliationReportResponse recon,
            List<GatewayRevenueRow> gatewayRows,
            List<PartnerPayoutRequestRow> pendingPayoutRequests,
            List<PartnerSettlementHistoryRow> settlementHistory,
            List<VatInvoiceRecordRow> vatInvoices,
            long startedNs
    ) {
        long effectiveRefunded = recon.totalCustomerRefunds();
        long effectiveCompletedComm = realizedCompletedCommission;
        long ledgerCommissionTotal = recon.totalPlatformCommission();
        if (ledgerCommissionTotal > effectiveCompletedComm + realizedForfeitCommission) {
            effectiveCompletedComm += (ledgerCommissionTotal - (effectiveCompletedComm + realizedForfeitCommission));
        }

        long realizedPlatformRevenue = effectiveCompletedComm + realizedForfeitCommission;
        long grossSystemRevenue = realizedPlatformRevenue + accruedConfirmedCommission;
        double effectiveTakeRatePct = grossMerchandiseValue > 0
                ? Math.round((grossSystemRevenue * 10000.0) / grossMerchandiseValue) / 100.0
                : 0.0;

        long estimatedVatPayable = Math.round(realizedPlatformRevenue * 10.0 / 110.0);
        long estimatedGatewayFeeCost = Math.round(onlineEscrowCollected * 0.011);
        long netPlatformRevenueAfterVat = Math.max(0L, realizedPlatformRevenue - estimatedVatPayable);

        List<PartnerSettlementRow> partnerRows = partnerMap.values().stream()
                .map(PartnerAccumulator::toRow)
                .sorted(Comparator.comparingLong(PartnerSettlementRow::grossGmv).reversed())
                .toList();

        long effectivePartnerGrossPayable = Math.max(
                totalPartnerGrossPayable,
                partnerRows.stream().mapToLong(PartnerSettlementRow::grossPartnerPayable).sum());
        long totalPartnerDisbursed = disbursedByTenant.values().stream()
                .mapToLong(TenantDisbursementAggregate::totalDisbursed)
                .sum();
        long remainingPartnerPayable = partnerRows.stream().mapToLong(PartnerSettlementRow::remainingPayable).sum();

        List<DailyRevenueCalcPoint> dailySeries = dailyMap.values().stream()
                .map(DailyRevenueAccumulator::toPoint)
                .toList();
        List<SportRevenueRow> sportRows = sportMap.values().stream()
                .map(SportRevenueAccumulator::toRow)
                .sorted(Comparator.comparingLong(SportRevenueRow::totalCommission).reversed())
                .toList();

        long queryExecutionMs = Math.max(1L, TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNs));

        return PlatformRevenueReportResponse.builder()
                .tenantId(tenantId)
                .fromTime(effectiveFrom)
                .toTime(effectiveTo)
                .queryExecutionMs(queryExecutionMs)
                .totalActiveOrders(completedOrders + confirmedOrders + noShowOrders)
                .completedOrders(completedOrders)
                .confirmedOrders(confirmedOrders)
                .cancelledOrders(cancelledOrders)
                .noShowOrders(noShowOrders)
                .vatInvoiceRequiredCount(vatInvoiceRequiredCount)
                .vatInvoiceIssuedCount(vatInvoiceIssuedCount)
                .grossMerchandiseValue(grossMerchandiseValue)
                .onlineEscrowCollected(onlineEscrowCollected)
                .counterRemainingCash(counterRemainingCash)
                .totalCustomerRefunded(effectiveRefunded)
                .pendingCustomerRefunds(Math.max(0L, recon.totalCustomerRefundsPending()))
                .totalForfeitedDeposits(totalForfeitedDeposits)
                .realizedCompletedCommission(effectiveCompletedComm)
                .realizedForfeitCommission(realizedForfeitCommission)
                .realizedPlatformRevenue(realizedPlatformRevenue)
                .accruedConfirmedCommission(accruedConfirmedCommission)
                .grossSystemRevenue(grossSystemRevenue)
                .effectiveTakeRatePct(effectiveTakeRatePct)
                .estimatedVatPayable(estimatedVatPayable)
                .estimatedGatewayFeeCost(estimatedGatewayFeeCost)
                .netPlatformRevenueAfterVat(netPlatformRevenueAfterVat)
                .taxTreatmentStatus("NOT_CONFIGURED_REVIEW_REQUIRED")
                .taxTreatmentNote("VAT amount is a legacy estimate, not a tax determination. Validate the effective tax category, taxable base, invoicing treatment and seller withholding obligations with the accountant before filing.")
                .totalPartnerGrossPayable(effectivePartnerGrossPayable)
                .totalPartnerAccruedPayable(totalPartnerAccruedPayable)
                .totalPartnerDisbursed(totalPartnerDisbursed)
                .remainingPartnerPayable(remainingPartnerPayable)
                .doubleEntryBalanced(recon.doubleEntryBalanced())
                .dailySeries(dailySeries)
                .partnerSettlements(partnerRows)
                .pendingPayoutRequests(pendingPayoutRequests)
                .settlementHistory(settlementHistory)
                .sportBreakdown(sportRows)
                .gatewayBreakdown(gatewayRows)
                .orderRows(orderRows)
                .vatInvoices(vatInvoices)
                .build();
    }

    private static long resolveOnlinePaid(RevenueOrderCalcInputRow row, int resCnt) {
        long onlinePaid = 0L;
        if (row.bookingPaidAmt() > 0) {
            onlinePaid = row.bookingSumLocked() > 0
                    ? Math.round((double) row.bookingPaidAmt() * row.lockedPrice() / row.bookingSumLocked())
                    : row.bookingPaidAmt() / resCnt;
        }
        return onlinePaid;
    }

    /** Same frozen/legacy basis for reporting and new invoices; a configured deposit is not proof of collection. */
    public static long commissionFor(RevenueOrderCalcInputRow row) {
        long onlinePaid = resolveOnlinePaid(row, Math.max(1, row.bookingResCnt()));
        long gross = row.lockedPrice() + Math.max(0L, row.bookingTotalAmount() - row.bookingSumLocked()) / Math.max(1, row.bookingResCnt());
        boolean forfeit = "CANCELLED".equals(row.status()) || "NO_SHOW".equals(row.status());
        long basis = forfeit ? (row.forfeitedAmount() > 0 ? row.forfeitedAmount() : "NO_SHOW".equals(row.status()) ? row.depositAmount() : 0)
                : "RENTAL_PRICE".equals(row.ruleBasis()) ? row.lockedPrice()
                : "LOCKED_PRICE".equalsIgnoreCase(row.ruleBasis()) ? gross : onlinePaid;
        if (row.ledgerCommAmt() > 0 && !"CONFIRMED".equals(row.status())) return Math.min(row.ledgerCommAmt(), forfeit ? basis : gross);
        BigDecimal rate = forfeit && !row.ruleForfeit() ? BigDecimal.ZERO : row.ruleRatePct() != null ? row.ruleRatePct() : DEFAULT_COMMISSION_RATE;
        return MoneyMathUtils.halfUpPercentageCapped(basis, rate);
    }

    private OrderRecognition recognizeOrder(
            RevenueOrderCalcInputRow row,
            long grossOrderAmount,
            long onlinePaid,
            long counterRemaining,
            BigDecimal ratePct
    ) {
        String status = row.status();
        long depositAmount = row.depositAmount();
        long forfeitedAmount = row.forfeitedAmount();
        long ledgerCommAmt = row.ledgerCommAmt();
        long platformCommission = 0L;
        long partnerNet = 0L;
        String state;

        if ("COMPLETED".equals(status)) {
            completedOrders++;
            grossMerchandiseValue += grossOrderAmount;
            onlineEscrowCollected += onlinePaid;
            counterRemainingCash += counterRemaining;
            state = "REALIZED";

            long calcBase = "RENTAL_PRICE".equals(row.ruleBasis()) ? row.lockedPrice() : "LOCKED_PRICE".equalsIgnoreCase(row.ruleBasis())
                    ? grossOrderAmount
                    : Math.max(onlinePaid, depositAmount);
            platformCommission = commissionFor(row);
            platformCommission = Math.min(platformCommission, grossOrderAmount);
            partnerNet = onlinePaid - platformCommission;

            realizedCompletedCommission += platformCommission;
            totalPartnerGrossPayable += partnerNet;
        } else if ("CONFIRMED".equals(status)) {
            confirmedOrders++;
            grossMerchandiseValue += grossOrderAmount;
            onlineEscrowCollected += onlinePaid;
            counterRemainingCash += counterRemaining;
            state = "ACCRUED";

            long calcBase = "RENTAL_PRICE".equals(row.ruleBasis()) ? row.lockedPrice() : "LOCKED_PRICE".equalsIgnoreCase(row.ruleBasis())
                    ? grossOrderAmount
                    : Math.max(onlinePaid, depositAmount);
            platformCommission = commissionFor(row);
            platformCommission = Math.min(platformCommission, grossOrderAmount);
            partnerNet = Math.max(0L, onlinePaid - platformCommission);

            accruedConfirmedCommission += platformCommission;
            totalPartnerAccruedPayable += partnerNet;
        } else if ("NO_SHOW".equals(status)) {
            noShowOrders++;
            long effectiveForfeit = forfeitedAmount > 0 ? forfeitedAmount : depositAmount;
            grossMerchandiseValue += effectiveForfeit;
            onlineEscrowCollected += onlinePaid;
            totalForfeitedDeposits += effectiveForfeit;
            state = "FORFEIT_REALIZED";

            BigDecimal forfeitRate = row.ruleForfeit() ? ratePct : BigDecimal.ZERO;
            platformCommission = ledgerCommAmt > 0
                    ? ledgerCommAmt
                    : MoneyMathUtils.halfUpPercentageCapped(effectiveForfeit, forfeitRate);
            partnerNet = Math.max(0L, effectiveForfeit - platformCommission);

            realizedForfeitCommission += platformCommission;
            totalPartnerGrossPayable += partnerNet;
        } else {
            cancelledOrders++;
            onlineEscrowCollected += onlinePaid;
            totalCustomerRefunded += row.refundAmount();
            totalForfeitedDeposits += forfeitedAmount;
            if (forfeitedAmount > 0) {
                state = "FORFEIT_REALIZED";
                BigDecimal forfeitRate = row.ruleForfeit() ? ratePct : BigDecimal.ZERO;
                platformCommission = ledgerCommAmt > 0
                        ? ledgerCommAmt
                        : MoneyMathUtils.halfUpPercentageCapped(forfeitedAmount, forfeitRate);
                partnerNet = Math.max(0L, forfeitedAmount - platformCommission);
                realizedForfeitCommission += platformCommission;
                totalPartnerGrossPayable += partnerNet;
            } else {
                state = row.refundDueAmount() > row.refundAmount() ? "REFUND_PENDING"
                        : row.refundAmount() > 0 ? "REFUNDED_ZERO" : "CANCELLED_ZERO";
            }
        }
        return new OrderRecognition(state, platformCommission, partnerNet);
    }

    private record OrderRecognition(String state, long platformCommission, long partnerNet) {}
}

