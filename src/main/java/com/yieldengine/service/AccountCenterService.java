package com.yieldengine.service;

import com.yieldengine.exception.ErrorCode;
import com.yieldengine.builder.AccountAndNotificationBuilder;
import com.yieldengine.entity.User;
import com.yieldengine.entity.UserRole;
import com.yieldengine.exception.AppException;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.UnauthorizedException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.account.*;
import com.yieldengine.record.auth.RoleAssignmentDto;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.repository.UserRoleRepository;
import com.yieldengine.security.SessionStorePort;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.util.StringUtils;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Manages authenticated user profile, email/phone OTP verification, notification settings, and password updates.
 */
@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
@Slf4j
public class AccountCenterService {

    private static final Duration SESSION_TTL = Duration.ofHours(12);
    UserRepository userRepository;
    UserRoleRepository userRoleRepository;
    UserNotificationService notificationService;
    AuditLogService auditLogService;
    PasswordEncoder passwordEncoder;
    SessionStorePort sessionStore;
    ContactVerificationService contactVerification;

    @Transactional(readOnly = true)
    public AccountProfileResponse getProfile(UUID userId) {
        User user = requireUser(userId);
        return toProfileResponse(user);
    }

    @Transactional
    public AccountProfileResponse updateProfile(UUID userId, UpdateAccountProfileRequest request, SessionPrincipal actor) {
        User user = userRepository.lockForContactVerification(userId)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("account.user_not_found")));
        String nextEmail = request.email().trim().toLowerCase(Locale.ROOT);
        String nextPhone = StringUtils.hasText(request.phone()) ? com.yieldengine.utils.ContactDetailsValidator.phone(request.phone(), "VN") : null;
        com.yieldengine.utils.ContactDetailsValidator.fullName(request.firstName() + " " + request.lastName());

        boolean emailChanged = !nextEmail.equalsIgnoreCase(user.getEmail());
        String oldPhone = user.getPhone();
        try {
            if (StringUtils.hasText(oldPhone)) oldPhone = com.yieldengine.utils.ContactDetailsValidator.phone(oldPhone, "VN");
        } catch (IllegalArgumentException ignored) { /* A legacy invalid phone must be replaceable. */ }
        boolean phoneChanged = !java.util.Objects.equals(nextPhone, oldPhone);
        if (emailChanged || phoneChanged) requireContactReauthentication(user, request.currentPassword(), actor);

        if (emailChanged) {
            userRepository.findByEmail(nextEmail)
                    .filter(existing -> !existing.getId().equals(userId))
                    .ifPresent(existing -> {
                        throw new BusinessConflictException(Messages.get("account.email_already_used"));
                    });
            user.setEmail(nextEmail);
            user.setEmailVerifiedAt(null);
            user.setEmailVerificationSource(null);
            contactVerification.invalidateProfileChallenges(userId, "EMAIL");
        }

        if (phoneChanged) {
            user.setPhone(nextPhone);
            user.setPhoneVerifiedAt(null);
            contactVerification.invalidateProfileChallenges(userId, "PHONE");
        }

        String nextFirstName = request.firstName().trim();
        String nextLastName = request.lastName().trim();
        boolean nameChanged = !nextFirstName.equals(user.getFirstName()) || !nextLastName.equals(user.getLastName());

        user.setFirstName(nextFirstName);
        user.setLastName(nextLastName);
        if (emailChanged || phoneChanged || nameChanged) {
            user.markInfoUpdated(actor.userId(), Instant.now());
        }
        user = userRepository.save(user);

        if (emailChanged || phoneChanged) {
            notificationService.recordNotification(
                    userId,
                    "SECURITY",
                    Messages.vi("notif.account.contact_updated.title"),
                    Messages.en("notif.account.contact_updated.title"),
                    emailChanged
                            ? Messages.vi("notif.account.contact_updated.email_body", nextEmail)
                            : Messages.vi("notif.account.contact_updated.phone_body"),
                    emailChanged
                            ? Messages.en("notif.account.contact_updated.email_body", nextEmail)
                            : Messages.en("notif.account.contact_updated.phone_body"),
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
        } else if (nameChanged) {
            auditLogService.record(
                    actor.userId(),
                    actor.primaryRoleCode(),
                    null,
                    "USER_PROFILE_UPDATED",
                    "USER",
                    userId.toString(),
                    java.util.Map.of("nameChanged", true)
            );
        }

        return toProfileResponse(user);
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public AccountVerificationResponse requestVerificationChallenge(UUID userId, AccountVerificationRequest request) {
        return contactVerification.requestProfile(userId, request);
    }

    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public AccountProfileResponse verifyChallenge(UUID userId, AccountVerifyCodeRequest request, SessionPrincipal actor) {
        User user = contactVerification.verifyProfile(userId, request);
        // Ownership proof is already committed. Optional side effects must not report a used code as failure.
        try { notificationService.recordNotification(
                userId,
                "ACCOUNT_VERIFY",
                Messages.vi("notif.account.contact_verified.title"),
                Messages.en("notif.account.contact_verified.title"),
                Messages.vi("notif.account.contact_verified.body"),
                Messages.en("notif.account.contact_verified.body"),
                null,
                "PROFILE",
                true
        ); } catch (RuntimeException ignored) { log.warn("Contact verification notification could not be recorded"); }
        try { auditLogService.record(userId, actor.primaryRoleCode(), null, "ACCOUNT_CONTACT_VERIFIED", "USER",
                userId.toString(), java.util.Map.of("challengeId", request.challengeId().toString()));
        } catch (RuntimeException ignored) { log.warn("Contact verification secondary audit could not be recorded"); }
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
        user.markInfoUpdated(userId, Instant.now());
        user = userRepository.save(user);
        return toProfileResponse(user);
    }

    @Transactional
    public ChangePasswordResponse changePassword(UUID userId, ChangePasswordRequest request, SessionPrincipal actor) {
        User user = requireUser(userId);
        requireContactReauthentication(user, request.currentPassword(), actor);
        if (request.newPassword().equals(request.currentPassword())) {
            throw new IllegalArgumentException(Messages.get("auth.new_password_same"));
        }
        user.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        user.markInfoUpdated(actor.userId(), Instant.now());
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
                Messages.vi("notif.account.password_changed.title"),
                Messages.en("notif.account.password_changed.title"),
                request.revokeOtherSessions()
                        ? Messages.vi("notif.account.password_changed.revoked_body")
                        : Messages.vi("notif.account.password_changed.updated_body"),
                request.revokeOtherSessions()
                        ? Messages.en("notif.account.password_changed.revoked_body")
                        : Messages.en("notif.account.password_changed.updated_body"),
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
                Messages.get("account.password_changed_success")
        );
    }

    private void requireContactReauthentication(User user, String currentPassword, SessionPrincipal actor) {
        boolean passwordMatches = StringUtils.hasText(currentPassword)
                && passwordEncoder.matches(currentPassword, user.getPasswordHash());
        if (!passwordMatches && !actor.recentlyAuthenticatedWithGoogle(Instant.now())) {
            throw new UnauthorizedException(ErrorCode.PROFILE_REAUTHENTICATION_REQUIRED);
        }
    }

    private User requireUser(UUID userId) {
        return userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("account.user_not_found")));
    }

    private AccountProfileResponse toProfileResponse(User user) {
        List<RoleAssignmentDto> roles = userRoleRepository.findActiveByUserId(user.getId()).stream()
                .map(r -> new RoleAssignmentDto(r.getRole().getCode(), r.getRoleScope(), r.getTenantId()))
                .toList();
        return AccountAndNotificationBuilder.accountProfile(user, roles, contactVerification.trustedProfile(user, "EMAIL"), contactVerification.trustedProfile(user, "PHONE"));
    }
}

