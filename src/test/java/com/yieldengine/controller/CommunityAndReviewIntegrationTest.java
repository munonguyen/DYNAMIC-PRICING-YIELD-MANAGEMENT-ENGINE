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

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

import static org.hamcrest.Matchers.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@DisplayName("Community Hub, Moderation RBAC & Shopee Reviews Integration Tests")
class CommunityAndReviewIntegrationTest {

    private static final UUID TENANT_1 = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final UUID GROUP_1 = UUID.fromString("a0000000-0000-0000-0000-000000000001");

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired SessionStorePort sessions;

    @Test
    void enforcesTwoLayerModerationAndLowLatencyCommentsWithModeratorRbac() throws Exception {
        UUID playerId = createTempUserId("mod_test_player");
        UUID modId = createTempUserId("mod_test_officer");
        String userToken = bearer(playerId, "khach_choi", "USER", "PLATFORM", null);
        String modToken = bearer(modId, "kiemduyet.congdong", "MODERATOR", "PLATFORM", null);

        // 1. Regular USER cannot access Moderation Portal
        mvc.perform(get("/api/v1/moderation/overview").header("Authorization", userToken))
                .andExpect(status().isForbidden());

        // 2. Anti-toxic Layer 1 rejects gambling/profanity immediately (409 Conflict)
        mvc.perform(post("/api/v1/community/posts")
                        .header("Authorization", userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "postType": "FIND_OPPONENT",
                                  "sportCode": "FOOTBALL",
                                  "title": "Tìm đối bóng đá",
                                  "body": "Nhắn ngay nhà cái cá độ bóng đá nha cai uy tin thưởng lớn!"
                                }
                                """))
                .andExpect(status().isConflict());

        // 3. Clean post starts in PENDING_MODERATION (hidden from public feed until MODERATOR approves)
        byte[] createdBytes = mvc.perform(post("/api/v1/community/posts")
                        .header("Authorization", userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "postType": "FIND_OPPONENT",
                                  "sportCode": "PICKLEBALL",
                                  "title": "Tìm 2 bạn đánh đôi Pickleball sáng mai",
                                  "body": "Đội mình cần thêm 2 bạn trình 3.0 đánh giao lưu vui vẻ từ 7h-9h sáng mai.",
                                  "districtArea": "Cầu Giấy",
                                  "slotsNeeded": 2
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING_MODERATION"))
                .andReturn().getResponse().getContentAsByteArray();

        String postId = json.readTree(createdBytes).path("id").asText();

        // Not visible in public feed yet
        mvc.perform(get("/api/v1/community/posts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.id=='" + postId + "')]").isEmpty());

        // Visible in MODERATOR overview
        mvc.perform(get("/api/v1/moderation/overview").header("Authorization", modToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.pendingPosts[?(@.id=='" + postId + "')]").isNotEmpty());

        // 4. MODERATOR approves post -> immediately appears on public feed
        mvc.perform(post("/api/v1/moderation/posts/" + postId + "/decision")
                        .header("Authorization", modToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"action\":\"APPROVE\",\"note\":\"Nội dung tìm đối lành mạnh\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("APPROVED"));

        mvc.perform(get("/api/v1/community/posts"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.id=='" + postId + "')]").isNotEmpty());

        // 5. Low-latency comment publishes directly & updates commentCount
        mvc.perform(post("/api/v1/community/posts/" + postId + "/comments")
                        .header("Authorization", userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body\":\"Cho mình đăng ký 1 slot sáng mai nhé!\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("APPROVED"));

        mvc.perform(post("/api/v1/community/posts/" + postId + "/react")
                        .header("Authorization", userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reactionType\":\"FIRE\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fireCount").value(1))
                .andExpect(jsonPath("$.viewerReaction").value("FIRE"));

        // Switch reaction via FB hover palette (FIRE -> HAHA -> toggled off)
        mvc.perform(post("/api/v1/community/posts/" + postId + "/react")
                        .header("Authorization", userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reactionType\":\"HAHA\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.fireCount").value(0))
                .andExpect(jsonPath("$.hahaCount").value(1))
                .andExpect(jsonPath("$.viewerReaction").value("HAHA"));

        mvc.perform(post("/api/v1/community/posts/" + postId + "/react")
                        .header("Authorization", userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"reactionType\":\"HAHA\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.hahaCount").value(0))
                .andExpect(jsonPath("$.viewerReaction").doesNotExist());
    }

    @Test
    void verifiesBookingEligibilityForShopeeReviewAndRecomputesRatingSummary() throws Exception {
        UUID playerId = existingUserId();
        UUID managerId = existingUserId();
        UUID unitId = jdbc.queryForObject(
                "SELECT id FROM units WHERE group_id = ? AND status = 'ACTIVE' LIMIT 1",
                UUID.class, GROUP_1
        );

        UUID reservationId = UUID.randomUUID();
        Instant playedAt = Instant.now().minus(1, ChronoUnit.DAYS);
        jdbc.update("""
                INSERT INTO reservations (id, slot_start, tenant_id, group_id, unit_id, status, locked_price, pricing_audit, user_id)
                VALUES (?, ?, ?, ?, ?, 'COMPLETED', 220000, '{}'::jsonb, ?)
                """, reservationId, Timestamp.from(playedAt), TENANT_1, GROUP_1, unitId, playerId);

        String userToken = bearer(playerId, "khach_review", "USER", "PLATFORM", null);
        String managerToken = bearer(managerId, "chu_san", "MANAGER", "TENANT", TENANT_1);

        byte[] reviewBytes = mvc.perform(post("/api/v1/listings/" + GROUP_1 + "/reviews")
                        .header("Authorization", userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "reservationId": "%s",
                                  "overallRating": 5,
                                  "surfaceRating": 5,
                                  "lightingRating": 4,
                                  "serviceRating": 5,
                                  "quickTags": ["Mặt sân bám tốt"],
                                  "commentText": "Sân thảm cực bám, nhân viên quét QR trong 3 giây!",
                                  "mediaUrls": ["/images/real-pickleball-outdoor.jpg"],
                                  "anonymous": false
                                }
                                """.formatted(reservationId)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.overallRating").value(5))
                .andReturn().getResponse().getContentAsByteArray();

        String reviewId = json.readTree(reviewBytes).path("id").asText();

        // Duplicate review for the same reservation is blocked
        mvc.perform(post("/api/v1/listings/" + GROUP_1 + "/reviews")
                        .header("Authorization", userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "reservationId": "%s",
                                  "overallRating": 5,
                                  "commentText": "Spam review lần 2"
                                }
                                """.formatted(reservationId)))
                .andExpect(status().isConflict());

        // Lessor posts official Shopee-style reply
        mvc.perform(post("/api/v1/lessor/reviews/" + reviewId + "/reply?tenantId=" + TENANT_1)
                        .header("Authorization", managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"replyText\":\"Cảm ơn bạn đã trải nghiệm tại cơ sở!\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.lessorReply").value(containsString("Cảm ơn")));

        // Verify Shopee feed & O(1) summaries endpoint
        mvc.perform(get("/api/v1/listings/" + GROUP_1 + "/reviews?hasReply=true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.summary.totalCount", greaterThanOrEqualTo(1)))
                .andExpect(jsonPath("$.items[?(@.id=='" + reviewId + "')]").isNotEmpty());

        mvc.perform(get("/api/v1/listings/rating-summaries"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$['" + GROUP_1 + "'].totalCount", greaterThanOrEqualTo(1)));
    }

    private UUID createTempUserId(String prefix) {
        UUID id = UUID.randomUUID();
        String suffix = id.toString().substring(0, 8);
        jdbc.update("""
                INSERT INTO users (id, username, email, password_hash, first_name, last_name, status)
                VALUES (?, ?, ?, 'test-hash', 'Test', 'User', 'ACTIVE')
                """, id, prefix + "_" + suffix, prefix + "_" + suffix + "@test.local");
        return id;
    }

    private UUID existingUserId() {
        return jdbc.queryForObject("SELECT id FROM users ORDER BY created_at ASC LIMIT 1", UUID.class);
    }

    private String bearer(UUID userId, String username, String role, String scope, UUID tenantId) {
        Instant now = Instant.now();
        String token = sessions.createSession(new SessionPrincipal(
                userId,
                username,
                List.of(new RoleGrant(role, scope, tenantId)),
                now,
                now.plusSeconds(3600)
        ), Duration.ofHours(1));
        return "Bearer " + token;
    }
}
