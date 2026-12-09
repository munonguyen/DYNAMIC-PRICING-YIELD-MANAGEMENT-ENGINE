package com.yieldengine.builder;

import com.fasterxml.jackson.databind.JsonNode;
import com.yieldengine.record.admin.AdminTenantOverviewDto;
import com.yieldengine.record.admin.AdminVenueGroupDto;
import com.yieldengine.record.analytics.CourtSearchResponse;
import com.yieldengine.record.analytics.CourtSearchResultDto;
import com.yieldengine.record.analytics.LessorOrderSummaryDto;
import com.yieldengine.repository.custom.SearchAndAnalyticsRepositoryCustom.VenueOrderRow;

import lombok.AccessLevel;
import lombok.NoArgsConstructor;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Centralized builders for Admin Governance and Search/Analytics DTOs.
 */
@NoArgsConstructor(access = AccessLevel.PRIVATE)
public final class AdminAndAnalyticsBuilder {

    public static AdminTenantOverviewDto tenantOverviewFromResultSet(ResultSet rs) throws SQLException {
        Timestamp createdTs = rs.getTimestamp("created_at");
        return AdminTenantOverviewDto.builder()
                .id(rs.getObject("id", UUID.class))
                .code(rs.getString("code"))
                .name(rs.getString("name"))
                .address(rs.getString("address"))
                .phone(rs.getString("phone"))
                .checkinMode(rs.getString("checkin_mode"))
                .staffChatEnabled(rs.getBoolean("is_staff_chat_enabled"))
                .status(rs.getString("status"))
                .createdAt(createdTs != null ? createdTs.toInstant() : null)
                .groupCount(rs.getInt("group_count"))
                .publishedGroupCount(rs.getInt("published_count"))
                .unitCount(rs.getLong("unit_count"))
                .reservationCount(rs.getLong("reservation_count"))
                .grossRevenueVnd(rs.getLong("gross_revenue"))
                .commissionRatePercent(rs.getDouble("commission_rate"))
                .build();
    }

    public static AdminVenueGroupDto venueGroupFromResultSet(ResultSet rs) throws SQLException {
        return AdminVenueGroupDto.builder()
                .groupId(rs.getObject("group_id", UUID.class))
                .tenantId(rs.getObject("tenant_id", UUID.class))
                .tenantName(rs.getString("tenant_name"))
                .code(rs.getString("code"))
                .name(rs.getString("name"))
                .sportCode(rs.getString("sport_code"))
                .sportName(rs.getString("sport_name"))
                .basePrice(rs.getLong("base_price"))
                .minPrice(rs.getLong("min_price"))
                .maxPrice(rs.getLong("max_price"))
                .depositPercent(rs.getShort("deposit_percent"))
                .slotMinutes(rs.getInt("slot_minutes"))
                .publishStatus(rs.getString("publish_status"))
                .unitCount(rs.getLong("unit_count"))
                .reservationCount(rs.getLong("reservation_count"))
                .build();
    }

    public static LessorOrderSummaryDto lessorOrderSummary(
            VenueOrderRow row,
            ZoneId zoneId,
            DateTimeFormatter formatter,
            String formattedChannelName
    ) {
        UUID resId = row.reservationId();
        Instant slotStart = row.slotStart();
        return LessorOrderSummaryDto.builder()
                .orderId("ORD-" + resId.toString().substring(0, 8).toUpperCase(Locale.ROOT))
                .reservationId(resId)
                .groupId(row.groupId())
                .groupName(row.groupName())
                .venueName(row.venueName())
                .sportName(row.sportName())
                .unitNumber(row.unitNumber())
                .slotLabel(slotStart.atZone(zoneId).format(formatter))
                .customerName(row.customerName())
                .customerPhone(row.customerPhone())
                .courtPrice(row.lockedPrice())
                .paidEscrow(row.paidAmount())
                .remainingAtVenue(Math.max(0L, row.lockedPrice() - row.paidAmount() - row.counterAmount()))
                .paymentGateway(formattedChannelName)
                .status(row.status())
                .createdAtLabel(row.createdAt().atZone(zoneId).format(formatter))
                .slotStart(slotStart)
                .slotEnd(row.slotEnd())
                .build();
    }

    public static CourtSearchResponse courtSearchFromElasticsearch(JsonNode root, long startMs) {
        List<CourtSearchResultDto> results = new ArrayList<>();
        for (JsonNode hit : root.path("hits").path("hits")) {
            JsonNode src = hit.path("_source");
            results.add(CourtSearchResultDto.builder()
                    .groupId(UUID.fromString(src.path("groupId").asText()))
                    .groupCode(src.path("groupCode").asText())
                    .groupName(src.path("groupName").asText())
                    .tenantId(UUID.fromString(src.path("tenantId").asText()))
                    .venueName(src.path("venueName").asText())
                    .venueAddress(src.path("venueAddress").asText())
                    .sportCode(src.path("sportCode").asText())
                    .sportName(src.path("sportName").asText())
                    .basePrice(src.path("basePrice").asLong())
                    .minPrice(src.path("minPrice").asLong())
                    .maxPrice(src.path("maxPrice").asLong())
                    .depositPercent((short) src.path("depositPercent").asInt(35))
                    .slotMinutes(src.path("slotMinutes").asInt(60))
                    .score(hit.path("_score").isNull() ? 1.0 : hit.path("_score").asDouble(1.0))
                    .build());
        }

        return new CourtSearchResponse(
                "ELASTICSEARCH_CQRS",
                Math.max(1, System.currentTimeMillis() - startMs),
                root.path("hits").path("total").path("value").asLong(results.size()),
                results
        );
    }
}

