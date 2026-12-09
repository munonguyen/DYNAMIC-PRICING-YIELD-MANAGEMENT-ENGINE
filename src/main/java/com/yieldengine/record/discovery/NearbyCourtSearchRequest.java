package com.yieldengine.record.discovery;

import jakarta.validation.constraints.NotNull;
import java.util.UUID;

/** POST body keeps the visitor's coordinates out of request URLs. Do not log this body. */
public record NearbyCourtSearchRequest(
        @NotNull Double latitude, @NotNull Double longitude, @NotNull Double radiusKm,
        String q, String sport, UUID tenantId, String formatCode, Integer players,
        String rentalMode, Integer limit, Integer offset) {
    @Override public String toString() { return "NearbyCourtSearchRequest[location=REDACTED]"; }

    public GeoSearchArea area() {
        if (latitude == null || longitude == null || radiusKm == null)
            throw new IllegalArgumentException("Location and radius are required.");
        return new GeoSearchArea(latitude, longitude, radiusKm);
    }
}
