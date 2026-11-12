package com.yieldengine.record.account;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Payload to publish a real venue/platform operational announcement.
 */
public record CreateAnnouncementRequest(
        UUID tenantId,
        String locationId,
        String venueName,
        String city,
        List<String> targetRoles,
        @NotBlank @Size(max = 32) String category,
        String severity,
        Boolean pinned,
        @NotBlank @Size(max = 220) String titleVi,
        @Size(max = 220) String titleEn,
        @NotBlank @Size(max = 2500) String summaryVi,
        @Size(max = 2500) String summaryEn,
        @Size(max = 120) String effectiveWindow,
        @Size(max = 32) String relatedSportCode,
        @Size(max = 80) String actionLabel,
        @Size(max = 32) String actionTargetPage,
        Instant expiresAt
) {
}

