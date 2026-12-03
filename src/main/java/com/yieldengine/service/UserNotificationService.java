package com.yieldengine.service;

import com.yieldengine.builder.AccountAndNotificationBuilder;
import com.yieldengine.entity.User;
import com.yieldengine.entity.UserNotification;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.DynamicTranslationService;
import com.yieldengine.i18n.Messages;
import com.yieldengine.mongo.store.MongoUserNotificationStore;
import com.yieldengine.record.account.AccountActivityNotificationEvent;
import com.yieldengine.record.account.NotificationCommand;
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
import java.util.Map;
import java.util.UUID;

/**
 * Manages personal in-app notifications persisted in MongoDB (or PostgreSQL fallback)
 * with role-scope isolation, bilingual VI/EN fields, dedupe safety, and realtime socket push.
 */
@Service
@RequiredArgsConstructor
public class UserNotificationService {

    private final UserNotificationRepository notificationRepository;
    private final UserRepository userRepository;

    @Autowired(required = false)
    private DynamicTranslationService translationService;

    @Autowired(required = false)
    private MongoUserNotificationStore mongoNotificationStore;

    @Autowired(required = false)
    private RealtimeEventBridge realtimeEventBridge;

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
                event.titleEn(),
                event.body(),
                event.bodyEn(),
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
        recordNotification(userId, category, title, null, body, null, reservationId, targetTab, forceAlways);
    }

    @Transactional
    public void recordNotification(
            UUID userId,
            String category,
            String titleVi,
            String titleEn,
            String bodyVi,
            String bodyEn,
            UUID reservationId,
            String targetTab,
            boolean forceAlways
    ) {
        notify(NotificationCommand.builder()
                .userId(userId)
                .roleScope("USER")
                .category(category)
                .priority(resolveDefaultPriority(category))
                .titleVi(titleVi)
                .titleEn(titleEn)
                .bodyVi(bodyVi)
                .bodyEn(bodyEn)
                .reservationId(reservationId)
                .targetTab(targetTab)
                .entityType(reservationId != null ? "RESERVATION" : null)
                .entityId(reservationId != null ? reservationId.toString() : null)
                .forceAlways(forceAlways)
                .build());
    }

    @Transactional
    public void notify(NotificationCommand command) {
        if (command == null || command.userId() == null) {
            return;
        }
        User recipient = userRepository.findById(command.userId()).orElse(null);
        if (recipient == null || (!command.forceAlways() && !recipient.isInAppNotificationsEnabled())) {
            return;
        }

        String dedupeKey = CommonTextAndPageUtils.resolveFirstNonBlank(command.dedupeKey(), null);
        String roleScope = CommonTextAndPageUtils.resolveFirstNonBlank(
                CommonTextAndPageUtils.normalizeOptionalUpperCode(command.roleScope()),
                "USER"
        );
        String priority = CommonTextAndPageUtils.resolveFirstNonBlank(
                CommonTextAndPageUtils.normalizeOptionalUpperCode(command.priority()),
                resolveDefaultPriority(command.category())
        );

        String titleEn = CommonTextAndPageUtils.resolveFirstNonBlank(command.titleEn(), null);
        String bodyEn = CommonTextAndPageUtils.resolveFirstNonBlank(command.bodyEn(), null);
        if (translationService != null) {
            if (titleEn == null && command.titleVi() != null && !command.titleVi().isBlank()) {
                titleEn = translationService.translate(command.titleVi(), "vi", "en");
            }
            if (bodyEn == null && command.bodyVi() != null && !command.bodyVi().isBlank()) {
                bodyEn = translationService.translate(command.bodyVi(), "vi", "en");
            }
        }

        NotificationCommand enriched = NotificationCommand.builder()
                .userId(command.userId())
                .roleScope(roleScope)
                .category(command.category())
                .priority(priority)
                .titleVi(command.titleVi())
                .titleEn(titleEn)
                .bodyVi(command.bodyVi())
                .bodyEn(bodyEn)
                .reservationId(command.reservationId())
                .targetPage(command.targetPage())
                .targetTab(command.targetTab())
                .entityType(command.entityType())
                .entityId(command.entityId())
                .dedupeKey(dedupeKey)
                .payload(command.payload())
                .forceAlways(command.forceAlways())
                .build();

        UserNotification saved;
        if (mongoNotificationStore != null) {
            saved = mongoNotificationStore.save(enriched);
        } else {
            if (dedupeKey != null && notificationRepository.existsByUserIdAndDedupeKey(command.userId(), dedupeKey)) {
                return;
            }
            saved = notificationRepository.save(UserNotification.builder()
                    .userId(command.userId())
                    .roleScope(roleScope)
                    .category(command.category())
                    .priority(priority)
                    .title(command.titleVi())
                    .titleEn(titleEn)
                    .body(command.bodyVi())
                    .bodyEn(bodyEn)
                    .reservationId(command.reservationId())
                    .targetPage(command.targetPage())
                    .targetTab(command.targetTab())
                    .entityType(command.entityType())
                    .entityId(command.entityId())
                    .dedupeKey(dedupeKey)
                    .read(false)
                    .build());
        }

        if (saved != null && realtimeEventBridge != null) {
            realtimeEventBridge.emitAfterCommit(
                    "notification:new",
                    List.of("user:" + command.userId()),
                    Map.of(
                            "notification", toDto(saved),
                            "roleScope", roleScope
                    )
            );
        }
    }

    @Transactional(readOnly = true)
    public UserNotificationFeedResponse listMyNotifications(UUID userId, boolean unreadOnly, int page, int size) {
        return listMyNotifications(userId, null, unreadOnly, page, size);
    }

    @Transactional(readOnly = true)
    public UserNotificationFeedResponse listMyNotifications(
            UUID userId,
            String roleScope,
            boolean unreadOnly,
            int page,
            int size
    ) {
        var bounds = CommonTextAndPageUtils.boundedPageable(page, size, 100);
        PageRequest pageReq = PageRequest.of(bounds.getPageNumber(), bounds.getPageSize());
        String normalizedScope = normalizeScope(roleScope);

        if (mongoNotificationStore != null) {
            List<UserNotification> rows = mongoNotificationStore.findForUser(userId, normalizedScope, unreadOnly, pageReq);
            long unreadCount = mongoNotificationStore.countUnread(userId, normalizedScope);
            return new UserNotificationFeedResponse(rows.stream().map(this::toDto).toList(), unreadCount);
        }

        List<UserNotification> rows;
        long unreadCount;
        if (normalizedScope != null) {
            rows = unreadOnly
                    ? notificationRepository.findByUserIdAndRoleScopeAndReadFalseOrderByCreatedAtDesc(userId, normalizedScope, pageReq)
                    : notificationRepository.findByUserIdAndRoleScopeOrderByCreatedAtDesc(userId, normalizedScope, pageReq);
            unreadCount = notificationRepository.countByUserIdAndRoleScopeAndReadFalse(userId, normalizedScope);
        } else {
            rows = unreadOnly
                    ? notificationRepository.findByUserIdAndReadFalseOrderByCreatedAtDesc(userId, pageReq)
                    : notificationRepository.findByUserIdOrderByCreatedAtDesc(userId, pageReq);
            unreadCount = notificationRepository.countByUserIdAndReadFalse(userId);
        }
        return new UserNotificationFeedResponse(rows.stream().map(this::toDto).toList(), unreadCount);
    }

    @Transactional
    public UserNotificationDto markAsRead(UUID userId, UUID notificationId) {
        if (mongoNotificationStore != null) {
            return toDto(mongoNotificationStore.markAsRead(userId, notificationId));
        }
        UserNotification item = notificationRepository.findByIdAndUserId(notificationId, userId)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("notification.not_found")));
        if (!item.isRead()) {
            item.setRead(true);
            item.setReadAt(Instant.now());
            item = notificationRepository.save(item);
        }
        return toDto(item);
    }

    @Transactional
    public long markAllAsRead(UUID userId) {
        return markAllAsRead(userId, null);
    }

    @Transactional
    public long markAllAsRead(UUID userId, String roleScope) {
        String normalizedScope = normalizeScope(roleScope);
        Instant now = Instant.now();
        if (mongoNotificationStore != null) {
            return mongoNotificationStore.markAllAsRead(userId, normalizedScope, now);
        }
        if (normalizedScope != null) {
            notificationRepository.markAllReadByUserIdAndRoleScope(userId, normalizedScope, now);
            return notificationRepository.countByUserIdAndRoleScopeAndReadFalse(userId, normalizedScope);
        }
        notificationRepository.markAllReadByUserId(userId, now);
        return notificationRepository.countByUserIdAndReadFalse(userId);
    }

    private UserNotificationDto toDto(UserNotification item) {
        String title = item.getTitle();
        String body = item.getBody();
        if (Messages.isEnglish()) {
            if (item.getTitleEn() != null && !item.getTitleEn().isBlank()) {
                title = item.getTitleEn();
            } else if (translationService != null) {
                title = translationService.translate(title, "vi", "en");
            }
            if (item.getBodyEn() != null && !item.getBodyEn().isBlank()) {
                body = item.getBodyEn();
            } else if (translationService != null) {
                body = translationService.translate(body, "vi", "en");
            }
        }
        return AccountAndNotificationBuilder.userNotification(item, title, body);
    }

    private static String normalizeScope(String roleScope) {
        String clean = CommonTextAndPageUtils.normalizeOptionalUpperCode(roleScope);
        return ("ALL".equals(clean) || clean == null) ? null : clean;
    }

    private static String resolveDefaultPriority(String category) {
        if (category == null) return "INFO";
        return switch (category.toUpperCase()) {
            case "HOLD_TIMER", "BOOKING_CANCEL", "MODERATION_ALERT", "KYC_PENDING", "RECONCILIATION_ALERT" -> "URGENT";
            case "CHAT_MESSAGE", "BOOKING_ORDER", "REVIEW_REPLY", "COMMUNITY_REPLY" -> "ACTION";
            case "TICKET_QR", "PAYMENT", "KYC_APPROVED", "CHECKIN_CONFIRMED" -> "SUCCESS";
            default -> "INFO";
        };
    }
}
