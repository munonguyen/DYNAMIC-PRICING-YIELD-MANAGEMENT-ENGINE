package com.yieldengine.service;

import com.yieldengine.id.UuidV7;

import com.yieldengine.record.finance.CreateCommissionRuleRequest;
import com.yieldengine.record.finance.ReconciliationReportResponse;
import com.yieldengine.record.finance.JournalLeg;
import com.yieldengine.entity.CommissionRule;
import com.yieldengine.entity.LedgerEntry;
import com.yieldengine.entity.LedgerEntryId;
import com.yieldengine.entity.LedgerJournal;
import com.yieldengine.entity.Payment;
import com.yieldengine.entity.Reservation;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.repository.CommissionRuleRepository;
import com.yieldengine.repository.LedgerEntryRepository;
import com.yieldengine.repository.LedgerJournalRepository;
import com.yieldengine.utils.MoneyMathUtils;
import com.yieldengine.utils.TimeAndRangeUtils;
import com.yieldengine.validate.FinanceValidator;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

@Slf4j
@Service
@RequiredArgsConstructor
public class FinanceLedgerService {

    private static final BigDecimal DEFAULT_COMMISSION_RATE = BigDecimal.valueOf(10.00);

    private final CommissionRuleRepository commissionRuleRepository;
    private final LedgerJournalRepository ledgerJournalRepository;
    private final LedgerEntryRepository ledgerEntryRepository;
    private final AuditLogService auditLogService;
    private final com.yieldengine.repository.PartnerSettlementRepository settlements;
    private final FinanceValidator financeValidator;

    @Transactional
    public CommissionRule createCommissionRule(CreateCommissionRuleRequest request, UUID actorUserId) {
        financeValidator.validateCommissionRuleRequest(request);
        String periodRange = TimeAndRangeUtils.toHalfOpenTstzRange(request.effectiveFrom(), request.effectiveTo());

        CommissionRule rule = CommissionRule.builder()
                .tenantId(request.tenantId())
                .sportTypeId(request.sportTypeId())
                .ratePercent(request.ratePercent())
                .commissionBasis(request.commissionBasis() != null ? request.commissionBasis() : "COLLECTED_DEPOSIT")
                .appliesToForfeit(request.appliesToForfeit() != null ? request.appliesToForfeit() : true)
                .effectivePeriod(periodRange)
                .status("ACTIVE")
                .createdBy(actorUserId)
                .build();

        try {
            rule = commissionRuleRepository.saveAndFlush(rule);
        } catch (DataIntegrityViolationException ex) {
            throw new BusinessConflictException("Commission rule period overlaps with an existing active rule for this scope");
        }

        auditLogService.record(
                actorUserId,
                "ACCOUNTANT",
                request.tenantId(),
                "COMMISSION_RULE_CREATED",
                "COMMISSION_RULE",
                rule.getId().toString(),
                Map.of("ratePercent", request.ratePercent(), "period", periodRange)
        );
        return rule;
    }

    @Transactional(readOnly = true)
    public BigDecimal resolveCommissionRate(UUID tenantId, Short sportTypeId, Instant atTime, boolean isForfeit) {
        Optional<CommissionRule> ruleOpt = commissionRuleRepository.findMostSpecificActiveRule(tenantId, sportTypeId, atTime);
        if (ruleOpt.isEmpty()) {
            return DEFAULT_COMMISSION_RATE;
        }
        CommissionRule rule = ruleOpt.get();
        if (isForfeit && Boolean.FALSE.equals(rule.getAppliesToForfeit())) {
            return BigDecimal.ZERO;
        }
        return rule.getRatePercent();
    }

    public void requireNoOtherDirectBooking(UUID owner) {
        settlements.requireNoOtherDirectBooking(owner);
    }

    public void reserveDirectCommission(UUID tenant, long price, BigDecimal rate) {
        settlements.requireVerifiedBankAndLock(tenant);
        settlements.requireCapacityForDirectBooking(tenant, calculateCommissionAmount(price, rate));
    }

    private BigDecimal forfeitRate(Reservation reservation, Short sportTypeId) {
        Object frozen = reservation.getPolicySnapshot() == null ? null : reservation.getPolicySnapshot().get("forfeitCommissionPct");
        return frozen != null ? new BigDecimal(frozen.toString()) : resolveCommissionRate(reservation.getTenantId(), sportTypeId, Instant.now(), true);
    }

    public void recordCounterReceipt(Reservation reservation, long amount, UUID actor) {
        settlements.recordCounterReceipt(reservation.getReservationId(), reservation.getTenantId(), amount, actor);
    }

    public long calculateCommissionAmount(long revenueBase, BigDecimal ratePercent) {
        return MoneyMathUtils.halfUpPercentageCapped(revenueBase, ratePercent);
    }

