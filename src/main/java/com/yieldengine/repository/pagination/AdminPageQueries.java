package com.yieldengine.repository.pagination;

import com.yieldengine.i18n.Messages;

import java.util.ArrayList;
import java.util.UUID;

/**
 * Shared read relations; page filtering occurs before LIMIT and uses server-authored predicates.
 */
public final class AdminPageQueries {
    private AdminPageQueries() {}

    private static final String TENANTS =
            """
WITH group_stats AS (
                SELECT tenant_id,
                       COUNT(*) AS group_count,
                       COUNT(*) FILTER (WHERE publish_status = 'PUBLISHED') AS published_count
                FROM resource_groups
                GROUP BY tenant_id
            ), unit_stats AS (
                SELECT tenant_id, COUNT(*) FILTER (WHERE status = 'ACTIVE') AS unit_count
                FROM units
                GROUP BY tenant_id
            ), res_stats AS (
                SELECT tenant_id,
                       COUNT(*) FILTER (WHERE status NOT IN ('CANCELLED', 'EXPIRED')) AS reservation_count,
                       COALESCE(SUM(locked_price) FILTER (WHERE status IN ('CONFIRMED', 'COMPLETED') AND COALESCE(pricing_audit->>'source', '') <> 'SEED_V10'), 0) AS gross_revenue
                FROM reservations
                GROUP BY tenant_id
            )
            SELECT
                t.id,
                t.code,
                t.name,
                COALESCE(t.address, '') AS address,
                COALESCE(t.phone, '') AS phone,
                t.checkin_mode,
                t.is_staff_chat_enabled,
                t.status,
                t.created_at,
                COALESCE(gs.group_count, 0) AS group_count,
                COALESCE(gs.published_count, 0) AS published_count,
                COALESCE(us.unit_count, 0) AS unit_count,
                COALESCE(rs.reservation_count, 0) AS reservation_count,
                COALESCE(rs.gross_revenue, 0) AS gross_revenue,
                COALESCE((
                    SELECT cr.rate_percent
                    FROM commission_rules cr
                    WHERE cr.status = 'ACTIVE'
                      AND (cr.tenant_id = t.id OR cr.tenant_id IS NULL)
                      AND cr.effective_period @> NOW()
                    ORDER BY (cr.tenant_id IS NOT NULL) DESC, cr.created_at DESC
                    LIMIT 1
                ), 10.00) AS commission_rate
            FROM tenants t
            LEFT JOIN group_stats gs ON gs.tenant_id = t.id
            LEFT JOIN unit_stats us ON us.tenant_id = t.id
            LEFT JOIN res_stats rs ON rs.tenant_id = t.id
 WHERE 1=1
            """;
    private static final String GROUPS =
            """
WITH unit_counts AS (
                SELECT group_id, COUNT(*) FILTER (WHERE status = 'ACTIVE') AS unit_count
                FROM units

                GROUP BY group_id
            ), res_counts AS (
                SELECT group_id, COUNT(*) FILTER (WHERE status NOT IN ('CANCELLED', 'EXPIRED')) AS reservation_count
                FROM reservations

                GROUP BY group_id
            )
            SELECT
                rg.id AS group_id,
                rg.tenant_id,
                t.name AS tenant_name,
                rg.code,
                rg.name,
                COALESCE(st.code, 'OTHER') AS sport_code,
                COALESCE(st.name, ?) AS sport_name,
                rg.base_price,
                rg.min_price,
                rg.max_price,
                rg.deposit_percent,
                rg.slot_minutes,
                rg.publish_status,
                COALESCE(uc.unit_count, 0) AS unit_count,
                COALESCE(rc.reservation_count, 0) AS reservation_count
            FROM resource_groups rg
            JOIN tenants t ON t.id = rg.tenant_id
            LEFT JOIN sport_types st ON st.id = rg.sport_type_id
            LEFT JOIN unit_counts uc ON uc.group_id = rg.id
            LEFT JOIN res_counts rc ON rc.group_id = rg.id
 WHERE 1=1
            """;
    private static final String LEDGER =
            """
SELECT
                le.id AS entry_id,
                le.journal_id,
                le.tenant_id,
                COALESCE(t.name, ?) AS tenant_name,
                le.reservation_id,
                le.account_code,
                le.entry_type,
                le.direction,
                le.amount,
                le.currency,
                le.occurred_at
            FROM ledger_entries le
            LEFT JOIN tenants t ON t.id = le.tenant_id
 WHERE 1=1
            """;
    private static final String AUDIT =
            """
SELECT
                a.id AS audit_id,
                a.actor_user_id,
                COALESCE(u.username, 'system') AS actor_username,
                COALESCE(a.actor_role, 'SYSTEM') AS actor_role,
                a.tenant_id,
                COALESCE(t.name, ?) AS tenant_name,
                a.action,
                a.entity_type,
                a.entity_id,
                a.details::text AS details_json,
                a.created_at
            FROM audit_logs a
            LEFT JOIN users u ON u.id = a.actor_user_id
            LEFT JOIN tenants t ON t.id = a.tenant_id
            WHERE 1=1
            """;

