package com.yieldengine.service;

import com.yieldengine.exception.ErrorCode;
import com.yieldengine.exception.AppException;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.constant.SystemConstant;
import com.yieldengine.record.auth.*;
import com.yieldengine.entity.Role;
import com.yieldengine.entity.User;
import com.yieldengine.entity.UserRole;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.UnauthorizedException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.repository.RoleRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.repository.UserRoleRepository;
import com.yieldengine.security.AuthContext;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.utils.CommonTextAndPageUtils;
import com.yieldengine.utils.CryptoHashUtils;
import com.yieldengine.validate.AuthAndRbacValidator;
import lombok.RequiredArgsConstructor;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuthService {

    private static final Duration SESSION_TTL = Duration.ofHours(12);

    private final UserRepository userRepository;
    private final RoleRepository roleRepository;
    private final UserRoleRepository userRoleRepository;
    private final PasswordEncoder passwordEncoder;
    private final SessionStorePort sessionStore;
    private final LoginAttemptService loginAttemptService;
    private final AuditLogService auditLogService;
    private final AuthAndRbacValidator authValidator;

    @Transactional
    public UserSummaryResponse register(RegisterRequest request) {
        authValidator.validateUniqueRegistrationCredentials(request.username(), request.email());

        User user = createActiveUserEntity(
                request.username(), request.email(), request.password(),
                request.firstName(), request.lastName(), request.phone(),
                null, "SELF_REGISTER"
        );

        user.setStatus("PENDING_VERIFICATION");
        user.setCreatedBy(user.getId());
        userRepository.save(user);

        Role userRoleEntity = roleRepository.findByCode(SystemConstant.ROLE_USER)
                .orElseThrow(() -> new ResourceNotFoundException("Default USER role not seeded"));

        UserRole assignment = UserRole.builder()
                .user(user)
                .role(userRoleEntity)
                .roleScope(SystemConstant.SCOPE_PLATFORM)
                .tenantId(null)
                .build();
        userRoleRepository.save(assignment);

        auditLogService.record(
                user.getId(),
                SystemConstant.ROLE_USER,
                null,
                "USER_REGISTERED",
                "USER",
                user.getId().toString(),
                Map.of("username", user.getUsername())
        );

        return toSummary(user, List.of(assignment));
    }

    @Transactional
    public AuthResponse login(LoginRequest request) {
        Instant now = Instant.now();
        User user = userRepository.findByUsername(request.username().trim())
                .orElseThrow(() -> new UnauthorizedException(ErrorCode.AUTH_INVALID_CREDENTIALS, AuthAndRbacValidator.genericAuthError()));

        authValidator.validateUserEligibleForEmailVerification(user, now);

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            int attemptsUsed = loginAttemptService.recordFailedAttempt(user.getId(), now);
            int remaining = LoginAttemptService.MAX_FAILED_ATTEMPTS - attemptsUsed;
            if (remaining <= 0) {
                throw new UnauthorizedException(ErrorCode.AUTH_ACCOUNT_LOCKED, Messages.get("auth.account_locked_now", 15));
            }
            if (remaining <= 2) {
                throw new UnauthorizedException(ErrorCode.AUTH_INVALID_CREDENTIALS_ATTEMPTS_LEFT, Messages.get("auth.invalid_credentials_attempts_left", remaining));
            }
            throw new UnauthorizedException(ErrorCode.AUTH_INVALID_CREDENTIALS, AuthAndRbacValidator.genericAuthError());
        }

        if ("PENDING_VERIFICATION".equals(user.getStatus())) {
            throw new AppException(ErrorCode.AUTH_EMAIL_VERIFICATION_REQUIRED);
        }

        user.setFailedLoginAttempts((short) 0);
        user.setLockedUntil(null);
        user.setLastLoginAt(now);
        userRepository.save(user);

        return issueSessionForUser(user, "USER_LOGIN", now, Map.of());
    }

    @Transactional
    public AuthResponse loginOrRegisterWithGoogle(
            String rawEmail,
            String givenName,
            String familyName,
            String fullName
    ) {
        Instant now = Instant.now();
        String email = rawEmail.trim().toLowerCase(Locale.ROOT);
        User user = userRepository.findByEmail(email).orElse(null);

        if (user != null) {
            authValidator.validateUserEligibleForLogin(user, now);
            if (user.getEmailVerifiedAt() == null) {
                throw new BusinessConflictException(ErrorCode.AUTH_GOOGLE_UNVERIFIED_LOCAL_EMAIL);
            }
            user.setFailedLoginAttempts((short) 0);
            user.setLockedUntil(null);
            user.setLastLoginAt(now);
            user.setEmailVerificationSource("GOOGLE_OIDC");
            userRepository.save(user);
            return issueSessionForUser(user, "USER_LOGIN_GOOGLE", now, Map.of("provider", "GOOGLE"));
        }

        String resolvedFirst = sanitizeNamePart(givenName, null);
        String resolvedLast = sanitizeNamePart(familyName, null);
        if (resolvedFirst == null || resolvedLast == null) {
            String fallbackFull = sanitizeNamePart(fullName, email.substring(0, email.indexOf('@')));
            int spaceIdx = fallbackFull.lastIndexOf(' ');
            if (spaceIdx > 0) {
                if (resolvedLast == null) resolvedLast = fallbackFull.substring(0, spaceIdx).trim();
                if (resolvedFirst == null) resolvedFirst = fallbackFull.substring(spaceIdx + 1).trim();
            } else {
                if (resolvedFirst == null) resolvedFirst = fallbackFull;
                if (resolvedLast == null) resolvedLast = "User";
            }
        }

        String generatedUsername = generateUniqueUsername(email);
        String randomSecret = CryptoHashUtils.generateSecureUrlToken(32);

        User created = User.builder()
                .username(generatedUsername)
                .email(email)
                .passwordHash(passwordEncoder.encode(randomSecret))
                .firstName(truncate(resolvedFirst, 80))
                .lastName(truncate(resolvedLast, 80))
                .status("ACTIVE")
                .failedLoginAttempts((short) 0)
                .emailVerifiedAt(now)
                .emailVerificationSource("GOOGLE_OIDC")
                .createdSource("GOOGLE_OAUTH")
                .lastLoginAt(now)
                .build();
        created = userRepository.save(created);
        created.setCreatedBy(created.getId());
        created = userRepository.save(created);

        Role userRoleEntity = roleRepository.findByCode(SystemConstant.ROLE_USER)
                .orElseThrow(() -> new ResourceNotFoundException("Default USER role not seeded"));
        UserRole assignment = UserRole.builder()
                .user(created)
                .role(userRoleEntity)
                .roleScope(SystemConstant.SCOPE_PLATFORM)
                .tenantId(null)
                .build();
        userRoleRepository.save(assignment);

        auditLogService.record(
                created.getId(),
                SystemConstant.ROLE_USER,
                null,
                "USER_REGISTERED",
                "USER",
                created.getId().toString(),
                Map.of("username", created.getUsername(), "provider", "GOOGLE")
        );

        return issueSessionForUser(created, "USER_LOGIN_GOOGLE", now, Map.of("provider", "GOOGLE"));
    }

    @Transactional
    public UUID authenticateForEmailVerification(LoginRequest request) {
        User user = userRepository.findByUsername(request.username().trim())
                .orElseThrow(() -> new UnauthorizedException(ErrorCode.AUTH_INVALID_CREDENTIALS, AuthAndRbacValidator.genericAuthError()));
        Instant now = Instant.now();
        authValidator.validateUserEligibleForEmailVerification(user, now);
        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            loginAttemptService.recordFailedAttempt(user.getId(), now);
            throw new UnauthorizedException(ErrorCode.AUTH_INVALID_CREDENTIALS, AuthAndRbacValidator.genericAuthError());
        }
        if (!"PENDING_VERIFICATION".equals(user.getStatus())) {
            throw new BusinessConflictException(ErrorCode.AUTH_EMAIL_ALREADY_VERIFIED);
        }
        return user.getId();
    }

    @Transactional
    public AuthResponse completeVerifiedRegistration(User user) {
        authValidator.validateUserEligibleForLogin(user, Instant.now());
        if (user.getEmailVerifiedAt() == null || !"EMAIL_OTP".equals(user.getEmailVerificationSource())) {
            throw new UnauthorizedException(ErrorCode.AUTH_EMAIL_VERIFICATION_REQUIRED_FOR_ACTIVATION);
        }
        Instant now = Instant.now();
        user.setFailedLoginAttempts((short) 0);
        user.setLockedUntil(null);
        user.setLastLoginAt(now);
        userRepository.save(user);
        return issueSessionForUser(user, "USER_LOGIN_EMAIL_VERIFIED", now, Map.of());
    }

    private AuthResponse issueSessionForUser(User user, String auditAction, Instant now, Map<String, Object> extraAudit) {
        List<UserRole> activeRoles = userRoleRepository.findActiveByUserId(user.getId());
        List<RoleGrant> grants = activeRoles.stream()
                .map(ur -> new RoleGrant(
                        ur.getRole().getCode(),
                        ur.getRoleScope(),
                        ur.getTenantId()
                ))
                .toList();

        Instant expiresAt = now.plus(SESSION_TTL);
        SessionPrincipal principal = new SessionPrincipal(
                user.getId(),
                user.getUsername(),
                grants,
                now,
                expiresAt,
                "GOOGLE".equals(extraAudit.get("provider")) ? "GOOGLE" : "PASSWORD"
        );
        String sessionToken = sessionStore.createSession(principal, SESSION_TTL);

        Map<String, Object> auditPayload = new java.util.HashMap<>(extraAudit);
        auditPayload.put("rolesCount", grants.size());
        auditLogService.record(
                user.getId(),
                principal.primaryRoleCode(),
                null,
                auditAction,
                "USER",
                user.getId().toString(),
                auditPayload
        );

        List<RoleAssignmentDto> roleDtos = grants.stream()
                .map(g -> new RoleAssignmentDto(g.roleCode(), g.scope(), g.tenantId()))
                .toList();

        return new AuthResponse(
                sessionToken,
                expiresAt,
                user.getId(),
                user.getUsername(),
                user.getEmail(),
                user.getFirstName() + " " + user.getLastName(),
                roleDtos
        );
    }

    private String generateUniqueUsername(String email) {
        String local = email.substring(0, email.indexOf('@'))
                .toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9_]", "_");
        local = local.replaceAll("_+", "_").replaceAll("^_+|_+$", "");
        if (local.length() < 3) {
            local = "user_" + local;
        }
        String base = truncate(local, 36);
        if (!userRepository.existsByUsername(base)) {
            return base;
        }
        for (int attempt = 0; attempt < 8; attempt++) {
            String suffix = "_" + CryptoHashUtils.generateSecureUrlToken(4).toLowerCase(Locale.ROOT).replace("-", "x");
            String candidate = truncate(base, 50 - suffix.length()) + suffix;
            if (!userRepository.existsByUsername(candidate)) {
                return candidate;
            }
        }
        return "u_" + UUID.randomUUID().toString().replace("-", "").substring(0, 16);
    }

    private static String sanitizeNamePart(String value, String fallback) {
        if (value == null || value.isBlank()) {
            return fallback;
        }
        String cleaned = value.trim().replaceAll("\\s+", " ");
        return cleaned.isBlank() ? fallback : cleaned;
    }

    private static String truncate(String value, int maxLen) {
        return value.length() <= maxLen ? value : value.substring(0, maxLen);
    }

    public void logout() {
        AuthContext.currentToken().ifPresent(sessionStore::deleteSession);
    }

    @Transactional
    public UserSummaryResponse adminCreateUser(AdminCreateUserRequest request, SessionPrincipal actor) {
        authValidator.validateUniqueRegistrationCredentials(request.username(), request.email());

        String roleCode = CommonTextAndPageUtils.normalizeUpperCode(request.roleCode());
        Role role = roleRepository.findByCode(roleCode)
                .orElseThrow(() -> new ResourceNotFoundException("Role not found: " + roleCode));

        UUID effectiveTenantId = SystemConstant.SCOPE_TENANT.equals(role.getScope())
                ? request.tenantId()
                : null;
        if (SystemConstant.SCOPE_TENANT.equals(role.getScope())) {
            if (effectiveTenantId == null) {
                throw new IllegalArgumentException("Tenant ID is required for TENANT-scoped role: " + roleCode);
            }
            authValidator.validateVenueExists(effectiveTenantId);
        }

        User created = createActiveUserEntity(
                request.username(), request.email(), request.password(),
                request.firstName(), request.lastName(), request.phone(),
                actor.userId(), "ADMIN_CREATED"
        );

        UserRole assignment = UserRole.builder()
                .user(created)
                .role(role)
                .roleScope(role.getScope())
                .tenantId(effectiveTenantId)
                .grantedBy(actor.userId())
                .build();
        userRoleRepository.save(assignment);

        auditLogService.record(
                actor.userId(),
                actor.primaryRoleCode(),
                effectiveTenantId,
                "ADMIN_USER_CREATED",
                "USER",
                created.getId().toString(),
                Map.of("username", created.getUsername(), "roleCode", role.getCode())
        );

        return toSummary(created, List.of(assignment));
    }

    @Transactional
    public UserSummaryResponse changeAccountStatus(UUID targetUserId, String newStatus, SessionPrincipal actor) {
        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + targetUserId));

        List<UserRole> activeRoles = userRoleRepository.findActiveByUserId(target.getId());
        boolean isTargetAdmin = activeRoles.stream()
                .anyMatch(ur -> SystemConstant.ROLE_ADMIN.equals(ur.getRole().getCode()));

        authValidator.validateAccountStatusTransition(target, newStatus, isTargetAdmin);

        Instant changedAt = Instant.now();
        String oldStatus = target.getStatus();
        target.setStatus(newStatus);
        if ("INACTIVE".equals(newStatus)) {
            target.setDeactivatedAt(changedAt);
            target.setDeactivatedBy(actor.userId());
            sessionStore.revokeAllUserSessions(target.getId());
        } else {
            target.setDeactivatedAt(null);
            target.setDeactivatedBy(null);
            target.setFailedLoginAttempts((short) 0);
            target.setLockedUntil(null);
        }
        target.markInfoUpdated(actor.userId(), changedAt);
        userRepository.save(target);

        auditLogService.record(
                actor.userId(),
                actor.primaryRoleCode(),
                null,
                "USER_STATUS_CHANGED",
                "USER",
                target.getId().toString(),
                Map.of("oldStatus", oldStatus, "newStatus", newStatus)
        );

        return toSummary(target, activeRoles);
    }

    @Transactional
    public UserSummaryResponse assignRole(UUID targetUserId, AssignRoleRequest request, SessionPrincipal actor) {
        User target = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + targetUserId));
        String roleCode = CommonTextAndPageUtils.normalizeUpperCode(request.roleCode());
        Role role = roleRepository.findByCode(roleCode)
                .orElseThrow(() -> new ResourceNotFoundException("Role not found: " + roleCode));

        authValidator.validateRoleScopeAndUniqueness(targetUserId, role, request.tenantId());

        UserRole assignment = UserRole.builder()
                .user(target)
                .role(role)
                .roleScope(role.getScope())
                .tenantId(request.tenantId())
                .grantedBy(actor.userId())
                .build();
        userRoleRepository.save(assignment);

        target.markInfoUpdated(actor.userId(), Instant.now());
        userRepository.save(target);

        sessionStore.revokeAllUserSessions(targetUserId);

        auditLogService.record(
                actor.userId(),
                actor.primaryRoleCode(),
                request.tenantId(),
                "ROLE_GRANTED",
                "USER_ROLE",
                assignment.getId().toString(),
                Map.of("targetUserId", targetUserId.toString(), "roleCode", role.getCode())
        );

        return toSummary(target, userRoleRepository.findActiveByUserId(targetUserId));
    }

    @Transactional
    public UserSummaryResponse createVenueStaff(UUID tenantId, CreateStaffRequest request, SessionPrincipal managerActor) {
        authValidator.validateVenueExists(tenantId);
        authValidator.validateUniqueRegistrationCredentials(request.username(), request.email());

        User staffUser = createActiveUserEntity(
                request.username(), request.email(), request.password(),
                request.firstName(), request.lastName(), null,
                managerActor.userId(), "MANAGER_CREATED"
        );

        Role staffRole = roleRepository.findByCode(SystemConstant.ROLE_STAFF)
                .orElseThrow(() -> new ResourceNotFoundException("STAFF role not seeded"));

        UserRole assignment = UserRole.builder()
                .user(staffUser)
                .role(staffRole)
                .roleScope(SystemConstant.SCOPE_TENANT)
                .tenantId(tenantId)
                .grantedBy(managerActor.userId())
                .build();
        userRoleRepository.save(assignment);

        auditLogService.record(
                managerActor.userId(),
                managerActor.primaryRoleCode(),
                tenantId,
                "STAFF_CREATED",
                "USER",
                staffUser.getId().toString(),
                Map.of("username", staffUser.getUsername(), "tenantId", tenantId.toString())
        );

        return toSummary(staffUser, List.of(assignment));
    }

    @Transactional(readOnly = true)
    public List<UserSummaryResponse> listVenueStaff(UUID tenantId) {
        return userRoleRepository.findActiveByTenantId(tenantId).stream()
                .filter(ur -> SystemConstant.ROLE_STAFF.equals(ur.getRole().getCode()))
                .map(ur -> toSummary(ur.getUser(), List.of(ur)))
                .toList();
    }

    @Transactional(readOnly = true)
    public UserSummaryResponse getCurrentUserProfile(UUID userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + userId));
        return toSummary(user, userRoleRepository.findActiveByUserId(userId));
    }

    private User createActiveUserEntity(
            String username, String email, String rawPassword,
            String firstName, String lastName, String phone,
            UUID createdBy, String createdSource
    ) {
        User user = User.builder()
                .username(username.trim())
                .email(email.trim())
                .passwordHash(passwordEncoder.encode(rawPassword))
                .firstName(firstName.trim())
                .lastName(lastName.trim())
                .phone(phone)
                .status("ACTIVE")
                .failedLoginAttempts((short) 0)
                .createdBy(createdBy)
                .createdSource(createdSource)
                .build();
        return userRepository.save(user);
    }

    private UserSummaryResponse toSummary(User user, List<UserRole> roles) {
        List<RoleAssignmentDto> roleDtos = roles.stream()
                .map(r -> new RoleAssignmentDto(r.getRole().getCode(), r.getRoleScope(), r.getTenantId()))
                .toList();
        return new UserSummaryResponse(
                user.getId(),
                user.getUsername(),
                user.getEmail(),
                user.getFirstName(),
                user.getLastName(),
                user.getStatus(),
                user.getLastLoginAt(),
                user.getDeactivatedAt(),
                roleDtos
        );
    }
}
