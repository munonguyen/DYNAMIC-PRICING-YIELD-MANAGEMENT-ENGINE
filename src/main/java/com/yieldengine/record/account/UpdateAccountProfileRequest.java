package com.yieldengine.record.account;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request to update user profile contact details. Changing email requires currentPassword.
 */
public record UpdateAccountProfileRequest(
        @NotBlank(message = "{validation.account.first_name_required}")
        @Size(max = 80, message = "{validation.account.first_name_size}")
        String firstName,
        @NotBlank(message = "{validation.account.last_name_required}")
        @Size(max = 80, message = "{validation.account.last_name_size}")
        String lastName,
        @NotBlank(message = "{validation.account.email_required}")
        @Email(message = "{validation.account.email_invalid}")
        @Size(max = 160)
        String email,
        @Size(max = 25)
        String phone,
        String currentPassword
) {
}

