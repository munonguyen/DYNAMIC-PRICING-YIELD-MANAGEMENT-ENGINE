package com.yieldengine.record.admin;

import com.yieldengine.record.auth.RoleAssignmentDto;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record AdminUserAccountDto(
        UUID id,
        String username,
        String email,
        String fullName,
        String phone,
        String status,
        short failedLoginAttempts,
        Instant lockedUntil,
        Instant lastLoginAt,
        Instant createdAt,
        Instant updatedAt,
        Instant profileUpdatedAt,
        UUID createdBy,
        String createdByUsername,
        String createdSource,
        UUID updatedBy,
        String updatedByUsername,
        Instant deactivatedAt,
        UUID deactivatedBy,
        String deactivatedByUsername,
        List<RoleAssignmentDto> roles
) {
}

