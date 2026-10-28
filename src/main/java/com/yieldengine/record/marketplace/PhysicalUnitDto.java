package com.yieldengine.record.marketplace;

import java.time.Instant;
import java.util.UUID;

public record PhysicalUnitDto(
        UUID id,
        UUID groupId,
        String unitNumber,
        String status,
        Instant createdAt
) {
}

