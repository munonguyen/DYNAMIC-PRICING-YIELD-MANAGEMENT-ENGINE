package com.yieldengine.record.discovery;

/** Spherical distances are estimates, never road distance or proof of attendance. */
public record GeoSearchArea(double latitude, double longitude, double radiusKm) {
    public static final double EARTH_RADIUS_METERS = 6_371_008.8;

    public GeoSearchArea {
        if (!Double.isFinite(latitude) || latitude < -90 || latitude > 90
                || !Double.isFinite(longitude) || longitude < -180 || longitude > 180
                || !Double.isFinite(radiusKm) || radiusKm < 1 || radiusKm > 50) {
            throw new IllegalArgumentException("Latitude, longitude and a radius between 1 and 50 km are required.");
        }
    }

    @Override public String toString() { return "GeoSearchArea[location=REDACTED]"; }

    public double radiusMeters() { return radiusKm * 1000; }
    public double minLatitude() { return Math.max(-90, latitude - latitudeDelta()); }
    public double maxLatitude() { return Math.min(90, latitude + latitudeDelta()); }
    public boolean allLongitudes() { return minLatitude() <= -90 || maxLatitude() >= 90; }
    public double minLongitude() { return normalizeLongitude(longitude - longitudeDelta()); }
    public double maxLongitude() { return normalizeLongitude(longitude + longitudeDelta()); }
    public boolean crossesAntimeridian() { return !allLongitudes() && minLongitude() > maxLongitude(); }

    private double latitudeDelta() { return Math.toDegrees(radiusMeters() / EARTH_RADIUS_METERS); }
    private double longitudeDelta() {
        if (allLongitudes()) return 180;
        return Math.toDegrees(Math.asin(Math.min(1,
                Math.sin(radiusMeters() / EARTH_RADIUS_METERS) / Math.cos(Math.toRadians(latitude)))));
    }
    private static double normalizeLongitude(double value) { return ((value + 540) % 360) - 180; }
}
