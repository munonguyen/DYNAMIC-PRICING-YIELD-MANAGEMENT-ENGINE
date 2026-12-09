package com.yieldengine.record.analytics;

import lombok.Builder;

import java.util.UUID;

@Builder
public record CourtSearchResultDto(
        UUID groupId,
        String groupCode,
        String groupName,
        UUID tenantId,
        String venueName,
        String venueAddress,
        String sportCode,
        String sportName,
        long basePrice,
        long minPrice,
        long maxPrice,
        short depositPercent,
        int slotMinutes,
        double score
) {}
