package com.yieldengine.repository.custom;

import com.yieldengine.builder.AdminAndAnalyticsBuilder;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.admin.*;
import com.yieldengine.record.auth.RoleAssignmentDto;
import com.yieldengine.record.pagination.PageResponse;
import com.yieldengine.record.pagination.PageWindow;
import com.yieldengine.repository.pagination.AdminPageQueries;

import lombok.RequiredArgsConstructor;

import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;

@Repository
@RequiredArgsConstructor
public class AdminGovernanceRepositoryCustomImpl
        implements AdminGovernanceRepositoryCustom,
                com.yieldengine.repository.pagination.AdminUserPagePort {

    private final JdbcTemplate jdbcTemplate;

    @Override
    public List<AdminTenantOverviewDto> listTenantOverviews() {
        var query = AdminPageQueries.tenants(null, null);
        return jdbcTemplate.query(
                query.body() + " ORDER BY t.created_at ASC,t.id ASC",
                (rs, rowNum) -> AdminAndAnalyticsBuilder.tenantOverviewFromResultSet(rs));
    }

    @Override
    public List<AdminVenueGroupDto> listVenueGroups(UUID tenantId) {
        var query = AdminPageQueries.groups(tenantId, null, null);
        return jdbcTemplate.query(
                query.ordered(),
                (rs, rowNum) -> AdminAndAnalyticsBuilder.venueGroupFromResultSet(rs),
                query.arguments().toArray());
    }

    @Override
    public List<AdminUserAccountDto> listUsers(String query, String statusFilter) {
        return findUsers(query, statusFilter, null, null);
    }

    @Override
    public List<AdminUserAccountDto> listUsers(
            String query, String statusFilter, int limit, int offset) {
        return findUsers(query, statusFilter, limit, offset);
    }

    private List<AdminUserAccountDto> findUsers(
            String query, String statusFilter, Integer limit, Integer offset) {
        return findUsers(query, statusFilter, null, limit, offset);
    }

    private List<AdminUserAccountDto> findUsers(
            String query, String statusFilter, String role, Integer limit, Integer offset) {
        var filters = AdminPageQueries.users(query, statusFilter, role);
        String sql = filters.ordered();
        List<Object> params = new ArrayList<>(filters.arguments());
        if (limit != null) {
            sql += " LIMIT ? OFFSET ?";
            params.add(limit);
            params.add(offset);
        }
        Map<UUID, List<RoleAssignmentDto>> rolesByUser =
                loadActiveUserRoles("SELECT directory.id FROM (" + sql + ") directory", params);

        return jdbcTemplate.query(
                sql,
                (rs, rowNum) -> {
                    UUID userId = rs.getObject("id", UUID.class);
                    return new AdminUserAccountDto(
                            userId,
                            rs.getString("username"),
                            rs.getString("email"),
                            rs.getString("full_name"),
                            rs.getString("phone"),
                            rs.getString("status"),
                            rs.getShort("failed_login_attempts"),
                            toInstant(rs.getTimestamp("locked_until")),
                            toInstant(rs.getTimestamp("last_login_at")),
                            toInstant(rs.getTimestamp("created_at")),
                            toInstant(rs.getTimestamp("updated_at")),
                            toInstant(rs.getTimestamp("profile_updated_at")),
                            rs.getObject("created_by", UUID.class),
                            rs.getString("created_by_username"),
                            rs.getString("created_source"),
                            rs.getObject("updated_by", UUID.class),
                            rs.getString("updated_by_username"),
                            toInstant(rs.getTimestamp("deactivated_at")),
                            rs.getObject("deactivated_by", UUID.class),
                            rs.getString("deactivated_by_username"),
                            rolesByUser.getOrDefault(userId, List.of()));
                },
                params.toArray());
    }

    public PageResponse<AdminUserAccountDto> pageUsers(
            String query, String status, String role, PageWindow window) {
        var filters = AdminPageQueries.users(query, status, role);
        long count =
                jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) FROM (" + filters.body() + ") directory",
                        Long.class,
                        filters.arguments().toArray());
        var rows =
                window.offset() >= count
                        ? List.<AdminUserAccountDto>of()
                        : findUsers(
                                query,
                                status,
                                role,
                                window.size(),
                                Math.toIntExact(window.offset()));
        return PageResponse.of(rows, window, count);
    }

    @Override
    public Map<UUID, List<RoleAssignmentDto>> loadAllActiveUserRoles() {
        return loadActiveUserRoles("SELECT id FROM users", List.of());
    }

    private Map<UUID, List<RoleAssignmentDto>> loadActiveUserRoles(
            String selectedUsers, List<Object> params) {
        String sql =
                """
            SELECT ur.user_id, r.code AS role_code, ur.role_scope, ur.tenant_id
            FROM user_roles ur
            JOIN roles r ON r.id = ur.role_id
            WHERE ur.revoked_at IS NULL
              AND ur.user_id IN (%s)
            ORDER BY r.id ASC
            """
                        .formatted(selectedUsers);
        Map<UUID, List<RoleAssignmentDto>> map = new HashMap<>();
        jdbcTemplate.query(
                sql,
                (rs) -> {
                    UUID userId = rs.getObject("user_id", UUID.class);
                    map.computeIfAbsent(userId, k -> new ArrayList<>())
                            .add(
                                    new RoleAssignmentDto(
                                            rs.getString("role_code"),
                                            rs.getString("role_scope"),
                                            rs.getObject("tenant_id", UUID.class)));
                },
                params.toArray());
        return map;
    }

    @Override
    public AdminRbacMatrixResponse getRbacMatrix() {
        List<AdminPermissionDto> permissions =
                jdbcTemplate.query(
                        "SELECT code, description FROM permissions ORDER BY code ASC",
                        (rs, rowNum) ->
                                new AdminPermissionDto(
                                        rs.getString("code"), rs.getString("description")));

        String roleSql =
                """
            SELECT
                r.id,
                r.code,
                r.name,
                r.scope,
                (SELECT COUNT(DISTINCT ur.user_id) FROM user_roles ur WHERE ur.role_id = r.id AND ur.revoked_at IS NULL) AS user_count
            FROM roles r
            ORDER BY r.id ASC
            """;

        Map<Short, List<String>> permsByRole = new HashMap<>();
        jdbcTemplate.query(
                """
            SELECT rp.role_id, p.code
            FROM role_permissions rp
            JOIN permissions p ON p.id = rp.permission_id
            ORDER BY p.code ASC
            """,
                (rs) -> {
                    short roleId = rs.getShort("role_id");
                    permsByRole
                            .computeIfAbsent(roleId, k -> new ArrayList<>())
                            .add(rs.getString("code"));
                });

        List<AdminRoleSummaryDto> roles =
                jdbcTemplate.query(
                        roleSql,
                        (rs, rowNum) -> {
                            short id = rs.getShort("id");
                            return new AdminRoleSummaryDto(
                                    id,
                                    rs.getString("code"),
                                    rs.getString("name"),
                                    rs.getString("scope"),
                                    rs.getLong("user_count"),
                                    permsByRole.getOrDefault(id, List.of()));
                        });

        return new AdminRbacMatrixResponse(permissions, roles);
    }

    @Override
    public List<AdminCommissionRuleDto> listCommissionRules() {
        String sql =
                """
            SELECT
                cr.id,
                cr.tenant_id,
                COALESCE(t.name, ?) AS tenant_name,
                cr.sport_type_id,
                COALESCE(st.name, ?) AS sport_name,
                cr.rate_percent,
                cr.commission_basis,
                cr.applies_to_forfeit,
                cr.effective_period::text AS effective_period,
                cr.status,
                cr.created_at
            FROM commission_rules cr
            LEFT JOIN tenants t ON t.id = cr.tenant_id
            LEFT JOIN sport_types st ON st.id = cr.sport_type_id
            ORDER BY cr.created_at DESC
            """;

        return jdbcTemplate.query(
                sql,
                (rs, rowNum) -> {
                    short rawSportId = rs.getShort("sport_type_id");
                    Short sportTypeId = rs.wasNull() ? null : rawSportId;
                    BigDecimal rate = rs.getBigDecimal("rate_percent");
                    return new AdminCommissionRuleDto(
                            rs.getObject("id", UUID.class),
                            rs.getObject("tenant_id", UUID.class),
                            rs.getString("tenant_name"),
                            sportTypeId,
                            rs.getString("sport_name"),
                            rate,
                            rs.getString("commission_basis"),
                            rs.getBoolean("applies_to_forfeit"),
                            rs.getString("effective_period"),
                            rs.getString("status"),
                            toInstant(rs.getTimestamp("created_at")));
                },
                Messages.get("common.platform_default"),
                Messages.get("common.all_sports"));
    }

    @Override
    public List<AdminLedgerEntryDto> listLedgerEntries(UUID tenantId, int limit) {
        var query = AdminPageQueries.ledger(tenantId);
        List<Object> args = new ArrayList<>(query.arguments());
        args.add(limit);
        return jdbcTemplate.query(
                query.ordered() + " LIMIT ?",
                AdminGovernanceRepositoryCustomImpl::ledger,
                args.toArray());
    }

    public static AdminLedgerEntryDto ledger(java.sql.ResultSet rs, int row)
            throws java.sql.SQLException {
        return new AdminLedgerEntryDto(
                rs.getObject("entry_id", UUID.class),
                rs.getObject("journal_id", UUID.class),
                rs.getObject("tenant_id", UUID.class),
                rs.getString("tenant_name"),
                rs.getObject("reservation_id", UUID.class),
                rs.getString("account_code"),
                rs.getString("entry_type"),
                rs.getString("direction"),
                rs.getLong("amount"),
                rs.getString("currency"),
                toInstant(rs.getTimestamp("occurred_at")));
    }

    @Override
    public List<AdminAuditLogDto> listAuditLogs(String action, UUID tenantId, int limit) {
        var query = AdminPageQueries.audit(tenantId, action);
        List<Object> args = new ArrayList<>(query.arguments());
        args.add(limit);
        return jdbcTemplate.query(
                query.ordered() + " LIMIT ?",
                AdminGovernanceRepositoryCustomImpl::audit,
                args.toArray());
    }

    public static AdminAuditLogDto audit(java.sql.ResultSet rs, int row)
            throws java.sql.SQLException {
        return new AdminAuditLogDto(
                rs.getObject("audit_id", UUID.class),
                rs.getObject("actor_user_id", UUID.class),
                rs.getString("actor_username"),
                rs.getString("actor_role"),
                rs.getObject("tenant_id", UUID.class),
                rs.getString("tenant_name"),
                rs.getString("action"),
                rs.getString("entity_type"),
                rs.getString("entity_id"),
                rs.getString("details_json"),
                toInstant(rs.getTimestamp("created_at")));
    }

    private static Instant toInstant(Timestamp ts) {
        return ts != null ? ts.toInstant() : null;
    }
}
