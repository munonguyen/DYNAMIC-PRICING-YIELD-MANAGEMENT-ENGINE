package com.yieldengine.record.discovery;
import java.util.List;
import java.util.UUID;
public record CourtDiscoverySearchResponse(String dataSource, long queryLatencyMs, long totalHits, List<Hit> hits) {
    public record Hit(UUID groupId, String groupCode, String groupName, UUID tenantId, String venueName,
            String venueAddress, String sportCode, String sportName, long basePrice, long minPrice, long maxPrice,
            short depositPercent, int slotMinutes, double score, String rentalMode, CourtPlayProfileResponse playProfile) {}
}
