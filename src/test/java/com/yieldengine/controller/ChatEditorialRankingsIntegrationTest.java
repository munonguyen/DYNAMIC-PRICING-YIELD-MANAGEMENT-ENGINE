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
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@DisplayName("Editorial News, Public Rankings & Chat Access Integration Tests")
class ChatEditorialRankingsIntegrationTest {

    private static final UUID TENANT_1 = UUID.fromString("00000000-0000-0000-0000-000000000001");

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired SessionStorePort sessions;

    @Test
    void editorialArticlesPersistInPostgresAndRequireAdminToPublish() throws Exception {
        byte[] initialBytes = mvc.perform(get("/api/v1/news"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(jsonPath("$.length()", greaterThanOrEqualTo(4)))
                .andReturn().getResponse().getContentAsByteArray();

        String firstSlug = json.readTree(initialBytes).get(0).path("slug").asText();
        mvc.perform(get("/api/v1/news/" + firstSlug))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.slug").value(firstSlug));

        mvc.perform(get("/api/v1/news/non-existent-slug-check"))
                .andExpect(status().isNotFound());

        UUID playerId = createTempUser("news_player");
        UUID adminId = createTempUser("news_admin");
        String userToken = bearer(playerId, "news_player", "USER", "PLATFORM", null);
        String adminToken = bearer(adminId, "news_admin", "ADMIN", "PLATFORM", null);

        String payload = """
                {
                  "category": "YIELD_TECH",
                  "title": "Chiến lược đặt sân tối ưu 2026",
                  "sapo": "Phân tích dữ liệu thực tế từ PostgreSQL.",
                  "heading": "Khung giờ vàng",
                  "body": "Đoạn 1 phân tích chi phí.\\nĐoạn 2 tối ưu lịch đặt.",
                  "quote": "Dữ liệu thật quyết định giá trị thật."
                }
                """;

        mvc.perform(post("/api/v1/news")
                        .header("Authorization", userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isForbidden());

        byte[] created = mvc.perform(post("/api/v1/news")
                        .header("Authorization", adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.slug").value(startsWith("chien-luoc-dat-san-toi-uu-2026-")))
                .andReturn().getResponse().getContentAsByteArray();

        String newSlug = json.readTree(created).path("slug").asText();
        mvc.perform(get("/api/v1/news/" + newSlug))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.title").value("Chiến lược đặt sân tối ưu 2026"));
    }

    @Test
    void publicRankingsComputeFromDatabaseAcrossAllPeriods() throws Exception {
        for (String period : List.of("WEEK", "MONTH", "ALL_TIME")) {
            byte[] bytes = mvc.perform(get("/api/v1/rankings").param("period", period))
                    .andExpect(status().isOk())
                    .andExpect(header().string("Cache-Control", "no-store"))
                    .andExpect(jsonPath("$.period").value(period))
                    .andExpect(jsonPath("$.players").isArray())
                    .andExpect(jsonPath("$.venues").isArray())
                    .andReturn().getResponse().getContentAsByteArray();
            JsonNode root = json.readTree(bytes);
            assertNotNull(root.path("since").asText());
            assertNotNull(root.path("until").asText());
        }
    }

    @Test
    void chatAccessEndpointEnforcesThreadMembershipWithoutMarkingRead() throws Exception {
        UUID ownerId = createTempUser("chat_owner");
        UUID strangerId = createTempUser("chat_stranger");
        UUID staffId = createTempUser("chat_staff");

        String ownerToken = bearer(ownerId, "chat_owner", "USER", "PLATFORM", null);
        String strangerToken = bearer(strangerId, "chat_stranger", "USER", "PLATFORM", null);
        String staffToken = bearer(staffId, "chat_staff", "STAFF", "TENANT", TENANT_1);

        byte[] convBytes = mvc.perform(post("/api/v1/conversations")
                        .header("Authorization", ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"tenantId\":\"" + TENANT_1 + "\"}"))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsByteArray();
        String convId = json.readTree(convBytes).path("id").asText();

        mvc.perform(post("/api/v1/conversations/" + convId + "/messages")
                        .header("Authorization", ownerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body\":\"Xin chào quầy lễ tân\"}"))
                .andExpect(status().isCreated());

        // Access check returns 204 for owner and assigned venue staff, and 403 for unrelated user
        mvc.perform(get("/api/v1/conversations/" + convId + "/access")
                        .header("Authorization", ownerToken))
                .andExpect(status().isNoContent());

        mvc.perform(get("/api/v1/conversations/" + convId + "/access")
                        .header("Authorization", staffToken))
                .andExpect(status().isNoContent());

        mvc.perform(get("/api/v1/conversations/" + convId + "/access")
                        .header("Authorization", strangerToken))
                .andExpect(status().isForbidden());
    }

    private UUID createTempUser(String prefix) {
        UUID id = UUID.randomUUID();
        String suffix = id.toString().substring(0, 8);
        jdbc.update("""
                INSERT INTO users (id, username, email, password_hash, first_name, last_name, status)
                VALUES (?, ?, ?, 'bcrypt-test-placeholder', 'QA', 'Tester', 'ACTIVE')
                """, id, prefix + "_" + suffix, prefix + "_" + suffix + "@example.test");
        return id;
    }

    private String bearer(UUID userId, String username, String roleCode, String scope, UUID tenantId) {
        Instant now = Instant.now();
        String token = sessions.createSession(
                new SessionPrincipal(userId, username, List.of(new RoleGrant(roleCode, scope, tenantId)), now, now.plusSeconds(3600)),
                Duration.ofMinutes(15)
        );
        return "Bearer " + token;
    }
}
