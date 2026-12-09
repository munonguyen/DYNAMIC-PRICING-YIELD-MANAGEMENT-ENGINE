package com.yieldengine.controller.admin;

import com.yieldengine.record.admin.*;
import com.yieldengine.record.marketplace.LessorApplicationResponse;
import com.yieldengine.record.pagination.*;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.pagination.AdminPageService;

import lombok.RequiredArgsConstructor;

import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

/** Additive pagination endpoints; legacy arrays remain available to existing clients. */
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class AdminPaginationController {
    private final AdminPageService pages;
    private final RbacGuard guard;

    @GetMapping("/admin/users/page")
    public ResponseEntity<PageResponse<AdminUserAccountDto>> users(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String role,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        guard.requirePlatformRole("ADMIN", "ACCOUNTANT");
        return response(pages.users(q, status, role, new PageWindow(page, size)));
    }

    @GetMapping("/admin/tenants/page")
    public ResponseEntity<PageResponse<AdminTenantOverviewDto>> tenants(
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        guard.requirePlatformRole("ADMIN", "ACCOUNTANT");
        return response(pages.tenants(q, status, new PageWindow(page, size)));
    }

    @GetMapping("/admin/resource-groups/page")
    public ResponseEntity<PageResponse<AdminVenueGroupDto>> groups(
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String status,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        guard.requirePlatformRole("ADMIN", "ACCOUNTANT");
        return response(pages.groups(tenantId, q, status, new PageWindow(page, size)));
    }

    @GetMapping("/admin/ledger-entries/page")
    public ResponseEntity<PageResponse<AdminLedgerEntryDto>> ledger(
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(required = false) String accountCode,
            @RequestParam(required = false) String direction,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        guard.requirePlatformRole("ADMIN", "ACCOUNTANT");
        return response(
                pages.ledger(tenantId, accountCode, direction, q, new PageWindow(page, size)));
    }

    @GetMapping("/admin/audit-logs/page")
    public ResponseEntity<PageResponse<AdminAuditLogDto>> audit(
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(required = false) String action,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        guard.requirePlatformRole("ADMIN", "ACCOUNTANT");
        return response(pages.audit(tenantId, action, q, new PageWindow(page, size)));
    }

    @GetMapping("/internal/lessor-applications/page")
    public ResponseEntity<PageResponse<LessorApplicationResponse>> applications(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        guard.requirePlatformRole("ADMIN", "ACCOUNTANT", "MODERATOR");
        return response(pages.applications(status, q, new PageWindow(page, size)));
    }

    private static <T> ResponseEntity<T> response(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
