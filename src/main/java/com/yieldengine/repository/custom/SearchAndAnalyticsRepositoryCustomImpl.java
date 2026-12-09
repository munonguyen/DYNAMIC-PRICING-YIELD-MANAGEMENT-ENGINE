package com.yieldengine.repository.custom;

import com.yieldengine.repository.pagination.PageFilters;
import com.yieldengine.record.pagination.PageWindow;
import com.yieldengine.record.pagination.PageResponse;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.analytics.CourtSearchResultDto;
import com.yieldengine.record.analytics.IndexDoc;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;

@Repository
@RequiredArgsConstructor
public class SearchAndAnalyticsRepositoryCustomImpl implements SearchAndAnalyticsRepositoryCustom {

    private final JdbcTemplate jdbcTemplate;

    @Override
    public List<AnalyticsReservationRow> findAnalyticsReservations(TimestampRange range, UUID tenantId) {
        List<Object> params = new ArrayList<>(List.of(Timestamp.from(range.from()), Timestamp.from(range.until())));
        String tenantClause = tenantId != null ? " AND r.tenant_id = ? " : "";
        if (tenantId != null) {
            params.add(tenantId);
        }

        String sql = """
            SELECT
                r.id, r.slot_start, r.tenant_id, r.group_id, r.status,
                r.locked_price,
                COALESCE(p.provider, '—') AS payment_provider,
                CASE WHEN COALESCE(bt.total_price, 0) > 0
                    THEN round(COALESCE(p.amount, 0)::numeric * r.locked_price / bt.total_price)::bigint
                    ELSE 0 END AS paid_amount,
                st.name AS sport_name
            FROM reservations r
            JOIN resource_groups rg ON r.group_id = rg.id
            JOIN sport_types st ON rg.sport_type_id = st.id
            LEFT JOIN LATERAL (
                SELECT (array_agg(provider ORDER BY gateway_verified_at DESC))[1] AS provider, sum(amount) AS amount
                FROM payments WHERE booking_id = r.booking_id AND status = 'SUCCESS'
                    AND gateway_verified_at IS NOT NULL AND payment_type IN ('DEPOSIT', 'FULL_SETTLEMENT', 'BALANCE')
            ) p ON true
            LEFT JOIN LATERAL (SELECT SUM(all_res.locked_price) AS total_price
                FROM reservations all_res WHERE all_res.booking_id = r.booking_id) bt ON true
            WHERE r.slot_start >= ? AND r.slot_start < ?
                AND r.status IN ('CONFIRMED', 'COMPLETED')
                AND COALESCE(r.pricing_audit->>'source', '') <> 'SEED_V10'
            """ + tenantClause;

        List<Map<String, Object>> rows = jdbcTemplate.queryForList(sql, params.toArray());
        List<AnalyticsReservationRow> result = new ArrayList<>(rows.size());
        for (Map<String, Object> row : rows) {
            result.add(new AnalyticsReservationRow(
                    String.valueOf(row.get("status")),
                    ((Number) row.get("locked_price")).longValue(),
                    ((Number) row.get("paid_amount")).longValue(),
                    ((Timestamp) row.get("slot_start")).toInstant(),
                    (UUID) row.get("group_id"),
                    String.valueOf(row.get("payment_provider")),
                    String.valueOf(row.get("sport_name"))
            ));
        }
        return result;
    }

