package com.yieldengine.record.account;

import lombok.Builder;

import java.util.Map;
import java.util.UUID;

/**
 * Rich bilingual notification payload persisted per user (MongoDB primary / PostgreSQL fallback).
 */
@Builder
public record NotificationCommand(
        UUID userId,
        String roleScope,
        String category,
        String priority,
        String titleVi,
        String titleEn,
        String bodyVi,
        String bodyEn,
        UUID reservationId,
        String targetPage,
        String targetTab,
        String entityType,
        String entityId,
        String dedupeKey,
        Map<String, Object> payload,
        boolean forceAlways
) {
}

