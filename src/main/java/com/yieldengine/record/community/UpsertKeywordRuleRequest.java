package com.yieldengine.record.community;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request payload to add or update an anti-toxic keyword rule for automated moderation scanning.
 */
public record UpsertKeywordRuleRequest(
        @NotBlank @Size(min = 2, max = 120) String pattern,
        @NotBlank String category,
        @NotBlank String severity,
        Boolean active
) {}

