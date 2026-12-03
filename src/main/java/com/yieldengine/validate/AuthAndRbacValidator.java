package com.yieldengine.validate;

import com.yieldengine.constant.SystemConstant;
import com.yieldengine.entity.Role;
import com.yieldengine.entity.User;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.UnauthorizedException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.repository.TenantRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.repository.UserRoleRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * Validator for Identity, Authentication, Soft-Delete, and Multi-Scope RBAC rules (FR-01..09, NFR-02, NFR-15).
 */
@Component
@RequiredArgsConstructor
public class AuthAndRbacValidator {

    public static String genericAuthError() {
        return Messages.get("auth.invalid_credentials");
    }

    private final UserRepository userRepository;
    private final UserRoleRepository userRoleRepository;
    private final TenantRepository tenantRepository;

    public void validateUniqueRegistrationCredentials(String username, String email) {
        if (userRepository.existsByUsername(username.trim())) {
            throw new BusinessConflictException("AUTH_USERNAME_TAKEN", Messages.get("auth.username_taken", username.trim()));
        }
        if (userRepository.existsByEmail(email.trim())) {
            throw new BusinessConflictException("AUTH_EMAIL_TAKEN", Messages.get("auth.email_taken", email.trim()));
        }
    }

    public void validateUserEligibleForLogin(User user, Instant now) {
        if (!user.isActive()) {
            throw new UnauthorizedException("AUTH_ACCOUNT_INACTIVE", Messages.get("auth.account_inactive"));
        }
        if (user.isTemporarilyLocked(now)) {
            long remainMins = Math.max(1, Duration.between(now, user.getLockedUntil()).toMinutes() + 1);
            throw new UnauthorizedException(
                    "AUTH_ACCOUNT_LOCKED",
                    Messages.get("auth.account_temporarily_locked", remainMins)
            );
        }
    }

    public void validateUserEligibleForEmailVerification(User user, Instant now) {
        if (!"PENDING_VERIFICATION".equals(user.getStatus())) {
            validateUserEligibleForLogin(user, now);
        } else if (user.isTemporarilyLocked(now)) {
            throw new UnauthorizedException("AUTH_ACCOUNT_LOCKED", Messages.get("auth.account_locked_now", 15));
        }
    }

    public void validateAccountStatusTransition(User target, String newStatus, boolean isTargetAdmin) {
        if (!"ACTIVE".equals(newStatus) && !"INACTIVE".equals(newStatus)) {
            throw new IllegalArgumentException(Messages.get("auth.status_invalid"));
        }
        if ("INACTIVE".equals(newStatus) && isTargetAdmin && target.isActive()) {
            if (userRoleRepository.countActiveAdmins() <= 1) {
                throw new BusinessConflictException("AUTH_LAST_ADMIN", Messages.get("auth.last_admin_lock"));
            }
        }
    }

    public void validateRoleScopeAndUniqueness(UUID targetUserId, Role role, UUID tenantId) {
        if (SystemConstant.SCOPE_TENANT.equals(role.getScope()) && tenantId == null) {
            throw new IllegalArgumentException(Messages.get("auth.role_tenant_required", role.getCode()));
        }
        if (SystemConstant.SCOPE_PLATFORM.equals(role.getScope()) && tenantId != null) {
            throw new IllegalArgumentException(Messages.get("auth.role_platform_no_tenant", role.getCode()));
        }
        if (tenantId != null && !tenantRepository.existsById(tenantId)) {
            throw new ResourceNotFoundException("AUTH_VENUE_NOT_FOUND", Messages.get("auth.venue_not_found", tenantId));
        }
        if (userRoleRepository.findActiveAssignment(targetUserId, role.getCode(), tenantId).isPresent()) {
            throw new BusinessConflictException("AUTH_ROLE_ASSIGNED", Messages.get("auth.role_already_assigned", role.getCode()));
        }
    }

    public void validateVenueExists(UUID tenantId) {
        if (!tenantRepository.existsById(tenantId)) {
            throw new ResourceNotFoundException("AUTH_VENUE_NOT_FOUND", Messages.get("auth.venue_not_found", tenantId));
        }
    }
}
