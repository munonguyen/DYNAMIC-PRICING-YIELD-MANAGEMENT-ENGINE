package com.yieldengine.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.SessionStorePort;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@DisplayName("Multi-Hour Consecutive Booking & Lessor Horizon Policy Tests")
class MultiHourBookingAndHorizonIntegrationTest {

    private static final UUID GROUP_1 = UUID.fromString("a0000000-0000-0000-0000-000000000001");
    private static final UUID GROUP_2 = UUID.fromString("a0000000-0000-0000-0000-000000000002");
    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired SessionStorePort sessions;

    @Test
    void enforcesLessorBookingHorizonAndMultiHourUnitContinuity() throws Exception {
        UUID userId = jdbc.queryForObject(
                "SELECT id FROM users ORDER BY created_at ASC LIMIT 1",
                UUID.class
        );
        Instant now = Instant.now();
        String token = sessions.createSession(new SessionPrincipal(
                userId,
                "player_horizon",
                List.of(new RoleGrant("USER", "PLATFORM", null)),
                now,
                now.plus(Duration.ofHours(2))
        ), Duration.ofHours(2));

        LocalDate today = LocalDate.now(VN_ZONE);
        LocalDate tomorrow = today.plusDays(1);
        LocalDate dayAfter = today.plusDays(2);
        LocalDate nextMonthDay = today.plusDays(25);

        // 1. Group 2 has allow_next_month_booking=FALSE, max_advance_days=3, max_duration_hours=3
        mvc.perform(get("/api/v1/listings/" + GROUP_2 + "/slots")
                        .param("date", tomorrow.toString())
                        .param("durationSlots", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", not(empty())))
                .andExpect(jsonPath("$[0].availableCourts", greaterThanOrEqualTo(1)));

        mvc.perform(get("/api/v1/listings/" + GROUP_2 + "/slots")
                        .param("date", nextMonthDay.toString())
                        .param("durationSlots", "1"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BOOKING_HORIZON_EXCEEDED"));

        mvc.perform(get("/api/v1/listings/" + GROUP_2 + "/slots")
                        .param("date", tomorrow.toString())
                        .param("durationSlots", "5"))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("DURATION_OUT_OF_RANGE"));

        // 2. Group 1 allows next month (45d) and up to 5 consecutive hours
        mvc.perform(get("/api/v1/listings/" + GROUP_1 + "/slots")
                        .param("date", nextMonthDay.toString())
                        .param("durationSlots", "5"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", not(empty())))
                .andExpect(jsonPath("$[0].availableCourts", greaterThanOrEqualTo(1)));

        // 3. Staggered physical court continuity test on Group 1 (dayAfter)
        byte[] singleHourList = mvc.perform(get("/api/v1/listings/" + GROUP_1 + "/slots")
                        .param("date", dayAfter.toString())
                        .param("durationSlots", "1"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        JsonNode slotsArr = json.readTree(singleHourList);
        assertTrue(slotsArr.size() >= 6, "Expected full hourly schedule for dayAfter");

        // Find 14:00, 15:00, 16:00 slots cleanly
        String slot14 = slotsArr.get(4).path("slotStart").asText(); // 10:00 or any 3 consecutive
        String slot15 = slotsArr.get(5).path("slotStart").asText();

        // Pick two free active physical units in Group 1 for the 3-hour block
        Instant blockStart = Instant.parse(slot14);
        Instant blockEnd = blockStart.plusSeconds(3 * 3600L);
        List<UUID> unitIds = jdbc.queryForList("""
                SELECT u.id FROM units u
                WHERE u.group_id = ? AND u.status = 'ACTIVE'
                  AND NOT EXISTS (
                      SELECT 1 FROM unit_time_locks l
                      WHERE l.unit_id = u.id
                        AND l.period && tstzrange(?, ?, '[)')
                        AND (l.kind <> 'HOLD' OR l.expires_at > CURRENT_TIMESTAMP)
                  )
                ORDER BY u.unit_number ASC LIMIT 2
                """, UUID.class, GROUP_1, java.sql.Timestamp.from(blockStart), java.sql.Timestamp.from(blockEnd));
        UUID unit1 = unitIds.get(0);
        UUID unit2 = unitIds.get(1);

        // Hold unit1 ONLY for the middle hour (slot15)
        byte[] qMidBytes = mvc.perform(get("/api/v1/pricing/quote")
                        .header("Authorization", "Bearer " + token)
                        .param("groupId", GROUP_1.toString())
                        .param("slotStart", slot15)
                        .param("durationSlots", "1"))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        String midLockToken = json.readTree(qMidBytes).path("priceLockToken").asText();

        mvc.perform(post("/api/v1/bookings/hold")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "groupId": "%s",
                                  "slotStart": "%s",
                                  "durationSlots": 1,
                                  "unitId": "%s",
                                  "userId": "%s",
                                  "priceLockToken": "%s"
                                }
                                """.formatted(GROUP_1, slot15, unit1, userId, midLockToken)))
                .andExpect(status().isCreated());

        // Floor availability for 3-hour block starting slot14 must mark unit1 TAKEN and unit2 AVAILABLE!
        mvc.perform(get("/api/v1/listings/" + GROUP_1 + "/court-availability")
                        .param("slotStart", slot14)
                        .param("durationSlots", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.courts[?(@.id=='" + unit1 + "')].status").value(hasItem("TAKEN")))
                .andExpect(jsonPath("$.courts[?(@.id=='" + unit2 + "')].status").value(hasItem("AVAILABLE")));

        // Quote 3 consecutive hours starting at slot14
        byte[] q3Bytes = mvc.perform(get("/api/v1/pricing/quote")
                        .header("Authorization", "Bearer " + token)
                        .param("groupId", GROUP_1.toString())
                        .param("slotStart", slot14)
                        .param("durationSlots", "3"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.durationSlots").value(3))
                .andReturn().getResponse().getContentAsByteArray();
        String lock3Token = json.readTree(q3Bytes).path("priceLockToken").asText();

        // Attempting 3h block on unit1 (which has a booking in slot15) MUST be rejected!
        mvc.perform(post("/api/v1/bookings/hold")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "groupId": "%s",
                                  "slotStart": "%s",
                                  "durationSlots": 3,
                                  "unitId": "%s",
                                  "userId": "%s",
                                  "priceLockToken": "%s"
                                }
                                """.formatted(GROUP_1, slot14, unit1, userId, lock3Token)))
                .andExpect(status().isConflict());

        // Booking 3h block on unit2 MUST succeed, set durationSlots=3, and increment held_count across all 3 hours
        byte[] hold3Bytes = mvc.perform(post("/api/v1/bookings/hold")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "groupId": "%s",
                                  "slotStart": "%s",
                                  "durationSlots": 3,
                                  "unitId": "%s",
                                  "userId": "%s",
                                  "priceLockToken": "%s"
                                }
                                """.formatted(GROUP_1, slot14, unit2, userId, lock3Token)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.durationSlots").value(3))
                .andExpect(jsonPath("$.unitId").value(unit2.toString()))
                .andReturn().getResponse().getContentAsByteArray();

        String res3Id = json.readTree(hold3Bytes).path("reservationId").asText();

        Integer heldAtMiddleSlot = jdbc.queryForObject(
                "SELECT held_count FROM slot_inventory WHERE group_id = ? AND slot_start = CAST(? AS timestamptz)",
                Integer.class, GROUP_1, slot15
        );
        // unit1 + unit2 both hold slot15 (or deposit 0% confirms unit2 -> held+confirmed >= 2)
        Integer totalOccupiedMiddle = jdbc.queryForObject(
                "SELECT (held_count + confirmed_count) FROM slot_inventory WHERE group_id = ? AND slot_start = CAST(? AS timestamptz)",
                Integer.class, GROUP_1, slot15
        );
        assertNotNull(heldAtMiddleSlot);
        assertNotNull(totalOccupiedMiddle);
        assertTrue(totalOccupiedMiddle >= 2, "Middle slot must account for both unit1 1h and unit2 3h locks");

        // Cancelling the 3h reservation releases inventory on all 3 slots cleanly
        mvc.perform(post("/api/v1/bookings/" + res3Id + "/cancel")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CANCELLED"));

        Integer afterCancelOccupied = jdbc.queryForObject(
                "SELECT (held_count + confirmed_count) FROM slot_inventory WHERE group_id = ? AND slot_start = CAST(? AS timestamptz)",
                Integer.class, GROUP_1, slot15
        );
        assertEquals(totalOccupiedMiddle - 1, afterCancelOccupied);
    }
}