    @Transactional
    public void recordDepositCollected(Reservation reservation, Payment payment) {
        long collected = (payment != null && payment.getAmount() != null && payment.getAmount() > 0)
                ? payment.getAmount()
                : reservation.getDepositAmount();
        if (collected <= 0) {
            return;
        }
        String desc = collected > reservation.getDepositAmount()
                ? "Customer full online payment collected into platform escrow"
                : "Customer deposit collected into platform escrow";
        postBalancedJournal(
                "DEPOSIT_COLLECTED:" + reservation.getReservationId(),
                reservation.getTenantId(),
                reservation.getReservationId(),
                payment != null ? payment.getId() : null,
                "DEPOSIT_COLLECTED",
                desc,
                List.of(
                        new JournalLeg(collectionDebitAccount(payment), "REVENUE", "DEBIT", collected),
                        new JournalLeg("PLATFORM_ESCROW_LIABILITY", "REVENUE", "CREDIT", collected)
                )
        );
    }

    @Transactional
    public void recordBalanceCollected(Reservation reservation, Payment payment) {
        postBalancedJournal(
                "BALANCE_COLLECTED:" + payment.getId(), reservation.getTenantId(), reservation.getReservationId(),
                payment.getId(), "BALANCE_COLLECTED", "Customer balance collected into platform escrow",
                List.of(
                        new JournalLeg(collectionDebitAccount(payment), "REVENUE", "DEBIT", payment.getAmount()),
                        new JournalLeg("PLATFORM_ESCROW_LIABILITY", "REVENUE", "CREDIT", payment.getAmount())
                )
        );
    }

    @Transactional
    public void recordRentalCompleted(Reservation reservation, Short sportTypeId) {
        recordRentalCompleted(reservation, sportTypeId, reservation.getDepositAmount());
    }

    private String collectionDebitAccount(Payment payment) {
        return payment!=null && payment.getRawPayload()!=null && payment.getRawPayload().containsKey("sagaReceiptId")
                ? "CUSTOMER_UNALLOCATED_FUNDS" : "GATEWAY_CLEARING";
    }

    @Transactional
    public void recordRentalCompleted(Reservation reservation, Short sportTypeId, long escrowAmount) {
        recordRentalCompleted(reservation, sportTypeId, escrowAmount, escrowAmount);
    }

    @Transactional
    public void recordRentalCompleted(Reservation reservation, Short sportTypeId, long escrowAmount, long commissionBasis) {
        Object snapshot = reservation.getPolicySnapshot() == null ? null
                : reservation.getPolicySnapshot().get("rentalCommissionPct");
        BigDecimal rate = snapshot == null
                ? resolveCommissionRate(reservation.getTenantId(), sportTypeId, Instant.now(), false)
                : new BigDecimal(snapshot.toString());
        long commission = calculateCommissionAmount(snapshot == null ? commissionBasis : reservation.getLockedPrice(), rate);
        if (escrowAmount == 0 && commission == 0) return;
        List<JournalLeg> legs = buildEscrowSplitLegs(escrowAmount, commission, "REVENUE", "REVENUE");

        postBalancedJournal(
                "RENTAL_COMPLETED:" + reservation.getReservationId(),
                reservation.getTenantId(),
                reservation.getReservationId(),
                null,
                "RENTAL_COMPLETED",
                "Completed check-in settlement (commission rate " + rate + "%)",
                legs
        );
    }

    @Transactional
    public void recordCancellationSettlement(Reservation reservation, Payment refundPayment, Short sportTypeId) {
        recordCancellationSettlement(reservation, refundPayment, sportTypeId, reservation.getDepositAmount());
    }

    @Transactional
    public void recordCancellationSettlement(
            Reservation reservation,
            Payment refundPayment,
            Short sportTypeId,
            long collectedEscrowAmount
    ) {
        long effectiveEscrow = Math.max(collectedEscrowAmount, reservation.getDepositAmount());
        if (effectiveEscrow <= 0) {
            return;
        }
        long refund = reservation.getRefundAmount();
        long forfeit = reservation.getForfeitedAmount();

        List<JournalLeg> legs = new ArrayList<>();
        legs.add(new JournalLeg("PLATFORM_ESCROW_LIABILITY", "ADJUSTMENT", "DEBIT", effectiveEscrow));

        if (refund > 0) {
            legs.add(new JournalLeg("CUSTOMER_REFUND_PAYABLE", "REFUND", "CREDIT", refund));
        }
        if (forfeit > 0) {
            BigDecimal rate = forfeitRate(reservation, sportTypeId);
            long commission = calculateCommissionAmount(forfeit, rate);
            long venueForfeitNet = forfeit - commission;
            if (commission > 0) {
                legs.add(new JournalLeg("PLATFORM_COMMISSION_REVENUE", "COMMISSION", "CREDIT", commission));
            }
            if (venueForfeitNet > 0) {
                legs.add(new JournalLeg("VENUE_PAYABLE", "FORFEITED_DEPOSIT", "CREDIT", venueForfeitNet));
            }
        }

        postBalancedJournal(
                "CANCELLATION:" + reservation.getReservationId(),
                reservation.getTenantId(),
                reservation.getReservationId(),
                refundPayment != null ? refundPayment.getId() : null,
                "CANCELLATION_REFUND",
                "Cancellation settlement: refund payable=" + refund + ", forfeit=" + forfeit,
                legs
        );
    }

