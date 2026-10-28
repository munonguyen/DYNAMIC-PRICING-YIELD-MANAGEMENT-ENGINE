package com.yieldengine.service;

import com.yieldengine.entity.Booking;
import com.yieldengine.entity.LedgerJournal;
import com.yieldengine.entity.Tenant;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.record.finance.*;
import com.yieldengine.record.finance.PlatformRevenueReportResponse.*;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.BookingRepository;
import com.yieldengine.repository.TenantRepository;
import com.yieldengine.utils.MoneyMathUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;
import java.util.concurrent.TimeUnit;

@Service
@RequiredArgsConstructor
public class AccountantRevenueService {

    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter DAY_FMT = DateTimeFormatter.ofPattern("yyyy-MM-dd");
    private static final BigDecimal DEFAULT_COMMISSION_RATE = BigDecimal.valueOf(10.00);
    private static final Instant MIN_REPORT_INSTANT = Instant.parse("2020-01-01T00:00:00Z");

    private final JdbcTemplate jdbcTemplate;
    private final FinanceLedgerService financeLedgerService;
    private final TenantRepository tenantRepository;
    private final BookingRepository bookingRepository;
    private final AuditLogService auditLogService;
    private final UserNotificationService userNotificationService;

    private record TenantDisbursementAggregate(
            long totalDisbursed,
            Instant lastDisbursedAt
    ) {}

