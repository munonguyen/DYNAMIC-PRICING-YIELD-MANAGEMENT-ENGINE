package com.yieldengine.service.pagination;

import com.yieldengine.mongo.store.MongoUserNotificationStore;
import com.yieldengine.record.account.UserNotificationDto;
import com.yieldengine.record.pagination.*;
import com.yieldengine.repository.pagination.*;
import com.yieldengine.service.UserNotificationService;

import lombok.RequiredArgsConstructor;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.*;

import java.util.*;

@Service
@RequiredArgsConstructor
public class NotificationPageService {
    private final NotificationPageRepository repository;
    private final ObjectProvider<MongoUserNotificationStore> stores;
    private final UserNotificationService notifications;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<UserNotificationDto> page(
            UUID user, String roleScope, boolean unread, PageWindow window) {
        String scope = PageFilters.normalizeStatus(roleScope);
        if (scope != null
                && !Set.of("USER", "MANAGER", "STAFF", "ACCOUNTANT", "ADMIN", "MODERATOR")
                        .contains(scope))
            throw new IllegalArgumentException("Invalid notification role scope");
        var mongo = stores.getIfAvailable();
        return (mongo == null
                        ? repository.page(user, scope, unread, window)
                        : mongo.pageForUser(user, scope, unread, window))
                .map(notifications::toDto);
    }
}
