package com.yieldengine.repository.custom;

import com.yieldengine.record.admin.*;
import com.yieldengine.record.auth.RoleAssignmentDto;

import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface AdminGovernanceRepositoryCustom {

    List<AdminTenantOverviewDto> listTenantOverviews();

    List<AdminVenueGroupDto> listVenueGroups(UUID tenantId);

    List<AdminUserAccountDto> listUsers(String query, String statusFilter);

    List<AdminUserAccountDto> listUsers(String query, String statusFilter, int limit, int offset);

    Map<UUID, List<RoleAssignmentDto>> loadAllActiveUserRoles();

    AdminRbacMatrixResponse getRbacMatrix();

    List<AdminCommissionRuleDto> listCommissionRules();

    List<AdminLedgerEntryDto> listLedgerEntries(UUID tenantId, int limit);

    List<AdminAuditLogDto> listAuditLogs(String action, UUID tenantId, int limit);
}

