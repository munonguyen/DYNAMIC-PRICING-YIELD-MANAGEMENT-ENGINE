package com.yieldengine.record.discovery;

import java.util.List;

/** No visitor position is echoed or persisted. Coordinates below belong to public venues. */
public record NearbyCourtSearchResponse(String dataSource, long queryLatencyMs, long totalHits,
        long missingCoordinateHits, int limit, int offset, List<Hit> hits) {
    public record Hit(CourtDiscoverySearchResponse.Hit court, double latitude, double longitude,
            double distanceMeters) {}
}
