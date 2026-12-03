package com.yieldengine.mongo.document;

import com.yieldengine.i18n.Messages;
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
import java.util.List;

/**
 * Operational announcement published by an Admin or Venue Manager in MongoDB {@code platform_announcements}.
 */
@Document(collection = "platform_announcements")
@CompoundIndexes({
        @CompoundIndex(name = "idx_ann_active", def = "{'pinned': -1, 'activeFrom': -1, 'createdAt': -1}"),
        @CompoundIndex(name = "idx_ann_tenant_active", def = "{'tenantId': 1, 'activeFrom': -1}")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PlatformAnnouncementDocument {

    @Id
    private String id;

    private String tenantId;

    @Builder.Default
    private String locationId = "ALL";

    private String venueName;

    @Builder.Default
    private String city = Messages.get("announcement.default_city");

    @Builder.Default
    private List<String> targetRoles = List.of("ALL");

    private String category;

    @Builder.Default
    private String severity = "INFO";

    private boolean pinned;
    private String titleVi;
    private String titleEn;
    private String summaryVi;
    private String summaryEn;
    private String effectiveWindow;
    private String relatedSportCode;
    private String actionLabel;
    private String actionTargetPage;
    private String authorUserId;
    private String authorName;
    private Instant activeFrom;

    @Indexed(name = "idx_ann_expires_ttl", expireAfter = "0s")
    private Instant expiresAt;

    private Instant createdAt;
}

