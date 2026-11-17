package com.yieldengine.record.finance;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record RecordPartnerPayoutRequest(
        @NotNull UUID tenantId,
        @Min(1000) long amount,
        @NotBlank @Size(max = 80) String bankTransferRef,
        @Size(max = 80) String settlementPeriodLabel,
        @Size(max = 240) String note,
        UUID requestId
) {}

