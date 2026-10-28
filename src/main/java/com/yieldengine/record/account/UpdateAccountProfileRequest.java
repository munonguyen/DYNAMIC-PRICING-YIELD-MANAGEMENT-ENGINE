package com.yieldengine.record.account;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Request to update user profile contact details. Changing email requires currentPassword.
 */
public record UpdateAccountProfileRequest(
        @NotBlank(message = "Họ không được để trống.")
        @Size(max = 80, message = "Họ tối đa 80 ký tự.")
        String firstName,
        @NotBlank(message = "Tên không được để trống.")
        @Size(max = 80, message = "Tên tối đa 80 ký tự.")
        String lastName,
        @NotBlank(message = "Email không được để trống.")
        @Email(message = "Định dạng email không hợp lệ.")
        @Size(max = 160)
        String email,
        @Size(max = 25)
        String phone,
        String currentPassword
) {
}

