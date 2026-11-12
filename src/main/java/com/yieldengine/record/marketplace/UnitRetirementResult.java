package com.yieldengine.record.marketplace;

import java.util.List;
import java.util.UUID;

public record UnitRetirementResult(
        UUID id,
        UUID groupId,
        String unitNumber,
        String status,
        int reassignedOrderCount,
        List<String> reassignedToUnits,
        boolean hardDeleted,
        Integer floorPlanVersion
) {
}