    public static PageSql tenants(String q, String status) {
        return new PageFilters()
                .status("t.status", status)
                .search(q, "t.name", "t.code", "t.address")
                .apply(TENANTS, "t.created_at DESC, t.id DESC");
    }

    public static PageSql groups(UUID tenant, String q, String status) {
        return withLeadingArgument(
                new PageFilters()
                        .equal("rg.tenant_id", tenant)
                        .status("rg.publish_status", status)
                        .search(q, "rg.name", "rg.code", "t.name")
                        .apply(GROUPS, "t.name ASC, rg.name ASC, rg.id ASC"),
                Messages.get("common.other_sport"));
    }

    public static PageSql ledger(UUID tenant) {
        return ledger(tenant, null, null, null);
    }

    public static PageSql ledger(UUID tenant, String accountCode, String direction, String q) {
        return withLeadingArgument(
                new PageFilters()
                        .equal("le.tenant_id", tenant)
                        .status("le.account_code", accountCode)
                        .status("le.direction", direction)
                        .search(
                                q,
                                "le.id::text",
                                "le.journal_id::text",
                                "le.reservation_id::text",
                                "le.account_code",
                                "le.entry_type",
                                "t.name")
                        .apply(LEDGER, "le.occurred_at DESC, le.id DESC"),
                "Platform");
    }

    public static PageSql audit(UUID tenant, String action) {
        return audit(tenant, action, null);
    }

    public static PageSql audit(UUID tenant, String action, String q) {
        String normalized = PageFilters.normalizeStatus(action);
        return withLeadingArgument(
                new PageFilters()
                        .equal("a.tenant_id", tenant)
                        .equal("a.action", normalized)
                        .search(
                                q,
                                "a.action",
                                "a.entity_type",
                                "a.entity_id",
                                "u.username::text",
                                "a.actor_role",
                                "a.details::text")
                        .apply(AUDIT, "a.created_at DESC, a.id DESC"),
                Messages.get("common.platform_tenant"));
    }

    private static PageSql withLeadingArgument(PageSql query, Object value) {
        var args = new ArrayList<Object>();
        args.add(value);
        args.addAll(query.arguments());
        return new PageSql(query.body(), query.orderBy(), args);
    }

    public static PageSql users(String q, String status) {
        return users(q, status, null);
    }

    public static PageSql users(String q, String status, String role) {
        var filters = new PageFilters();
        String code = PageFilters.normalizeStatus(role);
        if (code != null)
            filters.predicate(
                    "EXISTS (SELECT 1 FROM user_roles ur JOIN roles r ON r.id=ur.role_id WHERE"
                            + " ur.user_id=u.id AND ur.revoked_at IS NULL AND r.code=?)",
                    code);
        return filters.status("u.status", status)
                .search(q, "u.username", "u.email", "u.first_name", "u.last_name")
                .apply(
                        """
                    SELECT u.id,u.username,u.email,TRIM(CONCAT(u.first_name,' ',u.last_name)) AS full_name,
                           COALESCE(u.phone,'') AS phone,u.status,u.failed_login_attempts,
                           u.locked_until,u.last_login_at,u.created_at,u.updated_at,
                           u.profile_updated_at,u.created_by,cb.username AS created_by_username,
                           u.created_source,u.updated_by,ub.username AS updated_by_username,
                           u.deactivated_at,u.deactivated_by,db.username AS deactivated_by_username
                    FROM users u
                    LEFT JOIN users cb ON cb.id = u.created_by
                    LEFT JOIN users ub ON ub.id = u.updated_by
                    LEFT JOIN users db ON db.id = u.deactivated_by
                    WHERE 1=1
                    """,
                        "u.created_at DESC, u.id DESC");
    }
}