    @Override
    public List<SlotCapacityRow> findSlotCapacities(TimestampRange range, UUID tenantId) {
        List<Object> params = new ArrayList<>(List.of(Timestamp.from(range.from()), Timestamp.from(range.until())));
        if (tenantId != null) {
            params.add(tenantId);
        }

        String capacitySql = """
            SELECT si.group_id, (si.slot_start AT TIME ZONE 'Asia/Ho_Chi_Minh')::date AS day,
                   extract(hour FROM si.slot_start AT TIME ZONE 'Asia/Ho_Chi_Minh') AS hour,
                   sum(si.total_capacity) AS capacity, sum(coalesce(usage.count, 0)) AS booked
            FROM slot_inventory si
            JOIN resource_groups rg ON rg.id = si.group_id
            LEFT JOIN time_slots ts ON ts.group_id = si.group_id AND ts.slot_start = si.slot_start
            LEFT JOIN LATERAL (
                SELECT count(*) AS count FROM reservations r
                WHERE r.group_id = si.group_id AND r.tenant_id = si.tenant_id
                    AND r.slot_start < COALESCE(ts.slot_end, si.slot_start + make_interval(mins => GREATEST(15, rg.slot_minutes)))
                    AND COALESCE(r.slot_end, r.slot_start + make_interval(mins => GREATEST(15, rg.slot_minutes) * GREATEST(1, COALESCE(r.duration_slots, 1)))) > si.slot_start
                    AND r.status IN ('CONFIRMED', 'COMPLETED')
                    AND COALESCE(r.pricing_audit->>'source', '') <> 'SEED_V10'
            ) usage ON true
            WHERE si.slot_start >= ? AND si.slot_start < ?
            """ + (tenantId == null ? "" : " AND si.tenant_id = ? ") + " GROUP BY 1, 2, 3";

        List<SlotCapacityRow> result = new ArrayList<>();
        jdbcTemplate.query(capacitySql, rs -> {
            result.add(new SlotCapacityRow(
                    rs.getObject("group_id", UUID.class),
                    rs.getObject("day", LocalDate.class),
                    rs.getInt("hour"),
                    rs.getLong("capacity"),
                    rs.getLong("booked")
            ));
        }, params.toArray());
        return result;
    }

    @Override
    public Map<String, Long> findLedgerBalances(TimestampRange range, UUID tenantId) {
        List<Object> params = new ArrayList<>(List.of(Timestamp.from(range.from()), Timestamp.from(range.until())));
        if (tenantId != null) {
            params.add(tenantId);
        }

        String ledgerSql = """
            SELECT le.account_code, sum(CASE le.direction WHEN 'CREDIT' THEN le.amount ELSE -le.amount END) AS balance
            FROM ledger_entries le JOIN ledger_journals lj ON lj.id = le.journal_id
            WHERE le.occurred_at >= ? AND le.occurred_at < ?
                AND left(lj.idempotency_key, 13) <> 'SEED_V10_JRN_'
                AND le.account_code IN ('PLATFORM_COMMISSION_REVENUE', 'VENUE_PAYABLE')
            """ + (tenantId == null ? "" : " AND le.tenant_id = ? ") + " GROUP BY le.account_code";

        Map<String, Long> bookedLedger = new HashMap<>();
        jdbcTemplate.query(ledgerSql, rs -> {
            bookedLedger.put(rs.getString("account_code"), rs.getLong("balance"));
        }, params.toArray());
        return bookedLedger;
    }

    @Override
    public long findAvailableBalance(UUID tenantId) {
        String sql = "SELECT COALESCE(SUM(available), 0) FROM partner_settlement_balances"
                + (tenantId == null ? "" : " WHERE tenant_id = ?");
        Long value = tenantId == null ? jdbcTemplate.queryForObject(sql, Long.class)
                : jdbcTemplate.queryForObject(sql, Long.class, tenantId);
        return value == null ? 0L : value;
    }

