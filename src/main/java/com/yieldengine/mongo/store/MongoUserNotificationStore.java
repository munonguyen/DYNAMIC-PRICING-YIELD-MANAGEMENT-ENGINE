package com.yieldengine.mongo.store;

import com.yieldengine.id.UuidV7;

import com.yieldengine.entity.UserNotification;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.mongo.document.UserNotificationDocument;
import com.yieldengine.mongo.repository.UserNotificationMongoRepository;
import com.yieldengine.record.account.NotificationCommand;
import com.yieldengine.utils.CommonTextAndPageUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * MongoDB storage adapter for personal in-app user notifications with role-scope filtering and dedupe.
 */
@Component
@ConditionalOnProperty(name = "app.mongodb.enabled", havingValue = "true")
@RequiredArgsConstructor
public class MongoUserNotificationStore {

    private final UserNotificationMongoRepository repo;
    private final MongoTemplate mongoTemplate;

    public UserNotification save(NotificationCommand cmd) {
        Instant now = Instant.now();
        String roleScope = CommonTextAndPageUtils.resolveFirstNonBlank(cmd.roleScope(), "USER");
        String priority = CommonTextAndPageUtils.resolveFirstNonBlank(cmd.priority(), "INFO");
        String dedupeKey = CommonTextAndPageUtils.resolveFirstNonBlank(cmd.dedupeKey(), null);

        UserNotificationDocument doc = UserNotificationDocument.builder()
                .id(UuidV7.next().toString())
                .userId(cmd.userId().toString())
                .roleScope(roleScope)
                .category(cmd.category())
                .priority(priority)
                .title(cmd.titleVi())
                .titleEn(CommonTextAndPageUtils.resolveFirstNonBlank(cmd.titleEn(), null))
                .body(cmd.bodyVi())
                .bodyEn(CommonTextAndPageUtils.resolveFirstNonBlank(cmd.bodyEn(), null))
                .reservationId(cmd.reservationId() != null ? cmd.reservationId().toString() : null)
                .targetPage(CommonTextAndPageUtils.resolveFirstNonBlank(cmd.targetPage(), null))
                .targetTab(CommonTextAndPageUtils.resolveFirstNonBlank(cmd.targetTab(), null))
                .entityType(CommonTextAndPageUtils.resolveFirstNonBlank(cmd.entityType(), null))
                .entityId(CommonTextAndPageUtils.resolveFirstNonBlank(cmd.entityId(), null))
                .dedupeKey(dedupeKey)
                .payload(cmd.payload() != null ? new LinkedHashMap<>(cmd.payload()) : Map.of())
                .read(false)
                .createdAt(now)
                .build();
        try {
            return toEntity(repo.save(doc));
        } catch (DuplicateKeyException ignored) {
            return null;
        }
    }

    public List<UserNotification> findForUser(UUID userId, String roleScope, boolean unreadOnly, PageRequest pageReq) {
        String uid = userId.toString();
        String normalizedScope = normalizeScope(roleScope);
        List<UserNotificationDocument> docs;
        if (normalizedScope != null) {
            docs = unreadOnly
                    ? repo.findByUserIdAndRoleScopeAndReadFalseOrderByCreatedAtDesc(uid, normalizedScope, pageReq)
                    : repo.findByUserIdAndRoleScopeOrderByCreatedAtDesc(uid, normalizedScope, pageReq);
        } else {
            docs = unreadOnly
                    ? repo.findByUserIdAndReadFalseOrderByCreatedAtDesc(uid, pageReq)
                    : repo.findByUserIdOrderByCreatedAtDesc(uid, pageReq);
        }
        return docs.stream().map(this::toEntity).toList();
    }

    public com.yieldengine.record.pagination.PageResponse<UserNotification> pageForUser(
            UUID userId,
            String roleScope,
            boolean unreadOnly,
            com.yieldengine.record.pagination.PageWindow window) {
        var criteria =
                org.springframework.data.mongodb.core.query.Criteria.where("userId")
                        .is(userId.toString());
        String scope = normalizeScope(roleScope);
        if (scope != null) criteria.and("roleScope").is(scope);
        if (unreadOnly) criteria.and("read").is(false);
        var query = org.springframework.data.mongodb.core.query.Query.query(criteria);
        long total = mongoTemplate.count(query, UserNotificationDocument.class);
        query.with(
                        org.springframework.data.domain.Sort.by(
                                org.springframework.data.domain.Sort.Direction.DESC,
                                "createdAt",
                                "id"))
                .skip(window.offset())
                .limit(window.size());
        var rows =
                mongoTemplate.find(query, UserNotificationDocument.class).stream()
                        .map(this::toEntity)
                        .toList();
        return com.yieldengine.record.pagination.PageResponse.of(rows, window, total);
    }

    public long countUnread(UUID userId, String roleScope) {
        String uid = userId.toString();
        String normalizedScope = normalizeScope(roleScope);
        return normalizedScope != null
                ? repo.countByUserIdAndRoleScopeAndReadFalse(uid, normalizedScope)
                : repo.countByUserIdAndReadFalse(uid);
    }

    public UserNotification markAsRead(UUID userId, UUID notificationId) {
        UserNotificationDocument doc = repo.findByIdAndUserId(notificationId.toString(), userId.toString())
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("notification.not_found")));
        if (!doc.isRead()) {
            doc.setRead(true);
            doc.setReadAt(Instant.now());
            doc = repo.save(doc);
        }
        return toEntity(doc);
    }

    /** Marks all unread notifications for {@code userId} (and optional roleScope) as read, returning remaining unread count. */
    public long markAllAsRead(UUID userId, String roleScope, Instant readAt) {
        String uid = userId.toString();
        String normalizedScope = normalizeScope(roleScope);
        Instant safeReadAt = readAt != null ? readAt : Instant.now();

        Criteria criteria = Criteria.where("userId").is(uid).and("read").is(false);
        if (normalizedScope != null) {
            criteria = criteria.and("roleScope").is(normalizedScope);
        }
        mongoTemplate.updateMulti(
                Query.query(criteria),
                new Update().set("read", true).set("readAt", safeReadAt),
                UserNotificationDocument.class
        );
        return countUnread(userId, normalizedScope);
    }

    private static String normalizeScope(String roleScope) {
        String clean = CommonTextAndPageUtils.normalizeOptionalUpperCode(roleScope);
        return ("ALL".equals(clean) || clean == null) ? null : clean;
    }

    private UserNotification toEntity(UserNotificationDocument doc) {
        UserNotification entity = UserNotification.builder()
                .userId(UUID.fromString(doc.getUserId()))
                .roleScope(CommonTextAndPageUtils.resolveFirstNonBlank(doc.getRoleScope(), "USER"))
                .category(doc.getCategory())
                .priority(CommonTextAndPageUtils.resolveFirstNonBlank(doc.getPriority(), "INFO"))
                .title(doc.getTitle())
                .titleEn(doc.getTitleEn())
                .body(doc.getBody())
                .bodyEn(doc.getBodyEn())
                .reservationId(CommonTextAndPageUtils.parseUuidOrNull(doc.getReservationId()))
                .targetPage(doc.getTargetPage())
                .targetTab(doc.getTargetTab())
                .entityType(doc.getEntityType())
                .entityId(doc.getEntityId())
                .dedupeKey(doc.getDedupeKey())
                .read(doc.isRead())
                .readAt(doc.getReadAt())
                .build();
        entity.setId(UUID.fromString(doc.getId()));
        entity.setCreatedAt(doc.getCreatedAt());
        return entity;
    }
}
