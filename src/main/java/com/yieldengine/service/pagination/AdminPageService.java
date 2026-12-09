package com.yieldengine.service.pagination;

import com.yieldengine.mongo.store.MongoAuditLogStore;
import com.yieldengine.record.admin.*;
import com.yieldengine.record.marketplace.LessorApplicationResponse;
import com.yieldengine.record.pagination.*;
import com.yieldengine.repository.pagination.AdminPageRepository;
import com.yieldengine.repository.pagination.ApplicationPageRepository;
import com.yieldengine.service.LessorOnboardingService;

import lombok.RequiredArgsConstructor;

import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class AdminPageService {
    private final AdminPageRepository pages;
    private final ObjectProvider<MongoAuditLogStore> auditStore;
    private final ApplicationPageRepository applications;

    public PageResponse<AdminTenantOverviewDto> tenants(
            String q, String status, PageWindow window) {
        return pages.tenants(q, status, window);
    }

    public PageResponse<AdminVenueGroupDto> groups(
            UUID tenant, String q, String status, PageWindow window) {
        return pages.groups(tenant, q, status, window);
    }

    public PageResponse<AdminUserAccountDto> users(
            String q, String status, String role, PageWindow window) {
        return pages.users(q, status, role, window);
    }

    public PageResponse<AdminLedgerEntryDto> ledger(
            UUID tenant, String accountCode, String direction, String q, PageWindow window) {
        return pages.ledger(tenant, accountCode, direction, q, window);
    }

    public PageResponse<AdminAuditLogDto> audit(
            UUID tenant, String action, String q, PageWindow window) {
        var mongo = auditStore.getIfAvailable();
        return mongo == null
                ? pages.audit(tenant, action, q, window)
                : mongo.pageAdminAuditLogs(action, tenant, q, window);
    }

    public PageResponse<LessorApplicationResponse> applications(
            String status, String q, PageWindow window) {
        return applications.read(status, q, window).map(LessorOnboardingService::toResponse);
    }
}
