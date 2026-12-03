package com.yieldengine.record.account;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request to change authenticated user password.
 */
public record ChangePasswordRequest(
        @Size(max = 100)
        String currentPassword,
        @NotBlank(message = "{validation.account.new_password_required}")
        @Size(min = 8, max = 100, message = "{validation.account.new_password_size}")
        String newPassword,
        boolean revokeOtherSessions
) {
}