    @Override
    public List<PaymentChannelRow> findPaymentChannels(TimestampRange range, UUID tenantId) {
        List<Object> params = new ArrayList<>(List.of(Timestamp.from(range.from()), Timestamp.from(range.until())));
        if (tenantId != null) params.add(tenantId);
        String sql = """
                WITH scoped_bookings AS (
                    SELECT r.booking_id, SUM(r.locked_price) AS scoped_price
                    FROM reservations r
                    WHERE r.slot_start >= ? AND r.slot_start < ?
                      AND r.status IN ('CONFIRMED', 'COMPLETED')
                      AND COALESCE(r.pricing_audit->>'source', '') <> 'SEED_V10'
                """ + (tenantId == null ? "" : " AND r.tenant_id = ? ") + """
                    GROUP BY r.booking_id
                )
                SELECT p.provider, SUM(round(p.amount::numeric * sb.scoped_price / NULLIF(bt.total_price, 0)))::bigint AS amount
                FROM scoped_bookings sb
                JOIN payments p ON p.booking_id = sb.booking_id
                JOIN LATERAL (SELECT SUM(r.locked_price) AS total_price FROM reservations r WHERE r.booking_id = sb.booking_id) bt ON true
                WHERE p.status = 'SUCCESS' AND p.gateway_verified_at IS NOT NULL
                  AND p.payment_type IN ('DEPOSIT', 'FULL_SETTLEMENT', 'BALANCE')
                GROUP BY p.provider ORDER BY amount DESC, p.provider
                """;
        return jdbcTemplate.query(sql, (rs, i) -> new PaymentChannelRow(rs.getString("provider"), rs.getLong("amount")), params.toArray());
    }

    @Override
    public List<CourtSearchResultDto> searchPublishedCourts(String query, String sportCode, UUID tenantId) {
        StringBuilder sql = new StringBuilder("""
            SELECT rg.id AS group_id, rg.code AS group_code, rg.name AS group_name,
                   t.id AS tenant_id, t.name AS venue_name, COALESCE(t.address, '') AS venue_address,
                   st.code AS sport_code, st.name AS sport_name,
                   rg.base_price, rg.min_price, rg.max_price, rg.deposit_percent, rg.slot_minutes
            FROM resource_groups rg
            JOIN tenants t ON rg.tenant_id = t.id
            JOIN sport_types st ON rg.sport_type_id = st.id
            WHERE rg.publish_status = 'PUBLISHED' AND rg.status = 'ACTIVE' AND t.status = 'ACTIVE'
            """);
        List<Object> params = new ArrayList<>();
        if (sportCode != null) {
            sql.append(" AND st.code = ? ");
            params.add(sportCode);
        }
        if (tenantId != null) {
            sql.append(" AND t.id = ? ");
            params.add(tenantId);
        }
        if (query != null && !query.isBlank()) {
            String like = "%" + query.toLowerCase(Locale.ROOT) + "%";
            sql.append(" AND (LOWER(rg.name) LIKE ? OR LOWER(t.name) LIKE ? OR LOWER(COALESCE(t.address, '')) LIKE ?) ");
            params.add(like);
            params.add(like);
            params.add(like);
        }
        sql.append(" ORDER BY rg.name ASC LIMIT 50 ");

        return jdbcTemplate.query(sql.toString(), (rs, i) -> new CourtSearchResultDto(
                UUID.fromString(rs.getString("group_id")),
                rs.getString("group_code"),
                rs.getString("group_name"),
                UUID.fromString(rs.getString("tenant_id")),
                rs.getString("venue_name"),
                rs.getString("venue_address"),
                rs.getString("sport_code"),
                rs.getString("sport_name"),
                rs.getLong("base_price"),
                rs.getLong("min_price"),
                rs.getLong("max_price"),
                rs.getShort("deposit_percent"),
                rs.getInt("slot_minutes"),
                1.0
        ), params.toArray());
    }

