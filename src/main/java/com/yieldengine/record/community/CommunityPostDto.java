package com.yieldengine.record.community;

import lombok.Builder;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Community post feed item with multi-reaction counters, matchmaking progress, and moderation flags.
 */
@Builder(toBuilder = true)
public record CommunityPostDto(
        UUID id,
        UUID authorId,
        String authorName,
        String authorAvatarUrl,
        String authorRole,
        String postType,
        String sportCode,
        String title,
        String body,
        String districtArea,
        String playTimeText,
        String skillLevel,
        int slotsNeeded,
        int slotsFilled,
        boolean matchOpen,
        UUID linkedGroupId,
        String linkedGroupName,
        String linkedGroupVenueName,
        List<String> mediaUrls,
        String status,
        int riskScore,
        List<String> riskFlags,
        String moderationNote,
        int likeCount,
        int fireCount,
        int loveCount,
        int hahaCount,
        int wowCount,
        int sadCount,
        int angryCount,
        int commentCount,
        int reportCount,
        String viewerReaction,
        Instant publishedAt,
        Instant createdAt
) {}
