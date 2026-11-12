package com.yieldengine.record.community;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Decision payload submitted by a MODERATOR or ADMIN when approving, hiding, or resolving an item.
 */
public record ModerationDecisionRequest(
        @NotBlank String action,
        @Size(max = 500) String note
) {}

