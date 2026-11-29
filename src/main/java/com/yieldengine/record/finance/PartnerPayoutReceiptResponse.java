package com.yieldengine.record.finance;

import java.time.Instant;
import java.util.UUID;

public record PartnerPayoutReceiptResponse(
        UUID journalId,
        UUID tenantId,
        String tenantName,
        long disbursedAmount,
        String bankTransferRef,
        String settlementPeriodLabel,
        Instant occurredAt,
        long remainingPayableAfter
) {}

