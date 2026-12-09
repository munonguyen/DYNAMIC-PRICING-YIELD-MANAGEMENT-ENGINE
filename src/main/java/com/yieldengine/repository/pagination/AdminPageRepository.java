package com.yieldengine.repository.pagination;

import com.yieldengine.builder.AdminAndAnalyticsBuilder;
import com.yieldengine.record.admin.*;
import com.yieldengine.record.pagination.*;
import com.yieldengine.repository.custom.AdminGovernanceRepositoryCustomImpl;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class AdminPageRepository {
    private final JdbcPageReader pages;
    private final AdminUserPagePort directory;

    public PageResponse<AdminTenantOverviewDto> tenants(
            String q, String status, PageWindow window) {
        return pages.read(
                AdminPageQueries.tenants(q, status),
                window,
                (rs, row) -> AdminAndAnalyticsBuilder.tenantOverviewFromResultSet(rs));
    }

    public PageResponse<AdminVenueGroupDto> groups(
            UUID tenant, String q, String status, PageWindow window) {
        return pages.read(
                AdminPageQueries.groups(tenant, q, status),
                window,
                (rs, row) -> AdminAndAnalyticsBuilder.venueGroupFromResultSet(rs));
    }

    public PageResponse<AdminUserAccountDto> users(
            String q, String status, String role, PageWindow window) {
        return directory.pageUsers(q, status, role, window);
    }

    public PageResponse<AdminLedgerEntryDto> ledger(
            UUID tenant, String accountCode, String direction, String q, PageWindow window) {
        return pages.read(
                AdminPageQueries.ledger(tenant, accountCode, direction, q),
                window,
                AdminGovernanceRepositoryCustomImpl::ledger);
    }

    public PageResponse<AdminAuditLogDto> audit(
            UUID tenant, String action, String q, PageWindow window) {
        return pages.read(
                AdminPageQueries.audit(tenant, action, q),
                window,
                AdminGovernanceRepositoryCustomImpl::audit);
    }
}
