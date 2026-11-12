package com.yieldengine.record.community;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

/**
 * Request payload to temporarily mute ({@code durationHours > 0}) or unmute ({@code durationHours == 0}) a community user.
 */
public record MuteUserRequest(
        @Min(0) @Max(8760) int durationHours,
        @Size(max = 500) String reason
) {}

