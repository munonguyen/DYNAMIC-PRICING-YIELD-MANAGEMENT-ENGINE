package com.yieldengine.record.community;

import java.util.List;

/**
 * Aggregated Trust & Safety moderation dashboard summary and open queues.
 */
public record ModerationDashboardDto(
        long pendingPostCount,
        long heldCommentCount,
        long openReportCount,
        long activeKeywordCount,
        long mutedUserCount,
        List<CommunityPostDto> pendingPosts,
        List<CommunityCommentDto> flaggedComments,
        List<ModerationReportDto> openReports
) {}

