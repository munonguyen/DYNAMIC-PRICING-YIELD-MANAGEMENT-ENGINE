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
import java.util.List;
import java.util.UUID;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@DisplayName("Lessor Court Post Description & Technical Specs Tests")
class CourtSpecsAndDescriptionIntegrationTest {

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired SessionStorePort sessions;

    @Test
    void persistsAndUpdatesLessorPostDescriptionAndCourtSpecs() throws Exception {
        // 1. Seeded listings from V38 always expose description + structured technical specs
        String listingsBody = mvc.perform(get("/api/v1/listings"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(greaterThanOrEqualTo(5))))
                .andReturn().getResponse().getContentAsString();
        JsonNode listings = json.readTree(listingsBody);
        for (JsonNode item : listings) {
            assertFalse(item.path("description").asText("").isBlank(),
                    "Every published listing should have non-blank description");
            assertFalse(item.path("specs").path("surface").asText("").isBlank(),
                    "Every published listing should expose specs.surface");
            assertFalse(item.path("specs").path("lighting").asText("").isBlank(),
                    "Every published listing should expose specs.lighting");
            assertFalse(item.path("specs").path("dimensions").asText("").isBlank(),
                    "Every published listing should expose specs.dimensions");
            assertTrue(item.path("specs").path("amenities").isArray()
                            && !item.path("specs").path("amenities").isEmpty(),
                    "Every published listing should expose non-empty specs.amenities");
        }

        // 2. Create a new court group as MANAGER with full post description & specs
        UUID managerId = jdbc.queryForObject(
                "SELECT id FROM users ORDER BY created_at ASC LIMIT 1",
                UUID.class
        );
        UUID tenantId = jdbc.queryForObject(
                "SELECT id FROM tenants WHERE status = 'ACTIVE' ORDER BY created_at ASC LIMIT 1",
                UUID.class
        );
        UUID policyId = jdbc.queryForObject(
                "SELECT id FROM cancellation_policies WHERE tenant_id = ? AND status = 'ACTIVE' LIMIT 1",
                UUID.class,
                tenantId
        );

        Instant now = Instant.now();
        String managerToken = sessions.createSession(new SessionPrincipal(
                managerId,
                "lessor_specs_author",
                List.of(new RoleGrant("MANAGER", "TENANT", tenantId)),
                now,
                now.plus(Duration.ofHours(2))
        ), Duration.ofHours(2));

        String createPayload = """
                {
                  "tenantId": "%s",
                  "sportCode": "PICKLEBALL",
                  "code": "PB_POST_SPECS_TEST_%s",
                  "name": "Cụm Sân Mái Vòm Mới Test Bài Viết",
                  "totalUnits": 3,
                  "basePrice": 240000,
                  "minPrice": 160000,
                  "maxPrice": 360000,
                  "depositPercent": 35,
                  "cancellationPolicyId": "%s",
                  "checkinMode": "QR_STAFF",
                  "description": "Bài viết chi tiết từ chủ sân: Cụm 3 sân mái vòm cách nhiệt mới khai trương.",
                  "specs": {
                    "surface": "Sơn Acrylic 7 lớp USAPA độ nảy chuẩn",
                    "lighting": "Đèn LED 650 Lux chống chói",
                    "dimensions": "13.41m × 6.10m, hành lang biên 3m",
                    "roofType": "Mái vòm thép tiền chế cao 10m",
                    "amenities": ["Mái che toàn phần", "Phòng tắm nóng lạnh", "Wi-Fi tốc độ cao"],
                    "highlights": ["Miễn phí nước lọc mát", "Có nhân viên ghép kèo tối"],
                    "venueRules": "Vui lòng đi giày đế bằng chuyên dụng."
                  }
                }
                """.formatted(tenantId, UUID.randomUUID().toString().substring(0, 6).toUpperCase(), policyId);

        String createdBody = mvc.perform(post("/api/v1/inventory/groups")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(createPayload))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String createdGroupId = json.readTree(createdBody).path("id").asText();
        assertFalse(createdGroupId.isBlank());

        mvc.perform(get("/api/v1/inventory/groups")
                        .header("Authorization", "Bearer " + managerToken)
                        .param("tenantId", tenantId.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.groupId=='%s')].description".formatted(createdGroupId))
                        .value(hasItem("Bài viết chi tiết từ chủ sân: Cụm 3 sân mái vòm cách nhiệt mới khai trương.")))
                .andExpect(jsonPath("$[?(@.groupId=='%s')].specs.surface".formatted(createdGroupId))
                        .value(hasItem("Sơn Acrylic 7 lớp USAPA độ nảy chuẩn")))
                .andExpect(jsonPath("$[?(@.groupId=='%s')].specs.roofType".formatted(createdGroupId))
                        .value(hasItem("Mái vòm thép tiền chế cao 10m")));

        // 3. Update description & specs via PATCH /api/v1/inventory/groups/{id}/settings
        String patchPayload = """
                {
                  "description": "Cập nhật bài viết mới: Đã bổ sung thảm giảm chấn và khu lounge điều hòa.",
                  "specs": {
                    "surface": "Sàn Laykold Gel Multi-Layer mới nâng cấp",
                    "lighting": "Đèn LED 700 Lux không bóng đổ",
                    "dimensions": "13.41m × 6.10m chuẩn giải đấu",
                    "roofType": "Nhà thi đấu có điều hòa",
                    "amenities": ["Phòng Lounge điều hòa", "Bãi ô tô miễn phí"],
                    "highlights": ["Sân vừa bảo trì tháng 11"],
                    "venueRules": "Không mang thức ăn có dầu mỡ vào sân."
                  }
                }
                """;
        mvc.perform(patch("/api/v1/inventory/groups/" + createdGroupId + "/settings")
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(patchPayload))
                .andExpect(status().isNoContent());

        mvc.perform(get("/api/v1/inventory/groups")
                        .header("Authorization", "Bearer " + managerToken)
                        .param("tenantId", tenantId.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.groupId=='%s')].description".formatted(createdGroupId))
                        .value(hasItem("Cập nhật bài viết mới: Đã bổ sung thảm giảm chấn và khu lounge điều hòa.")))
                .andExpect(jsonPath("$[?(@.groupId=='%s')].specs.surface".formatted(createdGroupId))
                        .value(hasItem("Sàn Laykold Gel Multi-Layer mới nâng cấp")))
                .andExpect(jsonPath("$[?(@.groupId=='%s')].specs.venueRules".formatted(createdGroupId))
                        .value(hasItem("Không mang thức ăn có dầu mỡ vào sân.")));
    }
}