    @Transactional
    public void recordRefundPaid(Reservation reservation, Payment refund) {
        postBalancedJournal(
                "REFUND_PAID:" + refund.getId(),
                reservation.getTenantId(),
                reservation.getReservationId(),
                refund.getId(),
                "CANCELLATION_REFUND",
                "Confirmed customer refund; see payment confirmation evidence",
                List.of(
                        new JournalLeg("CUSTOMER_REFUND_PAYABLE", "REFUND", "DEBIT", refund.getAmount()),
                        new JournalLeg("GATEWAY_CLEARING", "REFUND", "CREDIT", refund.getAmount())
                )
        );
    }

    @Transactional
    public void recordNoShowForfeit(Reservation reservation, Short sportTypeId) {
        long forfeit = reservation.getForfeitedAmount();
        if (forfeit <= 0) {
            return;
        }
        BigDecimal rate = forfeitRate(reservation, sportTypeId);
        List<JournalLeg> legs = buildEscrowSplitLegs(forfeit, calculateCommissionAmount(forfeit, rate),
                "FORFEITED_DEPOSIT", "FORFEITED_DEPOSIT");

        postBalancedJournal(
                "NO_SHOW_FORFEIT:" + reservation.getReservationId(),
                reservation.getTenantId(),
                reservation.getReservationId(),
                null,
                "DEPOSIT_FORFEITED",
                "No-show deposit forfeiture settlement",
                legs
        );
    }

    @Transactional
    public LedgerJournal postBalancedJournal(
            String idempotencyKey,
            UUID tenantId,
            UUID reservationId,
            UUID paymentId,
            String eventType,
            String description,
            List<JournalLeg> legs
    ) {
        Optional<LedgerJournal> existing = ledgerJournalRepository.findByIdempotencyKey(idempotencyKey);
        if (existing.isPresent()) {
            log.debug("Idempotent skip for already recorded ledger journal: {}", idempotencyKey);
            return existing.get();
        }

        long totalDebits = legs.stream()
                .filter(l -> "DEBIT".equals(l.direction()))
                .mapToLong(JournalLeg::amount)
                .sum();
        long totalCredits = legs.stream()
                .filter(l -> "CREDIT".equals(l.direction()))
                .mapToLong(JournalLeg::amount)
                .sum();

        financeValidator.validateBalancedJournal(idempotencyKey, totalDebits, totalCredits);

        Instant now = Instant.now();
        LedgerJournal journal = LedgerJournal.builder()
                .idempotencyKey(idempotencyKey)
                .tenantId(tenantId)
                .reservationId(reservationId)
                .paymentId(paymentId)
                .eventType(eventType)
                .totalAmount(totalDebits)
                .currency("VND")
                .description(description)
                .build();
        journal = ledgerJournalRepository.saveAndFlush(journal);

        UUID journalId = journal.getId();
        List<LedgerEntry> entries = legs.stream()
                .map(leg -> LedgerEntry.builder()
                        .id(new LedgerEntryId(UuidV7.next(), now))
                        .journalId(journalId)
                        .tenantId(tenantId)
                        .reservationId(reservationId)
                        .paymentId(paymentId)
                        .accountCode(leg.accountCode())
                        .entryType(leg.entryType())
                        .direction(leg.direction())
                        .amount(leg.amount())
                        .currency("VND")
                        .build())
                .toList();
        ledgerEntryRepository.saveAllAndFlush(entries);
        return journal;
    }

    @Transactional(readOnly = true)
    public Page<LedgerEntry> getLedgerEntries(UUID tenantId, Instant from, Instant to, Pageable pageable) {
        return ledgerEntryRepository.findEntriesFiltered(
                tenantId,
                TimeAndRangeUtils.resolveFromTimeOrEpoch(from),
                TimeAndRangeUtils.resolveToTimeOrNowBuffer(to),
                pageable
        );
    }