    @Transactional(readOnly = true)
    public PlatformRevenueReportResponse buildRevenueReport(UUID tenantId, Instant from, Instant to) {
        long startedNs = System.nanoTime();
        Instant effectiveFrom = from != null ? from : MIN_REPORT_INSTANT;
        Instant effectiveTo = to != null ? to : Instant.now().plusSeconds(365L * 86400L);

        ReconciliationReportResponse recon = financeLedgerService.reconcile(tenantId, from, to);
        Map<UUID, TenantDisbursementAggregate> disbursedByTenant = loadTenantDisbursements(tenantId, effectiveFrom, effectiveTo);

        Map<UUID, PartnerAccumulator> partnerMap = new LinkedHashMap<>();
        seedPartnerAccumulatorsFromDb(tenantId, disbursedByTenant, partnerMap);

        // Single-pass indexed PostgreSQL 16 CTE pushing booking, payment, commission rule & VAT invoice joins into DB
        List<Object> params = new ArrayList<>();
        StringBuilder cteSql = new StringBuilder("""
            WITH filtered_res AS (
                SELECT
                    r.id AS reservation_id,
                    r.booking_id,
                    r.tenant_id,
                    r.group_id,
                    r.unit_id,
                    r.user_id,
                    r.slot_start,
                    r.status,
                    r.locked_price,
                    r.deposit_amount,
                    r.refund_amount,
                    r.forfeited_amount,
                    COALESCE(r.checked_in_at, r.no_show_marked_at, r.cancelled_at, r.confirmed_at, r.created_at) AS event_ts,
                    r.created_at
                FROM reservations r
                WHERE r.status IN ('COMPLETED', 'CONFIRMED', 'NO_SHOW', 'CANCELLED')
                  AND COALESCE(r.checked_in_at, r.no_show_marked_at, r.cancelled_at, r.confirmed_at, r.created_at) >= ?
                  AND COALESCE(r.checked_in_at, r.no_show_marked_at, r.cancelled_at, r.confirmed_at, r.created_at) <= ?
            """);
        params.add(Timestamp.from(effectiveFrom));
        params.add(Timestamp.from(effectiveTo));
        if (tenantId != null) {
            cteSql.append(" AND r.tenant_id = ? ");
            params.add(tenantId);
        }
        cteSql.append("""
            ),
            booking_scope AS (
                SELECT DISTINCT booking_id FROM filtered_res WHERE booking_id IS NOT NULL
            ),
            booking_res_totals AS (
                SELECT r2.booking_id, SUM(r2.locked_price) AS sum_locked, COUNT(*) AS res_cnt
                FROM reservations r2
                JOIN booking_scope bs ON bs.booking_id = r2.booking_id
                GROUP BY r2.booking_id
            ),
            booking_pay_totals AS (
                SELECT
                    p.booking_id,
                    COALESCE(SUM(CASE WHEN p.status = 'SUCCESS' AND p.payment_type IN ('DEPOSIT', 'BALANCE') THEN p.amount ELSE 0 END), 0) AS paid_amt,
                    COALESCE(MAX(CASE WHEN p.payment_type IN ('DEPOSIT', 'BALANCE') THEN p.provider END), MAX(p.provider), 'ESCROW') AS provider
                FROM payments p
                JOIN booking_scope bs ON bs.booking_id = p.booking_id
                GROUP BY p.booking_id
            ),
            res_ledger_comm AS (
                SELECT le.reservation_id, SUM(le.amount) AS comm_amt
                FROM ledger_entries le
                WHERE le.reservation_id IN (SELECT reservation_id FROM filtered_res)
                  AND le.account_code = 'PLATFORM_COMMISSION_REVENUE'
                  AND le.direction = 'CREDIT'
                GROUP BY le.reservation_id
            )
            SELECT
                fr.reservation_id,
                fr.booking_id,
                fr.tenant_id,
                t.code AS tenant_code,
                t.name AS tenant_name,
                COALESCE(t.tax_code, '') AS tenant_tax_code,
                COALESCE(t.bank_code, '') AS tenant_bank_code,
                COALESCE(t.bank_account_number, '') AS tenant_bank_acc,
                COALESCE(t.bank_account_holder, t.name) AS tenant_bank_holder,
                rg.name AS group_name,
                COALESCE(st.code, 'OTHER') AS sport_code,
                COALESCE(st.name, 'Khác') AS sport_name,
                COALESCE(u.unit_number, 'SAN_01') AS unit_number,
                fr.slot_start,
                fr.event_ts,
                fr.created_at,
                fr.status,
                fr.locked_price,
                fr.deposit_amount,
                fr.refund_amount,
                fr.forfeited_amount,
                COALESCE(b.total_amount, fr.locked_price) AS booking_total_amount,
                COALESCE(brt.sum_locked, fr.locked_price) AS booking_sum_locked,
                COALESCE(brt.res_cnt, 1) AS booking_res_cnt,
                COALESCE(bpt.paid_amt, 0) AS booking_paid_amt,
                COALESCE(bpt.provider, 'ESCROW_DEPOSIT') AS payment_provider,
                COALESCE(rlc.comm_amt, 0) AS ledger_comm_amt,
                COALESCE(rule_match.rate_percent, 10.00) AS rule_rate_pct,
                COALESCE(rule_match.commission_basis, 'COLLECTED_DEPOSIT') AS rule_basis,
                COALESCE(rule_match.applies_to_forfeit, true) AS rule_forfeit,
                COALESCE(NULLIF(TRIM(b.contact_name), ''), NULLIF(TRIM(CONCAT(usr.first_name, ' ', usr.last_name)), ''), 'Khách đặt sân') AS customer_name,
                COALESCE(NULLIF(TRIM(b.contact_phone), ''), COALESCE(usr.phone, '')) AS customer_phone,
                COALESCE(b.need_vat_invoice, false) AS need_vat_invoice,
                COALESCE(vi.buyer_company_name, b.vat_company_name, '') AS vat_company_name,
                COALESCE(vi.buyer_tax_code, b.vat_tax_code, '') AS vat_tax_code,
                COALESCE(vi.invoice_number, '') AS vat_invoice_number
            FROM filtered_res fr
            JOIN tenants t ON t.id = fr.tenant_id
            JOIN resource_groups rg ON rg.id = fr.group_id AND rg.tenant_id = fr.tenant_id
            LEFT JOIN sport_types st ON st.id = rg.sport_type_id
            LEFT JOIN units u ON u.id = fr.unit_id
            LEFT JOIN bookings b ON b.id = fr.booking_id
            LEFT JOIN users usr ON usr.id = fr.user_id
            LEFT JOIN booking_res_totals brt ON brt.booking_id = fr.booking_id
            LEFT JOIN booking_pay_totals bpt ON bpt.booking_id = fr.booking_id
            LEFT JOIN res_ledger_comm rlc ON rlc.reservation_id = fr.reservation_id
            LEFT JOIN vat_invoices vi ON vi.booking_id = fr.booking_id AND vi.status = 'ISSUED'
            LEFT JOIN LATERAL (
                SELECT cr.rate_percent, cr.commission_basis, cr.applies_to_forfeit
                FROM commission_rules cr
                WHERE cr.status = 'ACTIVE'
                  AND (cr.tenant_id = fr.tenant_id OR cr.tenant_id IS NULL)
                  AND (cr.sport_type_id = rg.sport_type_id OR cr.sport_type_id IS NULL)
                  AND cr.effective_period @> NOW()
                ORDER BY (cr.tenant_id IS NOT NULL) DESC, (cr.sport_type_id IS NOT NULL) DESC, cr.created_at DESC
                LIMIT 1
            ) rule_match ON true
            ORDER BY fr.event_ts DESC, fr.slot_start DESC
            """);

        List<OrderRevenueCalcRow> orderRows = new ArrayList<>();
        Map<String, DailyAccumulator> dailyMap = new TreeMap<>();
        Map<String, SportAccumulator> sportMap = new LinkedHashMap<>();

        long[] counters = new long[14];
        // counters indices:
        // 0: completedOrders, 1: confirmedOrders, 2: cancelledOrders, 3: noShowOrders,
        // 4: vatInvoiceRequiredCount, 5: vatInvoiceIssuedCount,
        // 6: grossMerchandiseValue, 7: onlineEscrowCollected, 8: counterRemainingCash,
        // 9: totalCustomerRefunded, 10: totalForfeitedDeposits,
        // 11: realizedCompletedCommission, 12: realizedForfeitCommission, 13: accruedConfirmedCommission

        long[] partnerTotals = new long[2]; // 0: totalPartnerGrossPayable, 1: totalPartnerAccruedPayable

        jdbcTemplate.query(cteSql.toString(), rs -> {
            UUID resId = rs.getObject("reservation_id", UUID.class);
            UUID bookingId = rs.getObject("booking_id", UUID.class);
            UUID rowTenantId = rs.getObject("tenant_id", UUID.class);
            String tenantCode = rs.getString("tenant_code");
            String tenantName = rs.getString("tenant_name");
            String groupName = rs.getString("group_name");
            String sportCode = rs.getString("sport_code");
            String sportName = rs.getString("sport_name");
            String unitNumber = rs.getString("unit_number");

            Instant slotStart = toInstant(rs.getTimestamp("slot_start"));
            Instant eventTs = toInstant(rs.getTimestamp("event_ts"));
            Instant createdAt = toInstant(rs.getTimestamp("created_at"));

            String status = rs.getString("status");
            long lockedPrice = rs.getLong("locked_price");
            long depositAmount = rs.getLong("deposit_amount");
            long refundAmount = rs.getLong("refund_amount");
            long forfeitedAmount = rs.getLong("forfeited_amount");
            long bookingTotal = rs.getLong("booking_total_amount");
            long sumLocked = rs.getLong("booking_sum_locked");
            int resCnt = Math.max(1, rs.getInt("booking_res_cnt"));
            long bookingPaidAmt = rs.getLong("booking_paid_amt");
            String paymentProvider = rs.getString("payment_provider");
            long ledgerCommAmt = rs.getLong("ledger_comm_amt");

            BigDecimal rawRatePct = rs.getBigDecimal("rule_rate_pct");
            final BigDecimal ratePct = rawRatePct != null ? rawRatePct : DEFAULT_COMMISSION_RATE;
            final double ratePctDouble = ratePct.doubleValue();
            String basis = rs.getString("rule_basis");
            boolean appliesToForfeit = rs.getBoolean("rule_forfeit");

            long extraAddOnPool = Math.max(0L, bookingTotal - sumLocked);
            long addOnAmount = extraAddOnPool / resCnt;
            long onlinePaid = depositAmount;
            if (bookingPaidAmt > 0) {
                onlinePaid = sumLocked > 0
                        ? Math.round((double) bookingPaidAmt * lockedPrice / sumLocked)
                        : bookingPaidAmt / resCnt;
            }
            if ("CANCELLED".equals(status) && onlinePaid < refundAmount + forfeitedAmount) {
                onlinePaid = refundAmount + forfeitedAmount;
            }
            if ("NO_SHOW".equals(status) && onlinePaid < forfeitedAmount) {
                onlinePaid = forfeitedAmount;
            }

            long grossOrderAmount = lockedPrice + addOnAmount;
            long counterRemaining = ("COMPLETED".equals(status) || "CONFIRMED".equals(status))
                    ? Math.max(0L, grossOrderAmount - onlinePaid)
                    : 0L;

            String recognitionState;
            long platformCommission = 0;
            long partnerNet = 0;

            if ("COMPLETED".equals(status)) {
                counters[0]++;
                counters[6] += grossOrderAmount;
                counters[7] += onlinePaid;
                counters[8] += counterRemaining;
                recognitionState = "REALIZED";

                long calcBase = "LOCKED_PRICE".equalsIgnoreCase(basis)
                        ? grossOrderAmount
                        : Math.max(onlinePaid, depositAmount);
                platformCommission = ledgerCommAmt > 0
                        ? ledgerCommAmt
                        : MoneyMathUtils.halfUpPercentageCapped(calcBase, ratePct);
                platformCommission = Math.min(platformCommission, grossOrderAmount);
                partnerNet = Math.max(0L, onlinePaid - platformCommission);

                counters[11] += platformCommission;
                partnerTotals[0] += partnerNet;
            } else if ("CONFIRMED".equals(status)) {
                counters[1]++;
                counters[6] += grossOrderAmount;
                counters[7] += onlinePaid;
                counters[8] += counterRemaining;
                recognitionState = "ACCRUED";

                long calcBase = "LOCKED_PRICE".equalsIgnoreCase(basis)
                        ? grossOrderAmount
                        : Math.max(onlinePaid, depositAmount);
                platformCommission = MoneyMathUtils.halfUpPercentageCapped(calcBase, ratePct);
                platformCommission = Math.min(platformCommission, grossOrderAmount);
                partnerNet = Math.max(0L, onlinePaid - platformCommission);

                counters[13] += platformCommission;
                partnerTotals[1] += partnerNet;
            } else if ("NO_SHOW".equals(status)) {
                counters[3]++;
                long effectiveForfeit = forfeitedAmount > 0 ? forfeitedAmount : depositAmount;
                counters[6] += effectiveForfeit;
                counters[7] += Math.max(onlinePaid, effectiveForfeit);
                counters[10] += effectiveForfeit;
                recognitionState = "FORFEIT_REALIZED";

                BigDecimal forfeitRate = appliesToForfeit ? ratePct : BigDecimal.ZERO;
                platformCommission = ledgerCommAmt > 0
                        ? ledgerCommAmt
                        : MoneyMathUtils.halfUpPercentageCapped(effectiveForfeit, forfeitRate);
                partnerNet = Math.max(0L, effectiveForfeit - platformCommission);

                counters[12] += platformCommission;
                partnerTotals[0] += partnerNet;
            } else {
                counters[2]++;
                counters[7] += onlinePaid;
                counters[9] += refundAmount;
                counters[10] += forfeitedAmount;
                if (forfeitedAmount > 0) {
                    recognitionState = "FORFEIT_REALIZED";
                    BigDecimal forfeitRate = appliesToForfeit ? ratePct : BigDecimal.ZERO;
                    platformCommission = ledgerCommAmt > 0
                            ? ledgerCommAmt
                            : MoneyMathUtils.halfUpPercentageCapped(forfeitedAmount, forfeitRate);
                    partnerNet = Math.max(0L, forfeitedAmount - platformCommission);
                    counters[12] += platformCommission;
                    partnerTotals[0] += partnerNet;
                } else {
                    recognitionState = "REFUNDED_ZERO";
                }
            }

            long vatComponent = Math.round(platformCommission * 10.0 / 110.0);
            long netPlatformRev = platformCommission - vatComponent;

            boolean needVat = rs.getBoolean("need_vat_invoice");
            String vatCompany = rs.getString("vat_company_name");
            String vatTaxCode = rs.getString("vat_tax_code");
            String vatInvoiceNumber = rs.getString("vat_invoice_number");
            boolean vatIssued = vatInvoiceNumber != null && !vatInvoiceNumber.isBlank();

            if (needVat || vatIssued) counters[4]++;
            if (vatIssued) counters[5]++;

            String shortHex = (bookingId != null ? bookingId : resId).toString().replace("-", "").substring(0, 8).toUpperCase(Locale.ROOT);
            String orderCode = "ORD-" + shortHex;

            if (orderRows.size() < 250) {
                orderRows.add(new OrderRevenueCalcRow(
                        resId,
                        bookingId,
                        orderCode,
                        slotStart,
                        createdAt,
                        rowTenantId,
                        tenantName,
                        groupName,
                        sportName,
                        unitNumber,
                        rs.getString("customer_name"),
                        rs.getString("customer_phone"),
                        status,
                        lockedPrice,
                        addOnAmount,
                        grossOrderAmount,
                        onlinePaid,
                        counterRemaining,
                        refundAmount,
                        forfeitedAmount,
                        ratePct.doubleValue(),
                        basis,
                        recognitionState,
                        platformCommission,
                        vatComponent,
                        netPlatformRev,
                        partnerNet,
                        paymentProvider,
                        needVat,
                        vatCompany,
                        vatTaxCode,
                        vatIssued,
                        vatInvoiceNumber
                ));
            }

            // Daily accumulator
            LocalDate day = (eventTs != null ? eventTs : Instant.now()).atZone(VN_ZONE).toLocalDate();
            DailyAccumulator dAcc = dailyMap.computeIfAbsent(DAY_FMT.format(day), DailyAccumulator::new);
            dAcc.ordersCount++;
            if (!"CANCELLED".equals(status)) {
                dAcc.gmv += ("NO_SHOW".equals(status) ? Math.max(forfeitedAmount, depositAmount) : grossOrderAmount);
            }
            dAcc.onlineCollected += onlinePaid;
            if ("CONFIRMED".equals(status)) dAcc.accruedCommission += platformCommission;
            else dAcc.realizedCommission += platformCommission;
            dAcc.partnerNet += partnerNet;
            dAcc.refundAmount += refundAmount;

            // Partner accumulator
            String tenantTaxCode = rs.getString("tenant_tax_code");
            String tenantBankCode = rs.getString("tenant_bank_code");
            String tenantBankAcc = maskAccount(rs.getString("tenant_bank_acc"));
            String tenantBankHolder = rs.getString("tenant_bank_holder");
            TenantDisbursementAggregate disb = disbursedByTenant.getOrDefault(rowTenantId, new TenantDisbursementAggregate(0L, null));
            PartnerAccumulator pAcc = partnerMap.computeIfAbsent(rowTenantId, id -> new PartnerAccumulator(
                    id,
                    tenantCode,
                    tenantName,
                    tenantTaxCode,
                    tenantBankCode,
                    tenantBankAcc,
                    tenantBankHolder,
                    ratePctDouble,
                    basis,
                    disb.totalDisbursed(),
                    disb.lastDisbursedAt()
            ));
            if ("COMPLETED".equals(status)) {
                pAcc.completedOrders++;
                pAcc.grossGmv += grossOrderAmount;
                pAcc.realizedCommission += platformCommission;
                pAcc.grossPartnerPayable += partnerNet;
            } else if ("CONFIRMED".equals(status)) {
                pAcc.confirmedOrders++;
                pAcc.grossGmv += grossOrderAmount;
                pAcc.accruedCommission += platformCommission;
            } else {
                pAcc.cancelledOrNoShowOrders++;
                if ("NO_SHOW".equals(status)) {
                    pAcc.grossGmv += Math.max(forfeitedAmount, depositAmount);
                }
                pAcc.realizedCommission += platformCommission;
                pAcc.grossPartnerPayable += partnerNet;
            }
            pAcc.onlineEscrowCollected += onlinePaid;
            pAcc.customerRefunds += refundAmount;

            // Sport accumulator
            SportAccumulator sAcc = sportMap.computeIfAbsent(sportCode, c -> new SportAccumulator(c, sportName));
            if (!"CANCELLED".equals(status) || forfeitedAmount > 0) sAcc.ordersCount++;
            if ("COMPLETED".equals(status) || "CONFIRMED".equals(status)) sAcc.grossGmv += grossOrderAmount;
            else if ("NO_SHOW".equals(status)) sAcc.grossGmv += Math.max(forfeitedAmount, depositAmount);
            sAcc.onlineCollected += onlinePaid;
            if ("CONFIRMED".equals(status)) sAcc.accruedCommission += platformCommission;
            else sAcc.realizedCommission += platformCommission;
        }, params.toArray());

        long completedOrders = counters[0];
        long confirmedOrders = counters[1];
        long cancelledOrders = counters[2];
        long noShowOrders = counters[3];
        long vatInvoiceRequiredCount = counters[4];
        long vatInvoiceIssuedCount = counters[5];
        long grossMerchandiseValue = counters[6];
        long onlineEscrowCollected = counters[7];
        long counterRemainingCash = counters[8];
        long totalCustomerRefunded = Math.max(counters[9], recon.totalCustomerRefunds());
        long totalForfeitedDeposits = counters[10];
        long realizedCompletedCommission = counters[11];
        long realizedForfeitCommission = counters[12];
        long accruedConfirmedCommission = counters[13];

        long ledgerCommissionTotal = recon.totalPlatformCommission();
        if (ledgerCommissionTotal > realizedCompletedCommission + realizedForfeitCommission) {
            realizedCompletedCommission += (ledgerCommissionTotal - (realizedCompletedCommission + realizedForfeitCommission));
        }

        long realizedPlatformRevenue = realizedCompletedCommission + realizedForfeitCommission;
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

        long totalPartnerGrossPayable = Math.max(
                partnerTotals[0],
                partnerRows.stream().mapToLong(PartnerSettlementRow::grossPartnerPayable).sum()
        );
        long totalPartnerAccruedPayable = partnerTotals[1];
        long totalPartnerDisbursed = disbursedByTenant.values().stream()
                .mapToLong(TenantDisbursementAggregate::totalDisbursed)
                .sum();
        long remainingPartnerPayable = Math.max(0L, totalPartnerGrossPayable - totalPartnerDisbursed);

        List<DailyRevenueCalcPoint> dailySeries = dailyMap.values().stream()
                .map(DailyAccumulator::toPoint)
                .toList();

        List<SportRevenueRow> sportRows = sportMap.values().stream()
                .map(SportAccumulator::toRow)
                .sorted(Comparator.comparingLong(SportRevenueRow::totalCommission).reversed())
                .toList();

        List<GatewayRevenueRow> gatewayRows = loadGatewayBreakdown(tenantId, effectiveFrom, effectiveTo);
        List<PartnerPayoutRequestRow> pendingPayoutRequests = loadPendingPayoutRequests(tenantId);
        List<PartnerSettlementHistoryRow> settlementHistory = loadPartnerSettlementHistory(tenantId, effectiveFrom, effectiveTo);
        List<VatInvoiceRecordRow> vatInvoices = loadVatInvoiceRecords(tenantId, effectiveFrom, effectiveTo);

        long queryExecutionMs = Math.max(1L, TimeUnit.NANOSECONDS.toMillis(System.nanoTime() - startedNs));

        return new PlatformRevenueReportResponse(
                tenantId,
                effectiveFrom,
                effectiveTo,
                queryExecutionMs,
                completedOrders + confirmedOrders + noShowOrders,
                completedOrders,
                confirmedOrders,
                cancelledOrders,
                noShowOrders,
                vatInvoiceRequiredCount,
                vatInvoiceIssuedCount,
                grossMerchandiseValue,
                onlineEscrowCollected,
                counterRemainingCash,
                totalCustomerRefunded,
                Math.max(0L, recon.totalCustomerRefundsPending()),
                totalForfeitedDeposits,
                realizedCompletedCommission,
                realizedForfeitCommission,
                realizedPlatformRevenue,
                accruedConfirmedCommission,
                grossSystemRevenue,
                effectiveTakeRatePct,
                estimatedVatPayable,
                estimatedGatewayFeeCost,
                netPlatformRevenueAfterVat,
                totalPartnerGrossPayable,
                totalPartnerAccruedPayable,
                totalPartnerDisbursed,
                remainingPartnerPayable,
                recon.doubleEntryBalanced(),
                dailySeries,
                partnerRows,
                pendingPayoutRequests,
                settlementHistory,
                sportRows,
                gatewayRows,
                orderRows,
                vatInvoices
        );
    }

