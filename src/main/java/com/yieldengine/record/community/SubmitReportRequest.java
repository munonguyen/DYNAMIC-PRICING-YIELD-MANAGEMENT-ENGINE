package com.yieldengine.record.community;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.util.UUID;

/**
 * Request payload to report a post, comment, or review for Trust & Safety moderation.
 */
public record SubmitReportRequest(
        @NotBlank String targetType,
        @NotNull UUID targetId,
        @NotBlank @Size(max = 40) String reasonCode,
        @Size(max = 500) String details
) {}

