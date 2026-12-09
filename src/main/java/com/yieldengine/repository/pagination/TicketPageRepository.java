package com.yieldengine.repository.pagination;

import com.yieldengine.record.pagination.*;
import com.yieldengine.repository.custom.ReservationRepositoryCustom.CustomerTicketRow;

import lombok.RequiredArgsConstructor;

import org.springframework.jdbc.core.namedparam.*;
import org.springframework.stereotype.Repository;

import java.sql.*;
import java.util.*;

@Repository
@RequiredArgsConstructor
public class TicketPageRepository {
    private final NamedParameterJdbcTemplate jdbc;

    public PageResponse<CustomerTicketRow> tickets(
            UUID userId, boolean history, String status, String q, PageWindow window) {
        String filter = "";
        var params =
                new MapSqlParameterSource("userId", userId)
                        .addValue("size", window.size())
                        .addValue("offset", window.offset());
        if (history)
            filter +=
                    """
                AND (r.status IN ('CONFIRMED','COMPLETED','CANCELLED') OR EXISTS (
                    SELECT 1 FROM payments p WHERE p.booking_id=r.booking_id AND p.payment_type<>'REFUND'))
                """;
        String normalized = PageFilters.normalizeStatus(status);
        if (normalized != null) {
            filter += " AND r.status=:status";
            params.addValue("status", normalized);
        }
        if (q != null && !q.isBlank()) {
            if (q.strip().length() > 200)
                throw new IllegalArgumentException("Search text must not exceed 200 characters");
            String value =
                    "%"
                            + q.strip()
                                    .replace("\\", "\\\\")
                                    .replace("%", "\\%")
                                    .replace("_", "\\_")
                            + "%";
            params.addValue("q", value);
            filter +=
                    """
                    AND (r.id::text ILIKE :q OR EXISTS (SELECT 1 FROM resource_groups g JOIN tenants t ON t.id=g.tenant_id
                        WHERE g.id=r.group_id AND (g.name ILIKE :q OR t.name ILIKE :q)))
                    """;
        }
        long total =
                jdbc.queryForObject(
                        "SELECT COUNT(*) FROM reservations r WHERE r.user_id=:userId " + filter,
                        params,
                        Long.class);
        if (window.offset() >= total) return PageResponse.of(List.of(), window, total);
        return PageResponse.of(
                jdbc.query(buildTicketQuery(filter), params, (rs, row) -> mapRow(rs)),
                window,
                total);
    }

    private static String buildTicketQuery(String extraFilterClause) {
        return """
                WITH reservation_page AS (
                    SELECT r.id, r.tenant_id, r.group_id, r.unit_id, r.booking_id, r.slot_start,
                           r.slot_end, COALESCE(r.duration_slots, 1) AS duration_slots,
                           r.status, r.locked_price, r.deposit_amount, r.qr_jti, r.pin_consumed_at
                    FROM reservations r
                    WHERE r.user_id = :userId
                    """
                + extraFilterClause
                + """
                    ORDER BY r.slot_start DESC, r.id DESC
                    LIMIT :size OFFSET :offset
                )
                SELECT r.*, b.contact_email, COALESCE(b.need_vat_invoice, false) AS need_vat_invoice,
                       COALESCE(vi.invoice_number, '') AS vat_invoice_number,
                       u.unit_number, g.name AS group_name, t.name AS venue_name,
                       t.address AS venue_address, g.slot_minutes, g.noshow_grace_minutes,
                       COALESCE(NULLIF(BTRIM(g.checkin_mode), ''), t.checkin_mode, 'QR_STAFF') AS checkin_mode,
                       amounts.paid + COALESCE(cash.amount,0) AS paid, amounts.escrow, attempt.provider, attempt.provider_ref,
                       CASE WHEN attempt.status = 'SUCCESS' THEN attempt.gateway_verified_at END AS paid_at
                FROM reservation_page r
                LEFT JOIN counter_rental_receipts cash ON cash.reservation_id=r.id
                LEFT JOIN bookings b ON b.id = r.booking_id
                LEFT JOIN vat_invoices vi ON vi.booking_id = r.booking_id AND vi.status = 'ISSUED'
                LEFT JOIN units u ON u.id = r.unit_id
                LEFT JOIN resource_groups g ON g.id = r.group_id
                LEFT JOIN tenants t ON t.id = g.tenant_id
                LEFT JOIN LATERAL (
                    SELECT COALESCE(SUM(p.amount) FILTER (
                               WHERE p.payment_type <> 'REFUND'
                                   AND (p.gateway_verified_at IS NOT NULL OR p.payment_type = 'BALANCE')
                           ), 0) AS paid,
                           COALESCE(SUM(p.amount) FILTER (
                               WHERE p.payment_type IN ('DEPOSIT', 'FULL_SETTLEMENT', 'BALANCE')
                                   AND p.gateway_verified_at IS NOT NULL
                           ), 0) AS escrow
                    FROM payments p
                    WHERE p.booking_id = r.booking_id AND p.status = 'SUCCESS'
                ) amounts ON true
                LEFT JOIN LATERAL (
                    SELECT p.provider, p.provider_ref, p.status, p.gateway_verified_at
                    FROM payments p
                    WHERE p.booking_id = r.booking_id AND p.payment_type <> 'REFUND'
                    ORDER BY (p.status = 'SUCCESS' AND p.gateway_verified_at IS NOT NULL) DESC,
                             p.created_at DESC, p.id DESC
                    LIMIT 1
                ) attempt ON true
                ORDER BY r.slot_start DESC, r.id DESC
                """;
    }

    private static CustomerTicketRow mapRow(ResultSet row) throws SQLException {
        Timestamp startTs = row.getTimestamp("slot_start");
        Timestamp endTs = row.getTimestamp("slot_end");
        Timestamp pinConsumedTs = row.getTimestamp("pin_consumed_at");
        Timestamp paidTs = row.getTimestamp("paid_at");
        return new CustomerTicketRow(
                row.getObject("id", UUID.class),
                row.getObject("tenant_id", UUID.class),
                row.getObject("qr_jti", UUID.class),
                startTs != null ? startTs.toInstant() : null,
                endTs != null ? endTs.toInstant() : null,
                row.getObject("duration_slots", Integer.class) == null
                        ? 1
                        : Math.max(1, row.getInt("duration_slots")),
                row.getObject("slot_minutes", Integer.class) == null
                        ? 60
                        : row.getInt("slot_minutes"),
                row.getObject("noshow_grace_minutes", Integer.class) == null
                        ? 15
                        : row.getInt("noshow_grace_minutes"),
                row.getLong("locked_price"),
                row.getLong("deposit_amount"),
                row.getLong("paid"),
                row.getLong("escrow"),
                row.getString("status"),
                row.getString("checkin_mode"),
                pinConsumedTs != null ? pinConsumedTs.toInstant() : null,
                row.getString("venue_name"),
                row.getString("venue_address"),
                row.getString("group_name"),
                row.getString("unit_number"),
                row.getString("contact_email"),
                row.getString("provider"),
                row.getString("provider_ref"),
                paidTs != null ? paidTs.toInstant() : null,
                row.getBoolean("need_vat_invoice"),
                row.getString("vat_invoice_number"));
    }
}
