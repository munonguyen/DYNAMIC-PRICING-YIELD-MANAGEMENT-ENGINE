package com.yieldengine.record.community;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.util.List;
import java.util.UUID;

/**
 * Request payload to publish a community post (matchmaking, court search, player recruitment, or experience sharing).
 */
public record CreatePostRequest(
        String postType,
        @NotBlank @Size(max = 40) String sportCode,
        @Size(max = 180) String title,
        @NotBlank @Size(min = 10, max = 3000) String body,
        @Size(max = 120) String districtArea,
        @Size(max = 120) String playTimeText,
        @Size(max = 60) String skillLevel,
        Integer slotsNeeded,
        Integer slotsFilled,
        UUID linkedGroupId,
        @Size(max = 6) List<String> mediaUrls
) {}

