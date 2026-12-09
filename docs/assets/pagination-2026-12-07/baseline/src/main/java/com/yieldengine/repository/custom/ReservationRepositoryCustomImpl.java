package com.yieldengine.repository.custom;

import com.yieldengine.enums.ReservationStatus;
import com.yieldengine.record.ops.CustomerScheduleResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class ReservationRepositoryCustomImpl implements ReservationRepositoryCustom {

    private static final String SINGLE_RESERVATION_TICKETS_SQL = buildTicketQuery(
            "AND r.id = :reservationId"
    );

    private static final String ALL_RESERVATION_TICKETS_SQL = buildTicketQuery("");

    private static final String HISTORY_ONLY_TICKETS_SQL = buildTicketQuery("""
            AND (r.status IN ('CONFIRMED', 'COMPLETED', 'CANCELLED') OR EXISTS (
                SELECT 1 FROM payments p
                WHERE p.booking_id = r.booking_id AND p.payment_type <> 'REFUND'
            ))
            """);

    private final NamedParameterJdbcTemplate jdbc;

    @Override
    public void acquireIdempotencyAdvisoryLock(UUID tenantId, String idempotencyKey) {
        jdbc.query(
                "SELECT pg_advisory_xact_lock(hashtextextended(:lockKey, 0))",
                new MapSqlParameterSource("lockKey", tenantId + ":" + idempotencyKey),
                rs -> null
        );
    }

    @Override
    public List<CustomerScheduleResponse.Booking> findCustomerWeekSchedule(
            UUID customerId,
            Instant weekStart,
            Instant weekEnd
    ) {
        var params = new MapSqlParameterSource()
                .addValue("customerId", customerId)
                .addValue("weekStart", Timestamp.from(weekStart))
                .addValue("weekEnd", Timestamp.from(weekEnd));
        return jdbc.query("""
                SELECT r.id, r.slot_start, LEAST(r.hold_expires_at, r.slot_start) AS hold_until,
                       t.name AS venue_name, t.address AS venue_address,
                       g.name AS group_name, u.unit_number,
                       CASE WHEN COALESCE(r.duration_slots, 1) > 1
                            THEN COALESCE(r.slot_end, r.slot_start + make_interval(mins => g.slot_minutes * r.duration_slots))
                            ELSE COALESCE(s.slot_end, r.slot_end, r.slot_start + make_interval(mins => g.slot_minutes))
                       END AS slot_end,
                       CASE WHEN r.status = 'HELD' AND LEAST(r.hold_expires_at, r.slot_start) <= CURRENT_TIMESTAMP
                            THEN 'EXPIRED' ELSE r.status END AS effective_status
                FROM reservations r
                JOIN resource_groups g ON g.id = r.group_id
                JOIN tenants t ON t.id = r.tenant_id
                JOIN units u ON u.id = r.unit_id
                LEFT JOIN time_slots s ON s.group_id = r.group_id AND s.slot_start = r.slot_start
                WHERE r.user_id = :customerId AND r.slot_start >= :weekStart AND r.slot_start < :weekEnd
                ORDER BY r.slot_start, r.id
                """, params, (row, index) -> {
            var status = ReservationStatus.valueOf(row.getString("effective_status"));
            return new CustomerScheduleResponse.Booking(
                    row.getObject("id", UUID.class),
                    row.getString("venue_name"),
                    row.getString("venue_address"),
                    row.getString("group_name"),
                    row.getString("unit_number"),
                    row.getTimestamp("slot_start").toInstant(),
                    row.getTimestamp("slot_end").toInstant(),
                    status,
                    status == ReservationStatus.HELD ? row.getTimestamp("hold_until").toInstant() : null
            );
        });
    }

    @Override
    public List<CustomerTicketRow> findCustomerTicketRows(
            UUID userId,
            UUID reservationId,
            boolean historyOnly,
            long offset,
            int size
    ) {
        var params = new MapSqlParameterSource()
                .addValue("userId", userId)
                .addValue("offset", offset)
                .addValue("size", size);

        String sql;
        if (reservationId != null) {
            params.addValue("reservationId", reservationId);
            sql = SINGLE_RESERVATION_TICKETS_SQL;
        } else {
            sql = historyOnly ? HISTORY_ONLY_TICKETS_SQL : ALL_RESERVATION_TICKETS_SQL;
        }
        return jdbc.query(sql, params, (rs, idx) -> mapRow(rs));
    }

    private static String buildTicketQuery(String extraFilterClause) {
        return """
                WITH reservation_page AS (
                    SELECT r.id, r.tenant_id, r.group_id, r.unit_id, r.booking_id, r.slot_start,
                           r.slot_end, COALESCE(r.duration_slots, 1) AS duration_slots,
                           r.status, r.locked_price, r.deposit_amount, r.qr_jti, r.pin_consumed_at
                    FROM reservations r
                    WHERE r.user_id = :userId
                    """ + extraFilterClause + """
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
                row.getObject("duration_slots", Integer.class) == null ? 1 : Math.max(1, row.getInt("duration_slots")),
                row.getObject("slot_minutes", Integer.class) == null ? 60 : row.getInt("slot_minutes"),
                row.getObject("noshow_grace_minutes", Integer.class) == null ? 15 : row.getInt("noshow_grace_minutes"),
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
                row.getString("vat_invoice_number")
        );
    }
}