    @Override
    public List<IndexDoc> loadCourtDocuments() {
        String sql = """
            SELECT rg.id AS group_id, rg.code AS group_code, rg.name AS group_name,
                   rg.tenant_id, t.name AS venue_name, COALESCE(t.address, '') AS venue_address,
                   st.code AS sport_code, st.name AS sport_name, rg.publish_status,
                   rg.base_price, rg.min_price, rg.max_price, rg.deposit_percent, rg.slot_minutes
            FROM resource_groups rg
            JOIN tenants t ON rg.tenant_id = t.id
            JOIN sport_types st ON rg.sport_type_id = st.id
            WHERE rg.status = 'ACTIVE'
            """;
        return jdbcTemplate.query(sql, (rs, i) -> {
            String id = rs.getString("group_id");
            Map<String, Object> doc = new LinkedHashMap<>();
            doc.put("groupId", id);
            doc.put("groupCode", rs.getString("group_code"));
            doc.put("groupName", rs.getString("group_name"));
            doc.put("tenantId", rs.getString("tenant_id"));
            doc.put("venueName", rs.getString("venue_name"));
            doc.put("venueAddress", rs.getString("venue_address"));
            doc.put("sportCode", rs.getString("sport_code"));
            doc.put("sportName", rs.getString("sport_name"));
            doc.put("publishStatus", rs.getString("publish_status"));
            doc.put("basePrice", rs.getLong("base_price"));
            doc.put("minPrice", rs.getLong("min_price"));
            doc.put("maxPrice", rs.getLong("max_price"));
            doc.put("depositPercent", rs.getInt("deposit_percent"));
            doc.put("slotMinutes", rs.getInt("slot_minutes"));
            return new IndexDoc(id, doc);
        });
    }

    @Override
    public List<IndexDoc> loadBookingDocuments(ZoneId zoneId) {
        String sql = """
            SELECT r.id AS res_id, r.tenant_id, r.group_id, rg.name AS group_name,
                   t.name AS venue_name, st.code AS sport_code, st.name AS sport_name,
                   r.status, COALESCE(p.provider, '—') AS payment_provider,
                   r.slot_start, r.locked_price, r.deposit_amount,
                   COALESCE(p.amount, 0) AS paid_amount
            FROM reservations r
            JOIN resource_groups rg ON r.group_id = rg.id
            JOIN tenants t ON r.tenant_id = t.id
            JOIN sport_types st ON rg.sport_type_id = st.id
            LEFT JOIN LATERAL (
                SELECT (array_agg(provider ORDER BY gateway_verified_at DESC))[1] AS provider, sum(amount) AS amount
                FROM payments WHERE booking_id = r.booking_id AND status = 'SUCCESS'
                    AND gateway_verified_at IS NOT NULL AND payment_type IN ('DEPOSIT', 'FULL_SETTLEMENT', 'BALANCE')
            ) p ON true
            WHERE r.slot_start >= NOW() - INTERVAL '90 days'
            ORDER BY r.slot_start DESC
            LIMIT 5000
            """;
        return jdbcTemplate.query(sql, (rs, i) -> {
            String id = rs.getString("res_id");
            Instant slotStart = rs.getTimestamp("slot_start").toInstant();
            long lockedPrice = rs.getLong("locked_price");
            long paidAmt = rs.getLong("paid_amount");

            Map<String, Object> doc = new LinkedHashMap<>();
            doc.put("reservationId", id);
            doc.put("tenantId", rs.getString("tenant_id"));
            doc.put("groupId", rs.getString("group_id"));
            doc.put("groupName", rs.getString("group_name"));
            doc.put("venueName", rs.getString("venue_name"));
            doc.put("sportCode", rs.getString("sport_code"));
            doc.put("sportName", rs.getString("sport_name"));
            doc.put("status", rs.getString("status"));
            doc.put("paymentProvider", rs.getString("payment_provider"));
            doc.put("slotStart", slotStart.toString());
            doc.put("slotHour", slotStart.atZone(zoneId).getHour());
            doc.put("lockedPrice", lockedPrice);
            doc.put("depositAmount", rs.getLong("deposit_amount"));
            doc.put("paidAmount", paidAmt);
            return new IndexDoc(id, doc);
        });
    }

    @Override
    public List<ActiveCourtGroupRow> findActiveCourtGroups(UUID tenantId) {
        String sql = """
            SELECT rg.id, rg.name, st.code AS sport_code, st.name AS sport_name, rg.base_price
            FROM resource_groups rg
            JOIN sport_types st ON rg.sport_type_id = st.id
            WHERE rg.status = 'ACTIVE'
            """ + (tenantId != null ? " AND rg.tenant_id = ? " : "") + """
            ORDER BY rg.name ASC
            """;

        Object[] args = tenantId != null ? new Object[]{tenantId} : new Object[]{};
        return jdbcTemplate.query(sql, (rs, idx) -> new ActiveCourtGroupRow(
                UUID.fromString(rs.getString("id")),
                rs.getString("name"),
                rs.getString("sport_code"),
                rs.getString("sport_name"),
                rs.getLong("base_price")
        ), args);
    }

