package com.yieldengine.service;

import com.yieldengine.builder.AccountAndNotificationBuilder;
import com.yieldengine.entity.User;
import com.yieldengine.entity.UserRole;
import com.yieldengine.exception.AppException;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.UnauthorizedException;
import com.yieldengine.record.account.*;
import com.yieldengine.record.auth.RoleAssignmentDto;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.repository.UserRoleRepository;
import com.yieldengine.security.SessionStorePort;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.StringUtils;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Manages authenticated user profile, email/phone OTP verification, notification settings, and password updates.
 */
@Slf4j
@Service
public class AccountCenterService {

    private static final Duration SESSION_TTL = Duration.ofHours(12);
    private final UserRepository userRepository;
    private final UserRoleRepository userRoleRepository;
    private final UserNotificationService notificationService;
    private final AuditLogService auditLogService;
    private final PasswordEncoder passwordEncoder;
    private final SessionStorePort sessionStore;
    private final ContactVerificationService contactVerification;

    public AccountCenterService(UserRepository userRepository, UserRoleRepository userRoleRepository,
            UserNotificationService notificationService, AuditLogService auditLogService,
            PasswordEncoder passwordEncoder, SessionStorePort sessionStore,
            ContactVerificationService contactVerification) {
        this.userRepository = userRepository;
        this.userRoleRepository = userRoleRepository;
        this.notificationService = notificationService;
        this.auditLogService = auditLogService;
        this.passwordEncoder = passwordEncoder;
        this.sessionStore = sessionStore;
        this.contactVerification = contactVerification;
    }

    @Transactional(readOnly = true)
    public AccountProfileResponse getProfile(UUID userId) {
        User user = requireUser(userId);
        return toProfileResponse(user);
    }

    @Transactional
    public AccountProfileResponse updateProfile(UUID userId, UpdateAccountProfileRequest request, SessionPrincipal actor) {
        User user = requireUser(userId);
        String nextEmail = request.email().trim().toLowerCase(Locale.ROOT);
        String nextPhone = StringUtils.hasText(request.phone()) ? com.yieldengine.utils.ContactDetailsValidator.phone(request.phone(), "VN") : null;
        com.yieldengine.utils.ContactDetailsValidator.fullName(request.firstName() + " " + request.lastName());

        boolean emailChanged = !nextEmail.equalsIgnoreCase(user.getEmail());
        boolean phoneChanged = !java.util.Objects.equals(nextPhone, user.getPhone());

        if (emailChanged) {
            if (!StringUtils.hasText(request.currentPassword())
                    || !passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
                throw new UnauthorizedException("Vui lòng nhập đúng mật khẩu hiện tại để thay đổi email.");
            }
            userRepository.findByEmail(nextEmail)
                    .filter(existing -> !existing.getId().equals(userId))
                    .ifPresent(existing -> {
                        throw new BusinessConflictException("Email này đã được sử dụng cho tài khoản khác.");
                    });
            user.setEmail(nextEmail);
            user.setEmailVerifiedAt(null);
        }

        if (phoneChanged) {
            user.setPhone(nextPhone);
            user.setPhoneVerifiedAt(null);
        }

        user.setFirstName(request.firstName().trim());
        user.setLastName(request.lastName().trim());
        user = userRepository.save(user);

        if (emailChanged || phoneChanged) {
            notificationService.recordNotification(
                    userId,
                    "SECURITY",
                    "Thông tin liên hệ tài khoản đã được cập nhật",
                    emailChanged
                            ? "Email đăng nhập đã đổi sang " + nextEmail + ". Vui lòng xác thực OTP cho email mới."
                            : "Số điện thoại đã cập nhật. Vui lòng hoàn tất xác thực OTP cho SĐT mới.",
                    null,
                    "PROFILE",
                    true
            );
            auditLogService.record(
                    userId,
                    actor.primaryRoleCode(),
                    null,
                    "ACCOUNT_CONTACT_UPDATED",
                    "USER",
                    userId.toString(),
                    java.util.Map.of("emailChanged", emailChanged, "phoneChanged", phoneChanged)
            );
        }

        return toProfileResponse(user);
    }