    @Transactional(readOnly = true)
    public ReconciliationReportResponse reconcile(UUID tenantId, Instant from, Instant to) {
        Instant f = TimeAndRangeUtils.resolveFromTimeOrEpoch(from);
        Instant t = TimeAndRangeUtils.resolveToTimeOrNowBuffer(to);

        Map<String, Long> totals = new java.util.HashMap<>();
        for (Object[] row : ledgerEntryRepository.aggregateAmountsByAccountAndDirection(tenantId, f, t)) {
            String acc = String.valueOf(row[0]);
            String dir = String.valueOf(row[1]);
            long amt = ((Number) row[2]).longValue();
            totals.put(acc + ":" + dir, amt);
        }

        long gatewayDebits = totals.getOrDefault("GATEWAY_CLEARING:DEBIT", 0L);
        long gatewayRefundCredits = totals.getOrDefault("GATEWAY_CLEARING:CREDIT", 0L);
        long escrowCredits = totals.getOrDefault("PLATFORM_ESCROW_LIABILITY:CREDIT", 0L);
        long escrowDebits = totals.getOrDefault("PLATFORM_ESCROW_LIABILITY:DEBIT", 0L);
        long commissionCredits = totals.getOrDefault("PLATFORM_COMMISSION_REVENUE:CREDIT", 0L);
        long commissionDebits = totals.getOrDefault("PLATFORM_COMMISSION_REVENUE:DEBIT", 0L);
        long venuePayableCredits = totals.getOrDefault("VENUE_PAYABLE:CREDIT", 0L);
        long venuePayableDebits = totals.getOrDefault("VENUE_PAYABLE:DEBIT", 0L);
        long forfeitedRevenueCredits = totals.getOrDefault("FORFEITED_DEPOSIT_REVENUE:CREDIT", 0L);
        long forfeitedRevenueDebits = totals.getOrDefault("FORFEITED_DEPOSIT_REVENUE:DEBIT", 0L);
        long refundPayableDebits = totals.getOrDefault("CUSTOMER_REFUND_PAYABLE:DEBIT", 0L);
        long refundPayableCredits = totals.getOrDefault("CUSTOMER_REFUND_PAYABLE:CREDIT", 0L);

        long unallocatedDebits=totals.getOrDefault("CUSTOMER_UNALLOCATED_FUNDS:DEBIT",0L);
        long unallocatedCredits=totals.getOrDefault("CUSTOMER_UNALLOCATED_FUNDS:CREDIT",0L);
        long totalAllDebits = unallocatedDebits + gatewayDebits + escrowDebits + refundPayableDebits
                + venuePayableDebits + commissionDebits + forfeitedRevenueDebits;
        long totalAllCredits = unallocatedCredits + gatewayRefundCredits + escrowCredits + commissionCredits
                + venuePayableCredits + refundPayableCredits + forfeitedRevenueCredits;

        long pendingRefunds = ledgerEntryRepository.sumAmountByAccountAndDirection(tenantId, "CUSTOMER_REFUND_PAYABLE", "CREDIT", Instant.EPOCH, t)
                - ledgerEntryRepository.sumAmountByAccountAndDirection(tenantId, "CUSTOMER_REFUND_PAYABLE", "DEBIT", Instant.EPOCH, t);

        long forfeitedDeposits = ledgerEntryRepository.sumForfeitedDepositCredits(tenantId, f, t);

        return new ReconciliationReportResponse(
                tenantId,
                f,
                t,
                gatewayDebits,
                escrowCredits,
                commissionCredits - commissionDebits,
                venuePayableCredits,
                ledgerEntryRepository.sumVerifiedRefunds(tenantId, f, t),
                pendingRefunds,
                forfeitedDeposits,
                totalAllDebits == totalAllCredits
        );
    }

    private List<JournalLeg> buildEscrowSplitLegs(
            long escrowAmount, long commission, String debitType, String creditVenueType
    ) {
        long venueNet = escrowAmount - commission;

        List<JournalLeg> legs = new ArrayList<>();
        if (escrowAmount > 0) {
            legs.add(new JournalLeg("PLATFORM_ESCROW_LIABILITY", debitType, "DEBIT", escrowAmount));
        }
        if (venueNet < 0) {
            legs.add(new JournalLeg("VENUE_PAYABLE", "COMMISSION", "DEBIT", -venueNet));
        }
        if (commission > 0) {
            legs.add(new JournalLeg("PLATFORM_COMMISSION_REVENUE", "COMMISSION", "CREDIT", commission));
        }
        if (venueNet > 0) {
            legs.add(new JournalLeg("VENUE_PAYABLE", creditVenueType, "CREDIT", venueNet));
        }
        return legs;
    }
}
