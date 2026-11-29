package com.yieldengine.record.account;

import java.util.List;

/**
 * Paginated personal notifications feed plus total unread count.
 */
public record UserNotificationFeedResponse(
        List<UserNotificationDto> items,
        long unreadCount
) {
}

