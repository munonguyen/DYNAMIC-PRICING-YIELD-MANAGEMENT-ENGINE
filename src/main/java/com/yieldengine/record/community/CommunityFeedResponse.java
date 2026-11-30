package com.yieldengine.record.community;

import java.util.List;

/**
 * Cursor-paginated community feed response bundled with caller mute/safety status.
 */
public record CommunityFeedResponse(
        List<CommunityPostDto> items,
        String nextCursor,
        UserMuteStatusDto viewerSafety
) {}

