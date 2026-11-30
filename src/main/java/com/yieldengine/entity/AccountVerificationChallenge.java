package com.yieldengine.entity;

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
@Table(name = "account_verification_challenges")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AccountVerificationChallenge extends BaseEntity {

    @Column(name = "user_id", nullable = false)
    private UUID userId;

    @Column(name = "channel", nullable = false, length = 16)
    private String channel;

    @Column(nullable = false, length = 16)
    @Builder.Default
    private String purpose = "PROFILE";

    @Column(name = "reservation_id")
    private UUID reservationId;

    @Column(name = "externally_delivered", nullable = false)
    @Builder.Default
    private boolean externallyDelivered = false;

    @Column(name = "target_value", nullable = false, length = 160)
    private String targetValue;

    @Column(name = "otp_sha256", nullable = false, length = 64)
    // Legacy column name; new codes are stored as adaptive BCrypt hashes, never plaintext.
    private String otpSha256;

    @Column(name = "attempts", nullable = false)
    @Builder.Default
    private int attempts = 0;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "verified_at")
    private Instant verifiedAt;
}

