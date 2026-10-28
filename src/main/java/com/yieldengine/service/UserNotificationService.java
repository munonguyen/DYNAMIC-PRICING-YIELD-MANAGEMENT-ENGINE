package com.yieldengine.service;

import com.yieldengine.entity.User;
import com.yieldengine.entity.UserNotification;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.DynamicTranslationService;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.account.AccountActivityNotificationEvent;
import com.yieldengine.record.account.UserNotificationDto;
import com.yieldengine.record.account.UserNotificationFeedResponse;
import com.yieldengine.repository.UserNotificationRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.utils.CommonTextAndPageUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.event.EventListener;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Manages personal in-app notifications persisted in PostgreSQL for authenticated users.
 */
@Service
@RequiredArgsConstructor
public class UserNotificationService {

    private final UserNotificationRepository notificationRepository;
    private final UserRepository userRepository;

    @Autowired(required = false)
    private DynamicTranslationService translationService;

    @EventListener
    @Transactional
    public void onBookingActivity(AccountActivityNotificationEvent event) {
        if (event == null || event.userId() == null) {
            return;
        }
        recordNotification(
                event.userId(),
                event.category(),
                event.title(),
                event.body(),
                event.reservationId(),
                event.targetTab(),
                false
        );
    }

    @Transactional
    public void recordNotification(
            UUID userId,
            String category,
            String title,
            String body,
            UUID reservationId,
            String targetTab,
            boolean forceAlways
    ) {
        if (userId == null) {
            return;
        }
        if (!forceAlways) {
            boolean enabled = userRepository.findById(userId)
                    .map(User::isInAppNotificationsEnabled)
                    .orElse(true);
            if (!enabled) {
                return;
            }
        }
        notificationRepository.save(UserNotification.builder()
                .userId(userId)
                .category(category)
                .title(title)
                .body(body)
                .reservationId(reservationId)
                .targetTab(targetTab)
                .read(false)
                .build());
    }

    @Transactional(readOnly = true)
    public UserNotificationFeedResponse listMyNotifications(UUID userId, boolean unreadOnly, int page, int size) {
        var bounds = CommonTextAndPageUtils.boundedPageable(page, size, 100);
        PageRequest pageReq = PageRequest.of(bounds.getPageNumber(), bounds.getPageSize());
        List<UserNotification> rows = unreadOnly
                ? notificationRepository.findByUserIdAndReadFalseOrderByCreatedAtDesc(userId, pageReq)
                : notificationRepository.findByUserIdOrderByCreatedAtDesc(userId, pageReq);
        long unreadCount = notificationRepository.countByUserIdAndReadFalse(userId);
        return new UserNotificationFeedResponse(
                rows.stream().map(this::toDto).toList(),
                unreadCount
        );
    }

    @Transactional
    public UserNotificationDto markAsRead(UUID userId, UUID notificationId) {
        UserNotification item = notificationRepository.findByIdAndUserId(notificationId, userId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy thông báo."));
        if (!item.isRead()) {
            item.setRead(true);
            item.setReadAt(Instant.now());
            item = notificationRepository.save(item);
        }
        return toDto(item);
    }

    @Transactional
    public long markAllAsRead(UUID userId) {
        notificationRepository.markAllReadByUserId(userId, Instant.now());
        return 0L;
    }

    private UserNotificationDto toDto(UserNotification item) {
        String title = item.getTitle();
        String body = item.getBody();
        if (Messages.isEnglish() && translationService != null) {
            title = translationService.translate(title, "vi", "en");
            body = translationService.translate(body, "vi", "en");
        }
        return new UserNotificationDto(
                item.getId(),
                item.getCategory(),
                title,
                body,
                item.getReservationId(),
                item.getTargetTab(),
                item.isRead(),
                item.getReadAt(),
                item.getCreatedAt()
        );
    }
}