    @Transactional(readOnly = true)
    public PartnerEscrowWalletResponse getTenantEscrowWallet(UUID tenantId) {
        Tenant tenant = tenantRepository.findById(tenantId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy cơ sở đối tác: " + tenantId));

        PlatformRevenueReportResponse report = buildRevenueReport(tenantId, null, null);
        PartnerSettlementRow snap = report.partnerSettlements().stream()
                .filter(p -> p.tenantId().equals(tenantId))
                .findFirst()
                .orElse(null);

        return new PartnerEscrowWalletResponse(
                tenant.getId(),
                tenant.getCode(),
                tenant.getName(),
                tenant.getLegalEntityName() != null ? tenant.getLegalEntityName() : tenant.getName(),
                snap != null && !snap.taxCode().isBlank() ? snap.taxCode() : Objects.toString(tenant.getTaxCode(), "—"),
                snap != null && !snap.bankCode().isBlank() ? snap.bankCode() : Objects.toString(tenant.getBankCode(), "NAPAS"),
                snap != null ? snap.bankAccountNumber() : maskAccount(tenant.getBankAccountNumber()),
                snap != null && !snap.bankAccountHolder().isBlank() ? snap.bankAccountHolder() : Objects.toString(tenant.getBankAccountHolder(), tenant.getName()),
                snap != null ? snap.commissionRatePct() : 10.0,
                snap != null ? snap.commissionBasis() : "COLLECTED_DEPOSIT",
                report.completedOrders(),
                report.confirmedOrders(),
                report.grossMerchandiseValue(),
                report.onlineEscrowCollected(),
                report.realizedPlatformRevenue(),
                report.accruedConfirmedCommission(),
                report.totalPartnerGrossPayable(),
                report.totalPartnerDisbursed(),
                report.remainingPartnerPayable(),
                report.pendingPayoutRequests(),
                report.settlementHistory(),
                report.vatInvoices()
        );
    }

    @Transactional
    public PartnerEscrowWalletResponse.PayoutRequestReceipt submitPartnerPayoutRequest(
            UUID tenantId,
            CreatePartnerPayoutRequest request,
            SessionPrincipal actor
    ) {
        Tenant tenant = tenantRepository.findById(tenantId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy cơ sở đối tác: " + tenantId));

        PartnerEscrowWalletResponse wallet = getTenantEscrowWallet(tenantId);
        if (wallet.withdrawableBalance() <= 0) {
            throw new BusinessConflictException("Cơ sở hiện không còn số dư ký quỹ chờ tất toán.");
        }
        if (request.amount() > wallet.withdrawableBalance()) {
            throw new BusinessConflictException(
                    "Số tiền yêu cầu giải ngân (" + request.amount() + "₫) vượt quá số dư khả dụng (" + wallet.withdrawableBalance() + "₫)."
            );
        }

        UUID requestId = UUID.randomUUID();
        String requestCode = "REQ-" + LocalDate.now(VN_ZONE).format(DateTimeFormatter.ofPattern("yyyyMMdd"))
                + "-" + requestId.toString().substring(0, 6).toUpperCase(Locale.ROOT);
        String cleanNote = request.note() != null ? request.note().trim() : "";

        jdbcTemplate.update("""
            INSERT INTO partner_payout_requests (
                id, request_code, tenant_id, requested_by, requested_amount, note, status, requested_at
            ) VALUES (?, ?, ?, ?, ?, ?, 'PENDING', NOW())
            """,
                requestId, requestCode, tenant.getId(), actor.userId(), request.amount(), cleanNote
        );

        auditLogService.record(
                actor.userId(),
                actor.primaryRoleCode(),
                tenant.getId(),
                "PARTNER_PAYOUT_REQUESTED",
                "TENANT",
                tenant.getId().toString(),
                Map.of(
                        "requestCode", requestCode,
                        "tenantName", tenant.getName(),
                        "requestedAmount", request.amount(),
                        "note", cleanNote
                )
        );

        // Notify all Platform Accountants & Admins
        List<UUID> financeUsers = jdbcTemplate.queryForList("""
            SELECT DISTINCT ur.user_id
            FROM user_roles ur
            JOIN roles r ON r.id = ur.role_id
            WHERE ur.revoked_at IS NULL AND r.code IN ('ACCOUNTANT', 'ADMIN')
            """, UUID.class);
        for (UUID uid : financeUsers) {
            userNotificationService.recordNotification(
                    uid,
                    "PAYMENT",
                    "Yêu cầu Giải ngân Ký quỹ — " + tenant.getName(),
                    "Chủ sân vừa gửi yêu cầu tất toán " + String.format("%,d₫", request.amount()) + " (Mã: " + requestCode + ").",
                    null,
                    "PAYMENTS",
                    true
            );
        }

        return new PartnerEscrowWalletResponse.PayoutRequestReceipt(
                requestId, requestCode, tenant.getId(), request.amount(), "PENDING", Instant.now()
        );
    }

    @Transactional
    public PartnerPayoutReceiptResponse recordPartnerPayout(RecordPartnerPayoutRequest request, SessionPrincipal actor) {
        Tenant tenant = tenantRepository.findById(request.tenantId())
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đối tác chủ sân: " + request.tenantId()));

        String normalizedRef = request.bankTransferRef().trim().toUpperCase(Locale.ROOT);
        String periodLabel = request.settlementPeriodLabel() != null && !request.settlementPeriodLabel().isBlank()
                ? request.settlementPeriodLabel().trim()
                : "Quyết toán kỳ hiện tại";
        String note = request.note() != null ? request.note().trim() : "";

        PlatformRevenueReportResponse currentReport = buildRevenueReport(tenant.getId(), null, null);
        PartnerSettlementRow partnerSnap = currentReport.partnerSettlements().stream()
                .filter(p -> p.tenantId().equals(tenant.getId()))
                .findFirst()
                .orElse(null);

        long maxPayable = partnerSnap != null
                ? Math.max(currentReport.remainingPartnerPayable(), partnerSnap.remainingPayable())
                : currentReport.remainingPartnerPayable();

        if (maxPayable <= 0) {
            throw new BusinessConflictException("Đối tác này không còn số dư công nợ chờ giải ngân.");
        }
        if (request.amount() > maxPayable) {
            throw new BusinessConflictException(
                    "Số tiền giải ngân (" + request.amount() + "₫) vượt quá số dư công nợ thực tế phải trả đối tác (" + maxPayable + "₫)."
            );
        }

        String idemKey = "PARTNER_PAYOUT:" + tenant.getId() + ":" + normalizedRef;
        String desc = "Partner settlement payout [" + normalizedRef + "] - " + periodLabel
                + (note.isBlank() ? "" : " (" + note + ")");

        LedgerJournal journal = financeLedgerService.postBalancedJournal(
                idemKey,
                tenant.getId(),
                null,
                null,
                "MANUAL_ADJUSTMENT",
                desc.length() > 250 ? desc.substring(0, 250) : desc,
                List.of(
                        new JournalLeg("VENUE_PAYABLE", "ADJUSTMENT", "DEBIT", request.amount()),
                        new JournalLeg("GATEWAY_CLEARING", "ADJUSTMENT", "CREDIT", request.amount())
                )
        );

        long remainingAfter = Math.max(0L, maxPayable - request.amount());
        String settlementCode = "STL-" + LocalDate.now(VN_ZONE).format(DateTimeFormatter.ofPattern("yyyyMMdd"))
                + "-" + UUID.randomUUID().toString().substring(0, 6).toUpperCase(Locale.ROOT);

        String bankCode = tenant.getBankCode() != null && !tenant.getBankCode().isBlank() ? tenant.getBankCode() : "NAPAS";
        String bankAcc = tenant.getBankAccountNumber() != null && !tenant.getBankAccountNumber().isBlank() ? tenant.getBankAccountNumber() : "—";
        String bankHolder = tenant.getBankAccountHolder() != null && !tenant.getBankAccountHolder().isBlank() ? tenant.getBankAccountHolder() : tenant.getName();

        UUID settlementId = UUID.randomUUID();
        try {
            jdbcTemplate.update("""
                INSERT INTO partner_settlements (
                    id, settlement_code, tenant_id, journal_id, period_label,
                    gross_gmv_snapshot, escrow_collected_snapshot, platform_commission_snapshot,
                    disbursed_amount, remaining_after_snapshot,
                    bank_code, bank_account_number, bank_account_holder, bank_transfer_ref,
                    status, note, disbursed_by, disbursed_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'COMPLETED', ?, ?, NOW())
                ON CONFLICT (journal_id) DO NOTHING
                """,
                    settlementId,
                    settlementCode,
                    tenant.getId(),
                    journal.getId(),
                    periodLabel,
                    partnerSnap != null ? partnerSnap.grossGmv() : currentReport.grossMerchandiseValue(),
                    partnerSnap != null ? partnerSnap.onlineEscrowCollected() : currentReport.onlineEscrowCollected(),
                    partnerSnap != null ? partnerSnap.realizedCommission() : currentReport.realizedPlatformRevenue(),
                    request.amount(),
                    remainingAfter,
                    bankCode,
                    bankAcc,
                    bankHolder,
                    normalizedRef,
                    note,
                    actor.userId()
            );
        } catch (DataIntegrityViolationException ex) {
            throw new BusinessConflictException("Mã Ủy nhiệm chi / Tham chiếu ngân hàng đã tồn tại trong sổ quyết toán: " + normalizedRef);
        }

        // Resolve any open payout requests from this Lessor
        jdbcTemplate.update("""
            UPDATE partner_payout_requests
            SET status = 'SETTLED', settlement_id = ?, resolved_at = NOW()
            WHERE tenant_id = ? AND status = 'PENDING'
            """, settlementId, tenant.getId());

        // Notify Venue Managers of this Tenant
        List<UUID> managerUsers = jdbcTemplate.queryForList("""
            SELECT DISTINCT ur.user_id
            FROM user_roles ur
            JOIN roles r ON r.id = ur.role_id
            WHERE ur.tenant_id = ? AND ur.revoked_at IS NULL AND r.code = 'MANAGER'
            """, UUID.class, tenant.getId());
        for (UUID mgrId : managerUsers) {
            userNotificationService.recordNotification(
                    mgrId,
                    "PAYMENT",
                    "Đã giải ngân Ký quỹ — " + String.format("%,d₫", request.amount()),
                    "Kế toán Sàn đã lập UNC " + normalizedRef + " chuyển khoản về " + bankCode + " (" + periodLabel + ").",
                    null,
                    "PAYMENTS",
                    true
            );
        }

        auditLogService.record(
                actor.userId(),
                actor.primaryRoleCode(),
                tenant.getId(),
                "PARTNER_SETTLEMENT_DISBURSED",
                "TENANT",
                tenant.getId().toString(),
                Map.of(
                        "settlementCode", settlementCode,
                        "tenantName", tenant.getName(),
                        "disbursedAmount", request.amount(),
                        "bankTransferRef", normalizedRef,
                        "settlementPeriod", periodLabel,
                        "journalId", journal.getId().toString(),
                        "note", note
                )
        );

        return new PartnerPayoutReceiptResponse(
                journal.getId(),
                tenant.getId(),
                tenant.getName(),
                request.amount(),
                normalizedRef,
                periodLabel,
                Instant.now(),
                remainingAfter
        );
    }

    @Transactional
    public Map<String, Object> issueVatInvoice(UUID bookingId, IssueVatInvoiceRequest request, SessionPrincipal actor) {
        Booking booking = bookingRepository.findById(bookingId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt sân để xuất hóa đơn: " + bookingId));

        UUID bookingTenantId = booking.getTenant() != null ? booking.getTenant().getId() : null;
        String invoiceNo = request.invoiceNumber().trim().toUpperCase(Locale.ROOT);
        String companyName = request.companyName() != null && !request.companyName().isBlank()
                ? request.companyName().trim()
                : (booking.getVatCompanyName() != null && !booking.getVatCompanyName().isBlank()
                    ? booking.getVatCompanyName()
                    : Objects.toString(booking.getContactName(), "Khách hàng Doanh nghiệp"));
        String taxCode = request.taxCode() != null && !request.taxCode().isBlank()
                ? request.taxCode().trim()
                : Objects.toString(booking.getVatTaxCode(), "0100000000");
        String note = request.note() != null ? request.note().trim() : "";

        booking.setNeedVatInvoice(true);
        booking.setVatCompanyName(companyName);
        booking.setVatTaxCode(taxCode);
        bookingRepository.saveAndFlush(booking);

        // Compute exact commission & VAT from reservation + active rule in DB
        Map<String, Object> calcSnap = jdbcTemplate.queryForMap("""
            SELECT
                COALESCE(MAX(r.id::text), '') AS res_id,
                COALESCE(SUM(r.locked_price), ?) AS gross_amt,
                COALESCE(SUM(r.deposit_amount), ?) AS dep_amt
            FROM reservations r
            WHERE r.booking_id = ?
            """, booking.getTotalAmount(), booking.getDepositTotal(), bookingId);

        long grossAmt = Math.max(booking.getTotalAmount() != null ? booking.getTotalAmount() : 0L, toLong(calcSnap.get("gross_amt")));
        long depAmt = Math.max(booking.getDepositTotal() != null ? booking.getDepositTotal() : 0L, toLong(calcSnap.get("dep_amt")));
        BigDecimal rate = financeLedgerService.resolveCommissionRate(bookingTenantId, null, Instant.now(), false);
        long commissionAmt = MoneyMathUtils.halfUpPercentageCapped(depAmt > 0 ? depAmt : grossAmt, rate);
        long vatAmt = Math.round(commissionAmt * 10.0 / 110.0);
        long netRev = Math.max(0L, commissionAmt - vatAmt);

        String resIdStr = Objects.toString(calcSnap.get("res_id"), "");
        UUID firstResId = resIdStr.isBlank() ? null : UUID.fromString(resIdStr);

        try {
            jdbcTemplate.update("""
                INSERT INTO vat_invoices (
                    id, invoice_number, booking_id, reservation_id, tenant_id,
                    buyer_company_name, buyer_tax_code, gross_order_amount,
                    taxable_commission_amount, vat_rate_percent, vat_amount, net_revenue_after_vat,
                    status, note, issued_by, issued_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 10.00, ?, ?, 'ISSUED', ?, ?, NOW())
                ON CONFLICT (booking_id) DO UPDATE SET
                    invoice_number        = EXCLUDED.invoice_number,
                    buyer_company_name    = EXCLUDED.buyer_company_name,
                    buyer_tax_code        = EXCLUDED.buyer_tax_code,
                    vat_amount            = EXCLUDED.vat_amount,
                    net_revenue_after_vat = EXCLUDED.net_revenue_after_vat,
                    note                  = EXCLUDED.note,
                    issued_by             = EXCLUDED.issued_by,
                    issued_at             = NOW()
                """,
                    UUID.randomUUID(),
                    invoiceNo,
                    bookingId,
                    firstResId,
                    bookingTenantId,
                    companyName,
                    taxCode,
                    grossAmt,
                    commissionAmt,
                    vatAmt,
                    netRev,
                    note,
                    actor.userId()
            );
        } catch (DataIntegrityViolationException ex) {
            throw new BusinessConflictException("Số Hóa đơn Điện tử GTGT đã tồn tại: " + invoiceNo);
        }

        auditLogService.record(
                actor.userId(),
                actor.primaryRoleCode(),
                bookingTenantId,
                "VAT_INVOICE_ISSUED",
                "BOOKING",
                bookingId.toString(),
                Map.of(
                        "invoiceNumber", invoiceNo,
                        "companyName", companyName,
                        "taxCode", taxCode,
                        "vatAmount", vatAmt,
                        "note", note
                )
        );

        if (booking.getUserId() != null) {
            userNotificationService.recordNotification(
                    booking.getUserId(),
                    "PAYMENT",
                    "Hóa đơn Điện tử GTGT #" + invoiceNo + " đã phát hành",
                    "Kế toán Sàn đã phát hành hóa đơn VAT cho đơn vị " + companyName + " (MST: " + taxCode + ").",
                    firstResId,
                    "PAYMENTS",
                    true
            );
        }

        return Map.of(
                "bookingId", bookingId.toString(),
                "invoiceNumber", invoiceNo,
                "companyName", companyName,
                "taxCode", taxCode,
                "vatAmount", vatAmt,
                "issuedAt", Instant.now().toString()
        );
    }

    private void seedPartnerAccumulatorsFromDb(
            UUID filterTenantId,
            Map<UUID, TenantDisbursementAggregate> disbursedByTenant,
            Map<UUID, PartnerAccumulator> partnerMap
    ) {
        List<Object> params = new ArrayList<>();
        StringBuilder sql = new StringBuilder("""
            SELECT
                t.id,
                t.code,
                t.name,
                COALESCE(t.tax_code, la.tax_code, '') AS tax_code,
                COALESCE(t.bank_code, la.bank_code, '') AS bank_code,
                COALESCE(t.bank_account_number, la.bank_account_number, '') AS bank_account_number,
                COALESCE(t.bank_account_holder, la.bank_account_holder, t.name) AS bank_account_holder,
                COALESCE(rule_match.rate_percent, 10.00) AS rate_percent,
                COALESCE(rule_match.commission_basis, 'COLLECTED_DEPOSIT') AS commission_basis
            FROM tenants t
            LEFT JOIN LATERAL (
                SELECT tax_code, bank_code, bank_account_number, bank_account_holder
                FROM lessor_applications
                WHERE provisioned_tenant_id = t.id AND status = 'APPROVED'
                ORDER BY reviewed_at DESC NULLS LAST, created_at DESC
                LIMIT 1
            ) la ON true
            LEFT JOIN LATERAL (
                SELECT cr.rate_percent, cr.commission_basis
                FROM commission_rules cr
                WHERE cr.status = 'ACTIVE'
                  AND (cr.tenant_id = t.id OR cr.tenant_id IS NULL)
                  AND cr.effective_period @> NOW()
                ORDER BY (cr.tenant_id IS NOT NULL) DESC, cr.created_at DESC
                LIMIT 1
            ) rule_match ON true
            """);
        if (filterTenantId != null) {
            sql.append(" WHERE t.id = ? ");
            params.add(filterTenantId);
        } else {
            // Show active operational partners or partners that actually have reservations/groups
            sql.append(" WHERE t.status = 'ACTIVE' AND (EXISTS (SELECT 1 FROM resource_groups rg WHERE rg.tenant_id = t.id) OR EXISTS (SELECT 1 FROM reservations r WHERE r.tenant_id = t.id)) ");
        }
        sql.append(" ORDER BY t.created_at ASC ");

        jdbcTemplate.query(sql.toString(), rs -> {
            UUID tId = rs.getObject("id", UUID.class);
            TenantDisbursementAggregate disb = disbursedByTenant.getOrDefault(tId, new TenantDisbursementAggregate(0L, null));
            partnerMap.put(tId, new PartnerAccumulator(
                    tId,
                    rs.getString("code"),
                    rs.getString("name"),
                    rs.getString("tax_code"),
                    rs.getString("bank_code"),
                    maskAccount(rs.getString("bank_account_number")),
                    rs.getString("bank_account_holder"),
                    rs.getBigDecimal("rate_percent").doubleValue(),
                    rs.getString("commission_basis"),
                    disb.totalDisbursed(),
                    disb.lastDisbursedAt()
            ));
        }, params.toArray());
    }

    private Map<UUID, TenantDisbursementAggregate> loadTenantDisbursements(UUID tenantId, Instant from, Instant to) {
        List<Object> params = new ArrayList<>();
        StringBuilder sql = new StringBuilder("""
            SELECT le.tenant_id, COALESCE(SUM(le.amount), 0) AS total_disbursed, MAX(le.occurred_at) AS last_at
            FROM ledger_entries le
            WHERE le.account_code = 'VENUE_PAYABLE' AND le.direction = 'DEBIT'
              AND le.occurred_at >= ? AND le.occurred_at <= ?
            """);
        params.add(Timestamp.from(from));
        params.add(Timestamp.from(to));
        if (tenantId != null) {
            sql.append(" AND le.tenant_id = ? ");
            params.add(tenantId);
        }
        sql.append(" GROUP BY le.tenant_id ");

        Map<UUID, TenantDisbursementAggregate> map = new HashMap<>();
        jdbcTemplate.query(sql.toString(), rs -> {
            UUID tId = rs.getObject("tenant_id", UUID.class);
            if (tId != null) {
                map.put(tId, new TenantDisbursementAggregate(
                        rs.getLong("total_disbursed"),
                        toInstant(rs.getTimestamp("last_at"))
                ));
            }
        }, params.toArray());
        return map;
    }

    private List<PartnerPayoutRequestRow> loadPendingPayoutRequests(UUID tenantId) {
        List<Object> params = new ArrayList<>();
        StringBuilder sql = new StringBuilder("""
            SELECT
                pr.id,
                pr.request_code,
                pr.tenant_id,
                t.name AS tenant_name,
                pr.requested_amount,
                COALESCE(pr.note, '') AS note,
                pr.status,
                pr.requested_at,
                COALESCE(t.bank_code, 'NAPAS') AS bank_code,
                COALESCE(t.bank_account_number, '') AS bank_account_number,
                COALESCE(t.bank_account_holder, t.name) AS bank_account_holder
            FROM partner_payout_requests pr
            JOIN tenants t ON t.id = pr.tenant_id
            WHERE pr.status = 'PENDING'
            """);
        if (tenantId != null) {
            sql.append(" AND pr.tenant_id = ? ");
            params.add(tenantId);
        }
        sql.append(" ORDER BY pr.requested_at DESC LIMIT 50 ");

        return jdbcTemplate.query(sql.toString(), (rs, i) -> new PartnerPayoutRequestRow(
                rs.getObject("id", UUID.class),
                rs.getString("request_code"),
                rs.getObject("tenant_id", UUID.class),
                rs.getString("tenant_name"),
                rs.getLong("requested_amount"),
                rs.getString("note"),
                rs.getString("status"),
                toInstant(rs.getTimestamp("requested_at")),
                rs.getString("bank_code"),
                maskAccount(rs.getString("bank_account_number")),
                rs.getString("bank_account_holder")
        ), params.toArray());
    }

    private List<PartnerSettlementHistoryRow> loadPartnerSettlementHistory(UUID tenantId, Instant from, Instant to) {
        List<Object> params = new ArrayList<>();
        StringBuilder sql = new StringBuilder("""
            SELECT
                ps.id,
                ps.settlement_code,
                ps.tenant_id,
                t.name AS tenant_name,
                ps.journal_id,
                ps.period_label,
                ps.disbursed_amount,
                ps.remaining_after_snapshot,
                ps.bank_code,
                ps.bank_account_number,
                ps.bank_account_holder,
                ps.bank_transfer_ref,
                ps.status,
                COALESCE(ps.note, '') AS note,
                ps.disbursed_at
            FROM partner_settlements ps
            JOIN tenants t ON t.id = ps.tenant_id
            WHERE ps.disbursed_at >= ? AND ps.disbursed_at <= ?
            """);
        params.add(Timestamp.from(from));
        params.add(Timestamp.from(to));
        if (tenantId != null) {
            sql.append(" AND ps.tenant_id = ? ");
            params.add(tenantId);
        }
        sql.append(" ORDER BY ps.disbursed_at DESC LIMIT 100 ");

        return jdbcTemplate.query(sql.toString(), (rs, i) -> new PartnerSettlementHistoryRow(
                rs.getObject("id", UUID.class),
                rs.getString("settlement_code"),
                rs.getObject("tenant_id", UUID.class),
                rs.getString("tenant_name"),
                rs.getObject("journal_id", UUID.class),
                rs.getString("period_label"),
                rs.getLong("disbursed_amount"),
                rs.getLong("remaining_after_snapshot"),
                rs.getString("bank_code"),
                maskAccount(rs.getString("bank_account_number")),
                rs.getString("bank_account_holder"),
                rs.getString("bank_transfer_ref"),
                rs.getString("status"),
                rs.getString("note"),
                toInstant(rs.getTimestamp("disbursed_at"))
        ), params.toArray());
    }

    private List<VatInvoiceRecordRow> loadVatInvoiceRecords(UUID tenantId, Instant from, Instant to) {
        List<Object> params = new ArrayList<>();
        StringBuilder sql = new StringBuilder("""
            SELECT
                vi.id,
                vi.invoice_number,
                vi.booking_id,
                vi.tenant_id,
                t.name AS tenant_name,
                vi.buyer_company_name,
                vi.buyer_tax_code,
                vi.gross_order_amount,
                vi.taxable_commission_amount,
                vi.vat_amount,
                vi.net_revenue_after_vat,
                vi.status,
                vi.issued_at
            FROM vat_invoices vi
            JOIN tenants t ON t.id = vi.tenant_id
            WHERE vi.issued_at >= ? AND vi.issued_at <= ?
            """);
        params.add(Timestamp.from(from));
        params.add(Timestamp.from(to));
        if (tenantId != null) {
            sql.append(" AND vi.tenant_id = ? ");
            params.add(tenantId);
        }
        sql.append(" ORDER BY vi.issued_at DESC LIMIT 100 ");

        return jdbcTemplate.query(sql.toString(), (rs, i) -> {
            UUID bId = rs.getObject("booking_id", UUID.class);
            String orderCode = "ORD-" + bId.toString().replace("-", "").substring(0, 8).toUpperCase(Locale.ROOT);
            return new VatInvoiceRecordRow(
                    rs.getObject("id", UUID.class),
                    rs.getString("invoice_number"),
                    bId,
                    orderCode,
                    rs.getObject("tenant_id", UUID.class),
                    rs.getString("tenant_name"),
                    rs.getString("buyer_company_name"),
                    rs.getString("buyer_tax_code"),
                    rs.getLong("gross_order_amount"),
                    rs.getLong("taxable_commission_amount"),
                    rs.getLong("vat_amount"),
                    rs.getLong("net_revenue_after_vat"),
                    rs.getString("status"),
                    toInstant(rs.getTimestamp("issued_at"))
            );
        }, params.toArray());
    }

    private List<GatewayRevenueRow> loadGatewayBreakdown(UUID tenantId, Instant from, Instant to) {
        List<Object> params = new ArrayList<>();
        StringBuilder sql = new StringBuilder("""
            SELECT
                COALESCE(p.provider, 'OTHER') AS provider,
                COUNT(*) FILTER (WHERE p.status = 'SUCCESS') AS tx_count,
                COALESCE(SUM(CASE WHEN p.status = 'SUCCESS' AND p.payment_type IN ('DEPOSIT', 'BALANCE') THEN p.amount ELSE 0 END), 0) AS collected_vol,
                COALESCE(SUM(CASE WHEN (p.payment_type = 'REFUND' AND p.status = 'SUCCESS') OR p.status = 'REFUNDED' THEN p.amount ELSE 0 END), 0) AS refunded_vol
            FROM payments p
            WHERE p.created_at >= ? AND p.created_at <= ?
            """);
        params.add(Timestamp.from(from));
        params.add(Timestamp.from(to));
        if (tenantId != null) {
            sql.append(" AND p.tenant_id = ? ");
            params.add(tenantId);
        }
        sql.append(" GROUP BY COALESCE(p.provider, 'OTHER') ORDER BY collected_vol DESC ");

        record RawGw(String provider, long count, long collected, long refunded) {}
        List<RawGw> raw = jdbcTemplate.query(sql.toString(), (rs, i) -> new RawGw(
                rs.getString("provider"),
                rs.getLong("tx_count"),
                rs.getLong("collected_vol"),
                rs.getLong("refunded_vol")
        ), params.toArray());

        long grandCollected = raw.stream().mapToLong(RawGw::collected).sum();
        return raw.stream()
                .map(r -> new GatewayRevenueRow(
                        r.provider(),
                        r.count(),
                        r.collected(),
                        r.refunded(),
                        Math.max(0L, r.collected() - r.refunded()),
                        grandCollected > 0 ? Math.round(r.collected() * 1000.0 / grandCollected) / 10.0 : 0.0
                ))
                .toList();
    }

    private static String maskAccount(String raw) {
        if (raw == null || raw.isBlank()) return "—";
        String clean = raw.trim();
        if (clean.length() <= 4) return clean;
        return "****" + clean.substring(clean.length() - 4);
    }

    private static Instant toInstant(Timestamp ts) {
        return ts != null ? ts.toInstant() : null;
    }

    private static long toLong(Object val) {
        if (val instanceof Number n) return n.longValue();
        return 0L;
    }

    private static final class DailyAccumulator {
        final String date;
        long ordersCount;
        long gmv;
        long onlineCollected;
        long realizedCommission;
        long accruedCommission;
        long partnerNet;
        long refundAmount;

        DailyAccumulator(String date) {
            this.date = date;
        }

        DailyRevenueCalcPoint toPoint() {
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
    }

    private static final class PartnerAccumulator {
        final UUID tenantId;
        final String tenantCode;
        final String tenantName;
        final String taxCode;
        final String bankCode;
        final String bankAccountNumber;
        final String bankAccountHolder;
        final double commissionRatePct;
        final String commissionBasis;
        final long alreadyDisbursed;
        final Instant lastDisbursedAt;

        long completedOrders;
        long confirmedOrders;
        long cancelledOrNoShowOrders;
        long grossGmv;
        long onlineEscrowCollected;
        long customerRefunds;
        long realizedCommission;
        long accruedCommission;
        long grossPartnerPayable;

        PartnerAccumulator(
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

        PartnerSettlementRow toRow() {
            long effectivePayable = Math.max(grossPartnerPayable, 0L);
            long remaining = Math.max(0L, effectivePayable - alreadyDisbursed);
            return new PartnerSettlementRow(
                    tenantId,
                    tenantCode,
                    tenantName,
                    taxCode,
                    bankCode,
                    bankAccountNumber,
                    bankAccountHolder,
                    commissionRatePct,
                    commissionBasis,
                    completedOrders,
                    confirmedOrders,
                    cancelledOrNoShowOrders,
                    grossGmv,
                    onlineEscrowCollected,
                    customerRefunds,
                    realizedCommission,
                    accruedCommission,
                    effectivePayable,
                    alreadyDisbursed,
                    remaining,
                    lastDisbursedAt
            );
        }
    }

    private static final class SportAccumulator {
        final String sportCode;
        final String sportName;
        long ordersCount;
        long grossGmv;
        long onlineCollected;
        long realizedCommission;
        long accruedCommission;

        SportAccumulator(String sportCode, String sportName) {
            this.sportCode = sportCode;
            this.sportName = sportName;
        }

        SportRevenueRow toRow() {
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
}
