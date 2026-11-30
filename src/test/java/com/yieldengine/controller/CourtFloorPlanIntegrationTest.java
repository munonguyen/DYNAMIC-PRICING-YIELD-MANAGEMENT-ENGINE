package com.yieldengine.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.CourtFloorPlanService.CourtPlacement;
import com.yieldengine.service.CourtFloorPlanService.Draft;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional(isolation = Isolation.REPEATABLE_READ)
class CourtFloorPlanIntegrationTest {
    private static final UUID TENANT = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final UUID GROUP = UUID.fromString("a0000000-0000-0000-0000-000000000001");
    private static final String URL = "/api/v1/inventory/groups/" + GROUP + "/floor-plan";

    @Autowired JdbcTemplate jdbc;
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired SessionStorePort sessions;

    @Test
    void onlyTheOwnerCanSaveAndStaffReceivesTheSameLayout() throws Exception {
        jdbc.update("DELETE FROM court_floor_plans WHERE group_id = ?", GROUP);
        String manager = bearer("MANAGER", TENANT);
        String staff = bearer("STAFF", TENANT);
        String outsider = bearer("MANAGER", UUID.randomUUID());

        mvc.perform(get(URL).header("Authorization", outsider)).andExpect(status().isNotFound());
        mvc.perform(get(URL).header("Authorization", staff)).andExpect(status().isForbidden());
        byte[] editor = mvc.perform(get(URL).header("Authorization", manager))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        JsonNode units = json.readTree(editor).path("units");
        assertTrue(units.size() >= 2);
        List<CourtPlacement> placements = new ArrayList<>();
        for (int index = 0; index < units.size(); index++) {
            UUID id = UUID.fromString(units.get(index).path("id").asText());
            placements.add(new CourtPlacement(id, "Sân " + (index + 1), index * 800, 0, 750, 1200));
        }
        Draft first = new Draft(units.size() * 800, 1300, 0, placements);
        save(staff, first).andExpect(status().isForbidden());
        save(manager, first).andExpect(status().isOk()).andExpect(jsonPath("$.version").value(1));
        save(manager, new Draft(first.widthCm(), 1750, 1, placements)).andExpect(status().isOk())
                .andExpect(jsonPath("$.version").value(2)).andExpect(jsonPath("$.lengthCm").value(1750));

        mvc.perform(get(URL).header("Authorization", manager)).andExpect(status().isOk())
                .andExpect(jsonPath("$.layout.version").value(2))
                .andExpect(jsonPath("$.layout.placements[0].label").value("Sân 1"));
        byte[] result = mvc.perform(get("/api/v1/checkins/court-status").header("Authorization", staff))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        assertTrue(json.readTree(result).path("layouts").findValuesAsText("groupId").contains(GROUP.toString()));

        save(manager, first).andExpect(status().isConflict());
        save(manager, new Draft(100, 1300, 2, placements)).andExpect(status().isBadRequest());
        var overlapping = new ArrayList<>(placements);
        var second = placements.get(1);
        overlapping.set(1, new CourtPlacement(second.unitId(), second.label(), 100, 0, 750, 1200));
        save(manager, new Draft(first.widthCm(), 1300, 2, overlapping)).andExpect(status().isBadRequest());
        save(manager, new Draft(first.widthCm(), 1300, 2, placements.subList(1, placements.size())))
                .andExpect(status().isBadRequest());
        var duplicateNames = new ArrayList<>(placements);
        duplicateNames.set(1, new CourtPlacement(second.unitId(), " sân 1 ", second.xCm(), second.yCm(), second.widthCm(), second.lengthCm()));
        save(manager, new Draft(first.widthCm(), 1300, 2, duplicateNames)).andExpect(status().isBadRequest());
    }

