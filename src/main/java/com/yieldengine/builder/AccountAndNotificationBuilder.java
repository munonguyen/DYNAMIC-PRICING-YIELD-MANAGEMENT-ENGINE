package com.yieldengine.builder;

import com.yieldengine.entity.PlatformAnnouncement;
import com.yieldengine.entity.User;
import com.yieldengine.entity.UserNotification;
import com.yieldengine.mongo.store.MongoAnnouncementStore;
import com.yieldengine.record.account.AccountProfileResponse;
import com.yieldengine.record.account.AnnouncementDto;
import com.yieldengine.record.account.UserNotificationDto;
import com.yieldengine.record.auth.RoleAssignmentDto;
import com.yieldengine.utils.CommonTextAndPageUtils;

import lombok.AccessLevel;
import lombok.NoArgsConstructor;

import java.util.List;

/**
 * Centralized builders for Account Profile, Announcement, and Notification DTOs.
 */
@NoArgsConstructor(access = AccessLevel.PRIVATE)
public final class AccountAndNotificationBuilder {

    public static AccountProfileResponse accountProfile(User user, List<RoleAssignmentDto> roles,
                                                       boolean emailVerified, boolean phoneVerified) {
        String updatedByScope = null;
        if (user.getUpdatedBy() != null) {
            updatedByScope = user.getUpdatedBy().equals(user.getId()) ? "SELF" : "ADMIN";
        }
        return AccountProfileResponse.builder()
                .id(user.getId())
                .username(user.getUsername())
                .firstName(user.getFirstName())
                .lastName(user.getLastName())
                .email(user.getEmail())
                .phone(user.getPhone())
                .status(user.getStatus())
                .emailVerified(emailVerified)
                .emailVerifiedAt(emailVerified ? user.getEmailVerifiedAt() : null)
                .phoneVerified(phoneVerified)
                .phoneVerifiedAt(phoneVerified ? user.getPhoneVerifiedAt() : null)
                .emailTicketEnabled(user.isEmailTicketEnabled())
                .emailReceiptEnabled(user.isEmailReceiptEnabled())
                .inAppNotificationsEnabled(user.isInAppNotificationsEnabled())
                .defaultCheckinNote(user.getDefaultCheckinNote())
                .createdAt(user.getCreatedAt())
                .profileUpdatedAt(user.getProfileUpdatedAt())
                .updatedByScope(updatedByScope)
                .lastLoginAt(user.getLastLoginAt())
                .roles(roles)
                .build();
    }

    public static AnnouncementDto announcement(
            PlatformAnnouncement announcement,
            boolean read,
            String title,
            String summary
    ) {
        return AnnouncementDto.builder()
                .id(announcement.getId())
                .tenantId(announcement.getTenantId())
                .locationId(announcement.getLocationId())
                .venueName(announcement.getVenueName())
                .city(announcement.getCity())
                .targetRoles(MongoAnnouncementStore.parseRolesCsv(announcement.getTargetRoles()))
                .category(announcement.getCategory())
                .severity(announcement.getSeverity())
                .pinned(announcement.isPinned())
                .title(title)
                .summary(summary)
                .effectiveWindow(announcement.getEffectiveWindow())
                .relatedSportCode(announcement.getRelatedSportCode())
                .actionLabel(announcement.getActionLabel())
                .actionTargetPage(announcement.getActionTargetPage())
                .authorName(announcement.getAuthorName())
                .read(read)
                .activeFrom(announcement.getActiveFrom())
                .expiresAt(announcement.getExpiresAt())
                .createdAt(announcement.getCreatedAt())
                .build();
    }

    public static UserNotificationDto userNotification(UserNotification item, String title, String body) {
        return UserNotificationDto.builder()
                .id(item.getId())
                .category(item.getCategory())
                .title(title)
                .body(body)
                .reservationId(item.getReservationId())
                .targetTab(item.getTargetTab())
                .read(item.isRead())
                .readAt(item.getReadAt())
                .createdAt(item.getCreatedAt())
                .roleScope(CommonTextAndPageUtils.resolveFirstNonBlank(item.getRoleScope(), "USER"))
                .priority(CommonTextAndPageUtils.resolveFirstNonBlank(item.getPriority(), "INFO"))
                .targetPage(item.getTargetPage())
                .entityType(item.getEntityType())
                .entityId(item.getEntityId())
                .build();
    }
}

