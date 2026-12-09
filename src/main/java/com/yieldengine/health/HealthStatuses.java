package com.yieldengine.health;

import org.springframework.boot.actuate.health.Status;

/**
 * Shared custom Actuator health statuses.
 * DEGRADED maps to HTTP 200 so optional/fallback-capable dependencies never cause false 503 readiness outages.
 */
public final class HealthStatuses {

    public static final Status DEGRADED = new Status("DEGRADED");

    private HealthStatuses() {}
}
