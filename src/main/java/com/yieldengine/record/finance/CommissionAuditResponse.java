package com.yieldengine.record.finance;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Ledger-derived commission audit data. Tax amounts remain unavailable until a qualified treatment is configured. */
public record CommissionAuditResponse(
        UUID tenantId,
        Instant fromTime,
        Instant toTime,
        long totalEntries,
        long journalCount,
        long commissionCredits,
        long commissionDebits,
        long netCommissionRevenue,
        long unbalancedJournalCount,
        int page,
        int size,
        boolean hasMore,
        String taxTreatmentStatus,
        String taxTreatmentNote,
        List<Entry> entries
) {
    public record Entry(
            UUID ledgerEntryId,
            UUID journalId,
            UUID reservationId,
            UUID bookingId,
            UUID tenantId,
            String eventType,
            String idempotencyKey,
            Instant recognizedAt,
            Instant serviceAt,
            String direction,
            long amount,
            String currency,
            Long commissionBasisAmount,
            BigDecimal commissionRatePct,
            String commissionSnapshotStatus,
            String taxTreatmentCode
    ) {}
}
