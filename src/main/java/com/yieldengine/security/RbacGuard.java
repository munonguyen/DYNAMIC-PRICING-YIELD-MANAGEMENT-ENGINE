package com.yieldengine.security;

import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.UnauthorizedException;
import com.yieldengine.i18n.Messages;
import org.springframework.stereotype.Component;

import java.util.Arrays;
import java.util.UUID;

/**
 * Policy Enforcement Guard for Multi-Scope RBAC & Tenant Isolation (FR-04,
 * NFR-04).
 */
@Component
public class RbacGuard {

    public SessionPrincipal requireAuthenticated() {
        return AuthContext.current()
                .orElseThrow(() -> new UnauthorizedException("AUTH_SESSION_REQUIRED", Messages.get("auth.session_required")));
    }

    public SessionPrincipal requirePlatformRole(String... allowedRoles) {
        SessionPrincipal principal = requireAuthenticated();
        if (!principal.hasPlatformRole(allowedRoles)) {
            throw new ForbiddenAccessException("AUTH_FORBIDDEN_PLATFORM", Messages.get("auth.forbidden_platform", Arrays.toString(allowedRoles)));
        }
        return principal;
    }

    public SessionPrincipal requireAnyRole(String... allowedRoles) {
        SessionPrincipal principal = requireAuthenticated();
        if (!principal.hasAnyRole(allowedRoles)) {
            throw new ForbiddenAccessException("AUTH_FORBIDDEN_ROLE", Messages.get("auth.forbidden_role", Arrays.toString(allowedRoles)));
        }
        return principal;
    }

    public SessionPrincipal requireTenantRoleOrAdmin(UUID tenantId, String... allowedTenantRoles) {
        SessionPrincipal principal = requireAuthenticated();
        if (principal.hasPlatformRole("ADMIN")) {
            return principal;
        }
        if (!principal.hasTenantRole(tenantId, allowedTenantRoles)) {
            throw new ForbiddenAccessException("AUTH_FORBIDDEN_TENANT", Messages.get("auth.forbidden_tenant"));
        }
        return principal;
    }

    /**
     * Resolves tenant ID strictly from authenticated session for tenant-scoped
     * actors (NFR-04).
     * Platform ADMIN may supply explicitTenantId when acting on a specific venue.
     */
    public UUID resolveAuthorizedTenantId(UUID explicitTenantIdForAdmin, String... allowedTenantRoles) {
        SessionPrincipal principal = requireAuthenticated();
        if (principal.hasPlatformRole("ADMIN")) {
            if (explicitTenantIdForAdmin == null) {
                throw new IllegalArgumentException(Messages.get("auth.admin_must_select_tenant"));
            }
            return explicitTenantIdForAdmin;
        }
        if (explicitTenantIdForAdmin != null) {
            if (!principal.hasTenantRole(explicitTenantIdForAdmin, allowedTenantRoles)) {
                throw new ForbiddenAccessException("AUTH_FORBIDDEN_TENANT_ACCESS", Messages.get("auth.forbidden_tenant_access"));
            }
            return explicitTenantIdForAdmin;
        }
        return principal.firstTenantIdForRole(allowedTenantRoles)
                .orElseThrow(() -> new ForbiddenAccessException("AUTH_FORBIDDEN_NO_TENANT", Messages.get("auth.forbidden_no_tenant")));
    }
}
