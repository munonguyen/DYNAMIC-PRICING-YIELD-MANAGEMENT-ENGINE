package com.yieldengine.record.community;

import java.util.UUID;

/**
 * Configured anti-toxic moderation keyword rule entry.
 */
public record ToxicKeywordDto(
        UUID id,
        String pattern,
        String category,
        String severity,
        boolean active
) {}

