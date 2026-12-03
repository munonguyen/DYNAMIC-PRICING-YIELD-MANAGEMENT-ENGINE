package com.yieldengine.entity;

import com.yieldengine.i18n.Messages;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "platform_announcements")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class PlatformAnnouncement extends BaseEntity {

    @Column(name = "tenant_id")
    private UUID tenantId;

    @Column(name = "location_id", nullable = false, length = 64)
    @Builder.Default
    private String locationId = "ALL";

    @Column(name = "venue_name", nullable = false, length = 180)
    private String venueName;

    @Column(name = "city", nullable = false, length = 80)
    @Builder.Default
    private String city = Messages.get("announcement.default_city");

    @Column(name = "target_roles", nullable = false, length = 120)
    @Builder.Default
    private String targetRoles = "ALL";

    @Column(name = "category", nullable = false, length = 32)
    private String category;

    @Column(name = "severity", nullable = false, length = 16)
    @Builder.Default
    private String severity = "INFO";

    @Column(name = "pinned", nullable = false)
    @Builder.Default
    private boolean pinned = false;

    @Column(name = "title_vi", nullable = false, length = 220)
    private String titleVi;

    @Column(name = "title_en", length = 220)
    private String titleEn;

    @Column(name = "summary_vi", nullable = false, columnDefinition = "TEXT")
    private String summaryVi;

    @Column(name = "summary_en", columnDefinition = "TEXT")
    private String summaryEn;

    @Column(name = "effective_window", length = 120)
    private String effectiveWindow;

    @Column(name = "related_sport_code", length = 32)
    private String relatedSportCode;

    @Column(name = "action_label", length = 80)
    private String actionLabel;

    @Column(name = "action_target_page", length = 32)
    private String actionTargetPage;

    @Column(name = "author_user_id")
    private UUID authorUserId;

    @Column(name = "author_name", length = 120)
    private String authorName;

    @Column(name = "active_from", nullable = false)
    @Builder.Default
    private Instant activeFrom = Instant.now();

    @Column(name = "expires_at")
    private Instant expiresAt;
}

