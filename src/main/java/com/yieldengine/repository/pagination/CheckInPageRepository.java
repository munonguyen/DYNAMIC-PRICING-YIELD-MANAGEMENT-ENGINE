package com.yieldengine.repository.pagination;

import com.yieldengine.builder.TicketAndCheckInBuilder;
import com.yieldengine.record.ops.CheckInHistoryItem;
import com.yieldengine.record.pagination.*;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Repository;

import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class CheckInPageRepository {
    private final JdbcPageReader pages;
    private static final String SELECT =
            """

            SELECT ci.id AS checkin_id, ci.reservation_id, ci.method, ci.qr_jti, ci.scanned_at,
                   r.group_id, rg.name AS group_name, rg.checkin_mode AS group_checkin_mode,
                   u.unit_number, r.slot_start,
                   COALESCE(NULLIF(BTRIM(b.contact_name), ''),
                       NULLIF(BTRIM(CONCAT_WS(' ', customer.first_name, customer.last_name)), ''),
                       'Guest') AS customer_name,
                   COALESCE(b.contact_phone, customer.phone, '') AS customer_phone,
                   COALESCE(NULLIF(BTRIM(CONCAT_WS(' ', verifier.first_name, verifier.last_name)), ''),
                       verifier.username, 'Staff') AS scanned_by_name
            FROM check_ins ci
            JOIN reservations r ON r.id = ci.reservation_id AND r.slot_start = ci.slot_start
            JOIN resource_groups rg ON rg.id = r.group_id
            JOIN units u ON u.id = r.unit_id
            LEFT JOIN bookings b ON b.id = r.booking_id AND b.tenant_id = r.tenant_id
            LEFT JOIN users customer ON customer.id = COALESCE(r.user_id, b.user_id)
            LEFT JOIN users verifier ON verifier.id = ci.scanned_by
            WHERE 1=1

            """;

    public PageResponse<CheckInHistoryItem> history(
            UUID tenantId, String method, UUID groupId, PageWindow window) {
        var query =
                new PageFilters()
                        .equal("ci.tenant_id", tenantId)
                        .status("ci.method", method)
                        .equal("r.group_id", groupId)
                        .apply(SELECT, "ci.scanned_at DESC, ci.id DESC");
        return pages.read(
                query,
                window,
                (rs, row) -> TicketAndCheckInBuilder.checkInHistoryFromResultSet(rs));
    }
}
