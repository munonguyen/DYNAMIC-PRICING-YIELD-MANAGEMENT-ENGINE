package com.yieldengine.service;

import com.yieldengine.entity.Tenant;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.mongo.store.MongoAuditLogStore;
import com.yieldengine.record.admin.*;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.TenantRepository;
import com.yieldengine.repository.custom.AdminGovernanceRepositoryCustom;
import com.yieldengine.repository.custom.AdminGovernanceRepositoryCustomImpl;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

@Service
public class AdminGovernanceService {

    private final AdminGovernanceRepositoryCustom adminGovernanceRepository;
    private final TenantRepository tenantRepository;
    private final AuditLogService auditLogService;

    @Autowired(required = false)
    private MongoAuditLogStore mongoAuditLogStore;

    @Autowired
    public AdminGovernanceService(
            AdminGovernanceRepositoryCustom adminGovernanceRepository,
            TenantRepository tenantRepository,
            AuditLogService auditLogService
    ) {
        this.adminGovernanceRepository = adminGovernanceRepository;
        this.tenantRepository = tenantRepository;
        this.auditLogService = auditLogService;
    }

    public AdminGovernanceService(
            JdbcTemplate jdbcTemplate,
            TenantRepository tenantRepository,
            AuditLogService auditLogService
    ) {
        this(new AdminGovernanceRepositoryCustomImpl(jdbcTemplate), tenantRepository, auditLogService);
    }

    @Transactional(readOnly = true)
    public List<AdminTenantOverviewDto> listTenantOverviews() {
        return adminGovernanceRepository.listTenantOverviews();
    }

    @Transactional
    public AdminTenantOverviewDto updateTenantStatus(UUID tenantId, String requestedStatus, SessionPrincipal admin) {
        String normalized = requestedStatus == null ? "" : requestedStatus.trim().toUpperCase(Locale.ROOT);
        if (!"ACTIVE".equals(normalized) && !"SUSPEND".equals(normalized)) {
            throw new IllegalArgumentException("Tenant status must be ACTIVE or SUSPEND");
        }
        Tenant tenant = tenantRepository.findById(tenantId)
                .orElseThrow(() -> new ResourceNotFoundException("Tenant not found: " + tenantId));
        String previous = tenant.getStatus();
        tenant.setStatus(normalized);
        tenantRepository.save(tenant);

        auditLogService.record(
                admin.userId(),
                admin.primaryRoleCode(),
                tenantId,
                "TENANT_STATUS_CHANGED",
                "TENANT",
                tenantId.toString(),
                Map.of("oldStatus", previous, "newStatus", normalized, "code", tenant.getCode())
        );

        return listTenantOverviews().stream()
                .filter(t -> t.id().equals(tenantId))
                .findFirst()
                .orElseThrow(() -> new ResourceNotFoundException("Tenant not found after update: " + tenantId));
    }

    @Transactional(readOnly = true)
    public List<AdminVenueGroupDto> listVenueGroups(UUID tenantId) {
        return adminGovernanceRepository.listVenueGroups(tenantId);
    }

    @Transactional(readOnly = true)
    public List<AdminUserAccountDto> listUsers(String query, String statusFilter) {
        return adminGovernanceRepository.listUsers(query, statusFilter);
    }

    @Transactional(readOnly = true)
    public List<AdminUserAccountDto> listUsers(String query, String statusFilter, int page, int size) {
        if (page < 0 || size < 1 || size > 200) {
            throw new IllegalArgumentException("Account pagination requires page >= 0 and size between 1 and 200.");
        }
        try {
            return adminGovernanceRepository.listUsers(query, statusFilter, size, Math.multiplyExact(page, size));
        } catch (ArithmeticException overflow) {
            throw new IllegalArgumentException("Account page is outside the supported range.");
        }
    }

    @Transactional(readOnly = true)
    public AdminRbacMatrixResponse getRbacMatrix() {
        return adminGovernanceRepository.getRbacMatrix();
    }

    @Transactional(readOnly = true)
    public List<AdminCommissionRuleDto> listCommissionRules() {
        return adminGovernanceRepository.listCommissionRules();
    }

    @Transactional(readOnly = true)
    public List<AdminLedgerEntryDto> listLedgerEntries(UUID tenantId, int limit) {
        int safeLimit = Math.min(200, Math.max(10, limit));
        return adminGovernanceRepository.listLedgerEntries(tenantId, safeLimit);
    }

    @Transactional(readOnly = true)
    public List<AdminAuditLogDto> listAuditLogs(String action, UUID tenantId, int limit) {
        int safeLimit = Math.min(200, Math.max(10, limit));
        if (mongoAuditLogStore != null) {
            return mongoAuditLogStore.listAdminAuditLogs(action, tenantId, safeLimit);
        }
        return adminGovernanceRepository.listAuditLogs(action, tenantId, safeLimit);
    }
}