    @Transactional(noRollbackFor = com.yieldengine.exception.OtpDeliveryException.class)
    public AccountVerificationResponse requestVerificationChallenge(UUID userId, AccountVerificationRequest request) {
        return contactVerification.requestProfile(userId, request);
    }

    @Transactional(noRollbackFor = com.yieldengine.exception.OtpRejectedException.class)
    public AccountProfileResponse verifyChallenge(UUID userId, AccountVerifyCodeRequest request, SessionPrincipal actor) {
        User user = contactVerification.verifyProfile(userId, request);
        notificationService.recordNotification(userId, "ACCOUNT_VERIFY", "Đã xác thực thông tin liên hệ",
                "Thông tin liên hệ đã được xác thực bằng OTP và có thể sử dụng tại checkout.", null, "PROFILE", true);
        auditLogService.record(userId, actor.primaryRoleCode(), null, "ACCOUNT_CONTACT_VERIFIED", "USER",
                userId.toString(), java.util.Map.of("challengeId", request.challengeId().toString()));
        return toProfileResponse(user);
    }

    @Transactional
    public AccountProfileResponse updateSettings(UUID userId, UpdateAccountSettingsRequest request) {
        User user = requireUser(userId);
        user.setEmailTicketEnabled(request.emailTicketEnabled());
        user.setEmailReceiptEnabled(request.emailReceiptEnabled());
        user.setInAppNotificationsEnabled(request.inAppNotificationsEnabled());
        user.setDefaultCheckinNote(StringUtils.hasText(request.defaultCheckinNote())
                ? request.defaultCheckinNote().trim() : null);
        user = userRepository.save(user);
        return toProfileResponse(user);
    }

    @Transactional
    public ChangePasswordResponse changePassword(UUID userId, ChangePasswordRequest request, SessionPrincipal actor) {
        User user = requireUser(userId);
        if (!passwordEncoder.matches(request.currentPassword(), user.getPasswordHash())) {
            throw new UnauthorizedException("Mật khẩu hiện tại không chính xác.");
        }
        if (request.newPassword().equals(request.currentPassword())) {
            throw new IllegalArgumentException("Mật khẩu mới phải khác mật khẩu hiện tại.");
        }
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        userRepository.save(user);

        String refreshedToken = null;
        Instant expiresAt = null;
        if (request.revokeOtherSessions()) {
            sessionStore.revokeAllUserSessions(userId);
            Instant now = Instant.now();
            expiresAt = now.plus(SESSION_TTL);
            List<RoleGrant> grants = userRoleRepository.findActiveByUserId(userId).stream()
                    .map(ur -> new RoleGrant(ur.getRole().getCode(), ur.getRoleScope(), ur.getTenantId()))
                    .toList();
            refreshedToken = sessionStore.createSession(
                    new SessionPrincipal(userId, user.getUsername(), grants, now, expiresAt),
                    SESSION_TTL
            );
        }

        notificationService.recordNotification(
                userId,
                "SECURITY",
                "Mật khẩu tài khoản đã được thay đổi",
                request.revokeOtherSessions()
                        ? "Mật khẩu mới đã có hiệu lực và toàn bộ phiên đăng nhập trên thiết bị khác đã được thu hồi."
                        : "Mật khẩu đăng nhập tài khoản ArenaPulse đã được cập nhật.",
                null,
                "SETTINGS",
                true
        );
        auditLogService.record(
                userId,
                actor.primaryRoleCode(),
                null,
                "ACCOUNT_PASSWORD_CHANGED",
                "USER",
                userId.toString(),
                java.util.Map.of("revokeOtherSessions", request.revokeOtherSessions())
        );

        return new ChangePasswordResponse(
                true,
                refreshedToken,
                expiresAt,
                "Đổi mật khẩu thành công."
        );
    }

    private User requireUser(UUID userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy tài khoản người dùng."));
    }

    private AccountProfileResponse toProfileResponse(User user) {
        List<RoleAssignmentDto> roles = userRoleRepository.findActiveByUserId(user.getId()).stream()
                .map(r -> new RoleAssignmentDto(r.getRole().getCode(), r.getRoleScope(), r.getTenantId()))
                .toList();
        return AccountAndNotificationBuilder.accountProfile(user, roles, contactVerification.trustedProfile(user, "EMAIL"), contactVerification.trustedProfile(user, "PHONE"));
    }
}