    @Test
    void managerCanDeleteFreshAndBookedCourtUnitWithReassignmentAndFloorSync() throws Exception {
        jdbc.update("DELETE FROM court_floor_plans WHERE group_id = ?", GROUP);
        String manager = bearer("MANAGER", TENANT);

        // 1. Add two temporary units
        byte[] addedBytes = mvc.perform(post("/api/v1/inventory/groups/" + GROUP + "/units?createdOnly=true")
                        .header("Authorization", manager)
                        .contentType("application/json")
                        .content("{\"unitNumbers\":[\"DEL_FRESH\",\"DEL_BOOKED\"]}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsByteArray();
        JsonNode added = json.readTree(addedBytes);
        assertEquals(2, added.size());
        UUID freshId = UUID.fromString(added.get(0).path("id").asText());
        UUID bookedId = UUID.fromString(added.get(1).path("id").asText());

        // 2. Delete fresh unused unit -> hardDeleted = true
        mvc.perform(delete("/api/v1/inventory/units/" + freshId).header("Authorization", manager))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hardDeleted").value(true))
                .andExpect(jsonPath("$.reassignedOrderCount").value(0));
        Integer remainingFresh = jdbc.queryForObject("SELECT COUNT(*) FROM units WHERE id = ?", Integer.class, freshId);
        assertEquals(0, remainingFresh);

        // 3. Save floor plan containing remaining units (including DEL_BOOKED)
        JsonNode currentUnits = json.readTree(mvc.perform(get(URL).header("Authorization", manager))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray()).path("units");
        List<CourtPlacement> placements = new ArrayList<>();
        for (int i = 0; i < currentUnits.size(); i++) {
            UUID uid = UUID.fromString(currentUnits.get(i).path("id").asText());
            placements.add(new CourtPlacement(uid, "Court " + (i + 1), i * 850, 0, 800, 1400));
        }
        save(manager, new Draft(Math.max(2000, currentUnits.size() * 850), 1600, 0, placements))
                .andExpect(status().isOk());

        // 4. Create one historical COMPLETED reservation + one future CONFIRMED booking on DEL_BOOKED
        UUID histId = UUID.randomUUID();
        Instant pastStart = Instant.now().minus(Duration.ofDays(3));
        jdbc.update("""
                INSERT INTO reservations (id, slot_start, tenant_id, group_id, unit_id, status, locked_price, pricing_audit, deposit_amount)
                VALUES (?, ?, ?, ?, ?, 'COMPLETED', 150000, '{}'::jsonb, 0)
                """, histId, java.sql.Timestamp.from(pastStart), TENANT, GROUP, bookedId);

        UUID resId = UUID.randomUUID();
        UUID lockId = UUID.randomUUID();
        Instant futureStart = Instant.now().plus(Duration.ofDays(25));
        Instant futureEnd = futureStart.plus(Duration.ofHours(1));
        jdbc.update("""
                INSERT INTO reservations (id, slot_start, tenant_id, group_id, unit_id, status, locked_price, pricing_audit, deposit_amount)
                VALUES (?, ?, ?, ?, ?, 'CONFIRMED', 200000, '{}'::jsonb, 0)
                """, resId, java.sql.Timestamp.from(futureStart), TENANT, GROUP, bookedId);
        jdbc.update("""
                INSERT INTO unit_time_locks (id, tenant_id, unit_id, period, kind, reservation_id, slot_start)
                VALUES (?, ?, ?, tstzrange(?, ?, '[)'), 'BOOKING', ?, ?)
                """, lockId, TENANT, bookedId, java.sql.Timestamp.from(futureStart),
                java.sql.Timestamp.from(futureEnd), resId, java.sql.Timestamp.from(futureStart));

        // 5. Verify strict reject when reassignActiveOrders=false
        mvc.perform(delete("/api/v1/inventory/units/" + bookedId + "?reassignActiveOrders=false")
                        .header("Authorization", manager))
                .andExpect(status().isConflict());

        // 6. Delete with auto-reassignment -> moves future booking & lock to sibling court, soft-retires unit (preserving past history), syncs floor plan
        byte[] delResultBytes = mvc.perform(delete("/api/v1/inventory/units/" + bookedId + "?reassignActiveOrders=true")
                        .header("Authorization", manager))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hardDeleted").value(false))
                .andExpect(jsonPath("$.status").value("RETIRED"))
                .andExpect(jsonPath("$.reassignedOrderCount").value(1))
                .andExpect(jsonPath("$.floorPlanVersion").value(2))
                .andReturn().getResponse().getContentAsByteArray();
        JsonNode delResult = json.readTree(delResultBytes);
        assertEquals(1, delResult.path("reassignedToUnits").size());

        UUID reassignedUnitId = jdbc.queryForObject(
                "SELECT unit_id FROM reservations WHERE id = ?", UUID.class, resId);
        assertNotNull(reassignedUnitId);
        assertNotEquals(bookedId, reassignedUnitId);
    }

    private ResultActions save(String authorization, Draft draft) throws Exception {
        return mvc.perform(put(URL).header("Authorization", authorization).contentType("application/json")
                .content(json.writeValueAsBytes(draft)));
    }

    private String bearer(String role, UUID tenantId) {
        Instant now = Instant.now();
        var principal = new SessionPrincipal(UUID.randomUUID(), "court-floor-test",
                List.of(new RoleGrant(role, "TENANT", tenantId)), now, now.plusSeconds(120));
        return "Bearer " + sessions.createSession(principal, Duration.ofMinutes(2));
    }
}
