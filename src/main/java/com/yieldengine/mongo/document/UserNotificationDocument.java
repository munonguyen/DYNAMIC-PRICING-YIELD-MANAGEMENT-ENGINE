package com.yieldengine.mongo.document;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

/**
 * Personal user notification stored in MongoDB {@code user_notifications} with a 60-day TTL index.
 */
@Document(collection = "user_notifications")
@CompoundIndexes({
        @CompoundIndex(name = "idx_notif_user_read_time", def = "{'userId': 1, 'read': 1, 'createdAt': -1}"),
        @CompoundIndex(name = "idx_notif_user_scope_read_time", def = "{'userId': 1, 'roleScope': 1, 'read': 1, 'createdAt': -1}"),
        @CompoundIndex(name = "idx_notif_user_time", def = "{'userId': 1, 'createdAt': -1}"),
        @CompoundIndex(
                name = "uq_notif_user_dedupe",
                def = "{'userId': 1, 'dedupeKey': 1}",
                unique = true,
                partialFilter = "{'dedupeKey': {'$type': 'string'}}"
        )
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class UserNotificationDocument {

    @Id
    private String id;

    private String userId;

    @Builder.Default
    private String roleScope = "USER";

    private String category;

    @Builder.Default
    private String priority = "INFO";

    private String title;
    private String titleEn;
    private String body;
    private String bodyEn;
    private String reservationId;
    private String targetPage;
    private String targetTab;
    private String entityType;
    private String entityId;
    private String dedupeKey;

    @Builder.Default
    private Map<String, Object> payload = new HashMap<>();

    private boolean read;
    private Instant readAt;

    @Indexed(name = "idx_notif_ttl_60d", expireAfter = "60d")
    private Instant createdAt;
}
