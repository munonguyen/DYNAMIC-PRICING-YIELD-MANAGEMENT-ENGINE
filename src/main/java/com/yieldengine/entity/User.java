package com.yieldengine.entity;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "users")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class User extends BaseEntity {

    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "username", columnDefinition = "citext", nullable = false, unique = true)
    private String username;

    @JdbcTypeCode(SqlTypes.VARCHAR)
    @Column(name = "email", columnDefinition = "citext", nullable = false, unique = true)
    private String email;

    @Column(name = "password_hash", length = 255, nullable = false)
    private String passwordHash;

    @Column(name = "first_name", length = 80, nullable = false)
    private String firstName;

    @Column(name = "last_name", length = 80, nullable = false)
    private String lastName;

    @Column(name = "phone", length = 25)
    private String phone;

    @Column(name = "status", nullable = false)
    @Builder.Default
    private String status = "ACTIVE";

    @Column(name = "failed_login_attempts", nullable = false)
    @Builder.Default
    private Short failedLoginAttempts = 0;

    @Column(name = "locked_until")
    private Instant lockedUntil;

    @Column(name = "email_verified_at")
    private Instant emailVerifiedAt;

    @Column(name = "email_verification_source", length = 20)
    private String emailVerificationSource;

    @Column(name = "phone_verified_at")
    private Instant phoneVerifiedAt;

    @Column(name = "email_ticket_enabled", nullable = false)
    @Builder.Default
    private boolean emailTicketEnabled = true;

    @Column(name = "email_receipt_enabled", nullable = false)
    @Builder.Default
    private boolean emailReceiptEnabled = true;

    @Column(name = "in_app_notifications_enabled", nullable = false)
    @Builder.Default
    private boolean inAppNotificationsEnabled = true;

    @Column(name = "default_checkin_note", length = 255)
    private String defaultCheckinNote;

    @Column(name = "last_login_at")
    private Instant lastLoginAt;

    @Column(name = "deactivated_at")
    private Instant deactivatedAt;

    @Column(name = "deactivated_by")
    private UUID deactivatedBy;

    @Column(name = "created_by")
    private UUID createdBy;

    @Column(name = "created_source", length = 24)
    private String createdSource;

    @Column(name = "updated_by")
    private UUID updatedBy;

    @Column(name = "profile_updated_at")
    private Instant profileUpdatedAt;

    @Column(length = 300)
    private String bio;

    @Column(length = 80)
    private String city;

    @Column(length = 80)
    private String hometown;

    @Column(length = 255)
    private String website;

    @Column(name = "date_of_birth")
    private java.time.LocalDate dateOfBirth;

    @Column(length = 24)
    private String gender;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "favorite_sports", columnDefinition = "jsonb", nullable = false)
    @Builder.Default
    private java.util.List<String> favoriteSports = java.util.List.of();

    @Version
    @Column(nullable = false)
    @Builder.Default
    private Long version = 0L;

    public boolean isActive() {
        return "ACTIVE".equals(status);
    }

    public boolean isTemporarilyLocked(Instant now) {
        return lockedUntil != null && lockedUntil.isAfter(now);
    }

    /**
     * Marks a genuine user profile/account/role/security update without being polluted by
     * routine login or failed-attempt saves to {@code users.updated_at}.
     */
    public void markInfoUpdated(UUID actorUserId, Instant at) {
        this.updatedBy = actorUserId;
        this.profileUpdatedAt = at != null ? at : Instant.now();
    }
}
