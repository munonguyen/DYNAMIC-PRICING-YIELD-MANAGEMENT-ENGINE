package com.yieldengine.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@DisplayName("1,000-Court Catalog Aggregation Speed & Zero-Star Real DB Rating Benchmark")
class CatalogScaleAndRatingBenchmarkTest {

    private static final UUID TENANT_1 = UUID.fromString("00000000-0000-0000-0000-000000000001");

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;

    @Test
    void returnsRealZeroStarSummariesForAllCourtsAndAggregates1000GroupsFast() throws Exception {
        // 1. Live DB must return real avgRating (>= 0.0) and non-null slotSummary for every published court
        byte[] bytes = mvc.perform(get("/api/v1/listings"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$").isArray())
                .andReturn().getResponse().getContentAsByteArray();

        JsonNode arr = json.readTree(bytes);
        assertTrue(arr.size() >= 4);
        for (JsonNode item : arr) {
            assertTrue(item.has("avgRating"), "Every listing must include real DB avgRating");
            assertTrue(item.has("reviewCount"), "Every listing must include real DB reviewCount");
            assertTrue(item.has("slotSummary"), "Every listing must include compact slotSummary");
            assertTrue(item.path("avgRating").asDouble() >= 0.0);
            assertTrue(item.path("upcomingSlots").size() <= 3, "Catalog listings must stay capped at <= 3 summary slots");
        }

        // 2. Seed 1,000 active published court groups + 0-star summaries + open tomorrow slots inside rollback tx
        Long sportId = jdbc.queryForObject("SELECT id FROM sport_types WHERE status = 'ACTIVE' LIMIT 1", Long.class);
        UUID policyId = jdbc.queryForObject("SELECT id FROM cancellation_policies WHERE tenant_id = ? LIMIT 1", UUID.class, TENANT_1);
        jdbc.update("""
                WITH seq AS (
                    SELECT generate_series(1, 1000) AS n
                ),
                inserted_groups AS (
                    INSERT INTO resource_groups (
                        id, tenant_id, sport_type_id, code, name,
                        base_price, min_price, max_price, slot_minutes, deposit_percent, cancellation_policy_id,
                        publish_status, status, max_advance_days, allow_next_month_booking, max_duration_hours
                    )
                    SELECT gen_random_uuid(), ?, ?, 'SCALE_' || n, 'Sân Scale Test #' || n,
                           200000, 120000, 320000, 60, 30, ?,
                           'PUBLISHED', 'ACTIVE', 14, TRUE, 5
                    FROM seq
                    RETURNING id, tenant_id
                ),
                inserted_ratings AS (
                    INSERT INTO court_rating_summaries (group_id, tenant_id, avg_rating, total_count)
                    SELECT id, tenant_id, 0.00, 0 FROM inserted_groups
                    ON CONFLICT (group_id) DO NOTHING
                ),
                inserted_slots AS (
                    INSERT INTO time_slots (group_id, slot_start, tenant_id, slot_end, status, total_capacity, context_multiplier)
                    SELECT g.id,
                           date_trunc('hour', now() + interval '1 day') + make_interval(hours => h.hr),
                           g.tenant_id,
                           date_trunc('hour', now() + interval '1 day') + make_interval(hours => h.hr + 1),
                           'OPEN', 6, 1.00
                    FROM inserted_groups g
                    CROSS JOIN (VALUES (0), (3), (6), (9), (12)) AS h(hr)
                    ON CONFLICT DO NOTHING
                    RETURNING group_id, slot_start, tenant_id, total_capacity
                )
                INSERT INTO slot_inventory (group_id, slot_start, tenant_id, total_capacity, held_count, confirmed_count)
                SELECT group_id, slot_start, tenant_id, total_capacity, 0, 0
                FROM inserted_slots
                ON CONFLICT DO NOTHING
                """, TENANT_1, sportId, policyId);

        long startMs = System.currentTimeMillis();
        byte[] scaleBytes = mvc.perform(get("/api/v1/listings"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        long elapsedMs = System.currentTimeMillis() - startMs;

        JsonNode scaleArr = json.readTree(scaleBytes);
        assertTrue(scaleArr.size() >= 1000, "Expected at least 1000 published courts, got " + scaleArr.size());
        System.out.printf("CATALOG_1000_COURTS_LATENCY_MS=%d count=%d payloadBytes=%d%n",
                elapsedMs, scaleArr.size(), scaleBytes.length);
        assertTrue(elapsedMs < 3000, "1,000-court catalog query should complete quickly, took " + elapsedMs + "ms");
    }
}
