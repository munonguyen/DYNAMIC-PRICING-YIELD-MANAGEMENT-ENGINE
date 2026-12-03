package com.yieldengine.repository.custom;

import com.yieldengine.builder.TicketAndCheckInBuilder;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.ops.CheckInHistoryItem;
import com.yieldengine.utils.CommonTextAndPageUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class CheckInRepositoryCustomImpl implements CheckInRepositoryCustom {

    private static final String BASE_HISTORY_SELECT = """
            SELECT ci.id AS checkin_id, ci.reservation_id, ci.method, ci.qr_jti, ci.scanned_at,
                   r.group_id, rg.name AS group_name, rg.checkin_mode AS group_checkin_mode,
                   u.unit_number, r.slot_start,
                   COALESCE(NULLIF(BTRIM(b.contact_name), ''),
                       NULLIF(BTRIM(CONCAT_WS(' ', customer.first_name, customer.last_name)), ''),
                       :defaultCustomerName) AS customer_name,
                   COALESCE(b.contact_phone, customer.phone, '') AS customer_phone,
                   COALESCE(NULLIF(BTRIM(CONCAT_WS(' ', verifier.first_name, verifier.last_name)), ''),
                       verifier.username, :defaultStaffName) AS scanned_by_name
            FROM check_ins ci
            JOIN reservations r ON r.id = ci.reservation_id AND r.slot_start = ci.slot_start
            JOIN resource_groups rg ON rg.id = r.group_id
            JOIN units u ON u.id = r.unit_id
            LEFT JOIN bookings b ON b.id = r.booking_id AND b.tenant_id = r.tenant_id
            LEFT JOIN users customer ON customer.id = COALESCE(r.user_id, b.user_id)
            LEFT JOIN users verifier ON verifier.id = ci.scanned_by
            WHERE ci.tenant_id = :tenantId
            """;

    private static final String HISTORY_ALL_METHODS_SQL =
            BASE_HISTORY_SELECT + " ORDER BY ci.scanned_at DESC LIMIT :limit ";

    private static final String HISTORY_BY_METHOD_SQL =
            BASE_HISTORY_SELECT + " AND ci.method = :method ORDER BY ci.scanned_at DESC LIMIT :limit ";

    private final NamedParameterJdbcTemplate jdbc;

    @Override
    public List<CheckInHistoryItem> findCheckInHistory(UUID tenantId, String method, int limit) {
        int safeLimit = Math.max(1, Math.min(limit, 100));
        String normalizedMethod = CommonTextAndPageUtils.normalizeOptionalUpperCode(method);
        boolean filterByMethod = normalizedMethod != null && !"ALL".equals(normalizedMethod);

        var params = new MapSqlParameterSource()
                .addValue("tenantId", tenantId)
                .addValue("limit", safeLimit)
                .addValue("defaultCustomerName", Messages.get("common.guest_customer"))
                .addValue("defaultStaffName", Messages.get("common.counter_staff"));
        String sql = HISTORY_ALL_METHODS_SQL;
        if (filterByMethod) {
            params.addValue("method", normalizedMethod);
            sql = HISTORY_BY_METHOD_SQL;
        }

        return jdbc.query(sql, params, (rs, i) -> TicketAndCheckInBuilder.checkInHistoryFromResultSet(rs));
    }
}