    @Override
    public List<VenueOrderRow> findRecentVenueOrders(UUID tenantId, int limit, long offset) {
        return queryVenueOrders("reservations", """
                WHERE r.tenant_id = ? AND COALESCE(r.pricing_audit->>'source', '') <> 'SEED_V10'
                ORDER BY r.created_at DESC, r.slot_start DESC, r.id DESC
                LIMIT ? OFFSET ?
                """, tenantId, limit, offset);
    }

    @Override
    public PageResponse<VenueOrderRow> pageVenueOrders(
            UUID tenantId,
            String status,
            String q,
            UUID groupId,
            Instant from,
            Instant to,
            PageWindow window) {
        var filters =
                new PageFilters()
                        .equal("r.tenant_id", tenantId)
                        .status("r.status", status)
                        .equal("r.group_id", groupId)
                        .search(
                                q,
                                "r.id::text",
                                "b.id::text",
                                "b.contact_name",
                                "b.contact_phone",
                                "rg.name",
                                "u.unit_number",
                                "customer.first_name",
                                "customer.last_name");
        String conditions =
                " WHERE COALESCE(r.pricing_audit->>'source', '') <> 'SEED_V10'" + filters.sql();
        var args = new java.util.ArrayList<Object>(filters.values());
        if (from != null) {
            conditions += " AND r.slot_start >= ?";
            args.add(Timestamp.from(from));
        }
        if (to != null) {
            conditions += " AND r.slot_start < ?";
            args.add(Timestamp.from(to));
        }
        String relation =
                """
                FROM reservations r
                JOIN resource_groups rg ON rg.id=r.group_id
                JOIN units u ON u.id=r.unit_id
                JOIN sport_types st ON st.id=rg.sport_type_id
                JOIN tenants t ON t.id=r.tenant_id
                LEFT JOIN bookings b ON b.id=r.booking_id AND b.tenant_id=r.tenant_id
                LEFT JOIN users customer ON customer.id=COALESCE(r.user_id,b.user_id)
                """
                        + conditions;
        long total =
                jdbcTemplate.queryForObject(
                        "SELECT COUNT(*) " + relation, Long.class, args.toArray());
        if (window.offset() >= total) return PageResponse.of(List.of(), window, total);
        args.add(window.size());
        args.add(window.offset());
        var rows =
                queryVenueOrders(
                        "reservations",
                        conditions
                                + " ORDER BY r.created_at DESC, r.slot_start DESC, r.id DESC LIMIT"
                                + " ? OFFSET ?",
                        args.toArray());
        return PageResponse.of(rows, window, total);
    }

    @Override
    public List<VenueOrderRow> findDayVenueOrders(UUID tenantId, Instant dayStart, Instant dayEnd, Instant asOf) {
        return queryVenueOrders("""
                (
                    SELECT * FROM reservations
                    WHERE tenant_id = ? AND slot_start >= ? AND slot_start < ?
                    UNION ALL
                    SELECT overnight.* FROM reservations overnight
                    JOIN resource_groups og ON og.id=overnight.group_id AND og.tenant_id=overnight.tenant_id
                    WHERE overnight.tenant_id = ? AND overnight.slot_start < ?
                      AND COALESCE(overnight.slot_end, overnight.slot_start + make_interval(
                          mins => GREATEST(15, og.slot_minutes) * GREATEST(1, COALESCE(overnight.duration_slots, 1)))) > ?
                )
                """, """
                WHERE COALESCE(r.pricing_audit->>'source', '') <> 'SEED_V10'
                  AND r.status <> 'EXPIRED' AND (r.status <> 'HELD' OR r.hold_expires_at > ?)
                ORDER BY r.slot_start, r.id
                """, tenantId, Timestamp.from(dayStart), Timestamp.from(dayEnd),
                tenantId, Timestamp.from(dayStart), Timestamp.from(dayStart), Timestamp.from(asOf));
    }

