package com.yieldengine.record.finance;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

public record CreatePartnerPayoutRequest(
        @Min(1000) long amount,
        @Size(max = 280) String note
) {}

