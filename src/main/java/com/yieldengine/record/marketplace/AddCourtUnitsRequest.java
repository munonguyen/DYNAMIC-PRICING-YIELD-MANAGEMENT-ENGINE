package com.yieldengine.record.marketplace;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

import java.util.List;

public record AddCourtUnitsRequest(
        @Min(1) @Max(40) Integer count,
        @Size(max = 12) String prefix,
        List<@Size(max = 20) String> unitNumbers
) {
}

