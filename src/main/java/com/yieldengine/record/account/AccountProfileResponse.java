package com.yieldengine.record.account;

import com.yieldengine.record.auth.RoleAssignmentDto;
import lombok.Builder;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Full authenticated user profile, verification status, and account preferences.
 */
@Builder
public record AccountProfileResponse(
        UUID id,
        String username,
        String firstName,
        String lastName,
        String email,
        String phone,
        String status,
        boolean emailVerified,
        Instant emailVerifiedAt,
        boolean phoneVerified,
        Instant phoneVerifiedAt,
        boolean emailTicketEnabled,
        boolean emailReceiptEnabled,
        boolean inAppNotificationsEnabled,
        String defaultCheckinNote,
        Instant createdAt,
        Instant profileUpdatedAt,
        String updatedByScope,
        Instant lastLoginAt,
        List<RoleAssignmentDto> roles
) {
}

