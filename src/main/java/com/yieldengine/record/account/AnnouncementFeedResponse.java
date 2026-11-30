package com.yieldengine.record.account;

import java.util.List;

/**
 * Response envelope for active announcements + authenticated user's unread count.
 */
public record AnnouncementFeedResponse(
        List<AnnouncementDto> items,
        long unreadCount
) {
}

