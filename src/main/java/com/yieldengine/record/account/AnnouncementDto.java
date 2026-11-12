package com.yieldengine.record.account;

import lombok.Builder;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Operational announcement published by an Admin or Venue Manager, localized per request locale.
 */
@Builder
public record AnnouncementDto(
        UUID id,
        UUID tenantId,
        String locationId,
        String venueName,
        String city,
        List<String> targetRoles,
        String category,
        String severity,
        boolean pinned,
        String title,
        String summary,
        String effectiveWindow,
        String relatedSportCode,
        String actionLabel,
        String actionTargetPage,
        String authorName,
        boolean read,
        Instant activeFrom,
        Instant expiresAt,
        Instant createdAt
) {
}