    private List<VenueOrderRow> queryVenueOrders(String source, String options, Object... args) {
        String sql = """
            SELECT r.id AS res_id, r.group_id, rg.name AS group_name, t.name AS venue_name,
                   st.name AS sport_name, u.unit_number, r.slot_start, r.status, r.created_at,
                   COALESCE(r.slot_end, r.slot_start + make_interval(
                       mins => GREATEST(15, rg.slot_minutes) * GREATEST(1, COALESCE(r.duration_slots, 1)))) AS slot_end,
                   r.locked_price,
                   COALESCE(NULLIF(BTRIM(b.contact_name), ''),
                       NULLIF(BTRIM(CONCAT_WS(' ', customer.first_name, customer.last_name)), ''),
                       ?) AS customer_name,
                   COALESCE(b.contact_phone, '') AS customer_phone,
                   COALESCE(p.provider, '—') AS payment_provider,
                   CASE WHEN weights.total_price > 0 THEN
                       (floor(COALESCE(p.amount,0)::numeric * weights.through_price / weights.total_price)
                        - floor(COALESCE(p.amount,0)::numeric * (weights.through_price-r.locked_price) / weights.total_price))::bigint
                       ELSE 0 END AS paid_amt, COALESCE(cash.amount,0) AS counter_amount
            FROM %s r
            LEFT JOIN counter_rental_receipts cash ON cash.reservation_id=r.id
            JOIN resource_groups rg ON r.group_id = rg.id
            JOIN tenants t ON r.tenant_id = t.id
            JOIN sport_types st ON rg.sport_type_id = st.id
            JOIN units u ON r.unit_id = u.id
            LEFT JOIN time_slots ts ON ts.group_id = r.group_id AND ts.slot_start = r.slot_start
            LEFT JOIN bookings b ON r.booking_id = b.id AND b.tenant_id = r.tenant_id
            LEFT JOIN users customer ON customer.id = COALESCE(r.user_id, b.user_id)
            LEFT JOIN LATERAL (
                SELECT SUM(sibling.locked_price) AS total_price,
                       SUM(sibling.locked_price) FILTER (WHERE sibling.id <= r.id) AS through_price
                FROM reservations sibling WHERE sibling.booking_id=r.booking_id AND sibling.tenant_id=r.tenant_id
            ) weights ON true
            LEFT JOIN LATERAL (
                SELECT (array_agg(provider ORDER BY gateway_verified_at DESC))[1] AS provider, sum(amount) AS amount
                FROM payments WHERE booking_id = r.booking_id AND tenant_id = r.tenant_id AND status = 'SUCCESS'
                    AND gateway_verified_at IS NOT NULL AND payment_type IN ('DEPOSIT', 'FULL_SETTLEMENT', 'BALANCE')
            ) p ON true
            %s
            """.formatted(source, options);

        Object[] queryArgs = new Object[args.length + 1];
        queryArgs[0] = Messages.get("common.guest_customer");
        System.arraycopy(args, 0, queryArgs, 1, args.length);
        return jdbcTemplate.query(sql, (rs, i) -> new VenueOrderRow(
                UUID.fromString(rs.getString("res_id")),
                UUID.fromString(rs.getString("group_id")),
                rs.getString("group_name"),
                rs.getString("venue_name"),
                rs.getString("sport_name"),
                rs.getString("unit_number"),
                rs.getTimestamp("slot_start").toInstant(),
                rs.getTimestamp("slot_end").toInstant(),
                rs.getString("status"),
                rs.getTimestamp("created_at").toInstant(),
                rs.getLong("locked_price"),
                rs.getString("customer_name"),
                rs.getString("customer_phone"),
                rs.getString("payment_provider"),
                rs.getLong("paid_amt"), rs.getLong("counter_amount")
        ), queryArgs);
    }
}

