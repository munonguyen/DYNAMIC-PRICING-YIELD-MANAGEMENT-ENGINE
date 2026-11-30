package com.yieldengine.mongo;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.mongo.migration.PostgresToMongoMigrator;
import com.yieldengine.mongo.repository.AnnouncementReadMongoRepository;
import com.yieldengine.mongo.repository.AuditLogMongoRepository;
import com.yieldengine.mongo.repository.ChatConversationMongoRepository;
import com.yieldengine.mongo.repository.ChatMessageMongoRepository;
import com.yieldengine.mongo.repository.PlatformAnnouncementMongoRepository;
import com.yieldengine.mongo.repository.UserNotificationMongoRepository;
import com.yieldengine.record.account.NotificationCommand;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.AuditLogService;
import com.yieldengine.service.UserNotificationService;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.testcontainers.containers.MongoDBContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
@DisplayName("MongoDB Offload Integration Test (Chat, Audit Logs & User Notifications)")
class MongoOffloadIntegrationTest {

    @Container
    static final MongoDBContainer MONGO = new MongoDBContainer("mongo:7.0");

    @DynamicPropertySource
    static void registerMongoProps(DynamicPropertyRegistry registry) {
        registry.add("app.mongodb.enabled", () -> "true");
        registry.add("app.mongodb.migrate-from-postgres", () -> "true");
        registry.add("spring.data.mongodb.uri", MONGO::getConnectionString);
        registry.add("spring.data.mongodb.database", () -> "arenapulse_test");
    }

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired SessionStorePort sessions;
    @Autowired AuditLogService auditLogService;
    @Autowired UserNotificationService userNotificationService;
    @Autowired PostgresToMongoMigrator migrator;
    @Autowired ChatConversationMongoRepository chatConvRepo;
    @Autowired ChatMessageMongoRepository chatMsgRepo;
    @Autowired AuditLogMongoRepository auditRepo;
    @Autowired UserNotificationMongoRepository notifRepo;
    @Autowired PlatformAnnouncementMongoRepository announcementRepo;
    @Autowired AnnouncementReadMongoRepository announcementReadRepo;

    @Test
    void storesChatAuditAndNotificationsInMongoDbWithIdempotentMigration() throws Exception {
        UUID userId = jdbc.queryForObject("SELECT id FROM users ORDER BY created_at ASC LIMIT 1", UUID.class);
        UUID managerId = jdbc.queryForObject("SELECT id FROM users ORDER BY created_at DESC LIMIT 1", UUID.class);
        UUID tenantId = jdbc.queryForObject("SELECT id FROM tenants WHERE status = 'ACTIVE' ORDER BY created_at ASC LIMIT 1", UUID.class);
        assertNotNull(userId);
        assertNotNull(managerId);
        assertNotNull(tenantId);

        Instant now = Instant.now();
        String userToken = sessions.createSession(new SessionPrincipal(
                userId, "mongo_player", List.of(new RoleGrant("USER", "PLATFORM", null)), now, now.plus(Duration.ofHours(1))
        ), Duration.ofHours(1));
        String managerToken = sessions.createSession(new SessionPrincipal(
                managerId, "mongo_manager", List.of(new RoleGrant("MANAGER", "TENANT", tenantId)), now, now.plus(Duration.ofHours(1))
        ), Duration.ofHours(1));
        String adminToken = sessions.createSession(new SessionPrincipal(
                managerId, "mongo_admin", List.of(new RoleGrant("ADMIN", "PLATFORM", null)), now, now.plus(Duration.ofHours(1))
        ), Duration.ofHours(1));

        // 1. Chat: open conversation + customer sends message -> venue summary sees unreadCount=1 & lastMessageBody
        String openJson = """
                {"tenantId": "%s"}
                """.formatted(tenantId);
        String convResp = mvc.perform(post("/api/v1/conversations")
                        .header("Authorization", "Bearer " + userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(openJson))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        UUID convId = UUID.fromString(json.readTree(convResp).get("id").asText());

        mvc.perform(post("/api/v1/conversations/{id}/messages", convId)
                        .header("Authorization", "Bearer " + userToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body\": \"Xin chào sân, tối nay còn sân trống không?\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.body").value("Xin chào sân, tối nay còn sân trống không?"));

        mvc.perform(get("/api/v1/conversations/summaries")
                        .header("Authorization", "Bearer " + managerToken)
                        .param("tenantId", tenantId.toString()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == '%s')].unreadCount", convId).value(contains(1)))
                .andExpect(jsonPath("$[?(@.id == '%s')].lastMessageBody", convId)
                        .value(contains("Xin chào sân, tối nay còn sân trống không?")));

        // Manager reads messages -> venue unread resets to 0; manager replies -> customer unread becomes 1
        mvc.perform(get("/api/v1/conversations/{id}/messages", convId)
                        .header("Authorization", "Bearer " + managerToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$", hasSize(1)));

        mvc.perform(post("/api/v1/conversations/{id}/messages", convId)
                        .header("Authorization", "Bearer " + managerToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"body\": \"Dạ còn sân 02 lúc 19h30 anh nhé!\"}"))
                .andExpect(status().isCreated());

        mvc.perform(get("/api/v1/conversations/summaries")
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[?(@.id == '%s')].unreadCount", convId).value(contains(1)));

        assertTrue(chatConvRepo.existsById(convId.toString()));
        assertTrue(chatMsgRepo.count() >= 2);

        // 2. Audit Logs: record dotted detail key & query both Admin & Accountant audit endpoints from MongoDB
        String uniqueAction = "MONGO_AUDIT_" + UUID.randomUUID().toString().substring(0, 8).toUpperCase();
        auditLogService.record(
                managerId, "ADMIN", tenantId, uniqueAction, "TENANT", tenantId.toString(),
                Map.of("client.ip", "127.0.0.1", "source", "mongo-test")
        );
        mvc.perform(get("/api/v1/admin/audit-logs")
                        .header("Authorization", "Bearer " + adminToken)
                        .param("action", uniqueAction))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].action").value(uniqueAction))
                .andExpect(jsonPath("$[0].detailsJson", containsString("127.0.0.1")));

        mvc.perform(get("/api/v1/audit-logs")
                        .header("Authorization", "Bearer " + adminToken)
                        .param("action", uniqueAction))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.content[0].action").value(uniqueAction));

        assertTrue(auditRepo.count() >= 1);

        // 3. Per-Account & Role-Scoped User Notifications in MongoDB (no cross-user leakage + VI/EN + dedupe)
        String uniqueTitleVi = "Vé sân MongoDB " + UUID.randomUUID().toString().substring(0, 6);
        String uniqueTitleEn = "MongoDB Ticket " + UUID.randomUUID().toString().substring(0, 6);
        String dedupeKey = "ticket-mongo-" + UUID.randomUUID();
        NotificationCommand cmd = NotificationCommand.builder()
                .userId(userId)
                .roleScope("USER")
                .category("TICKET_QR")
                .priority("SUCCESS")
                .titleVi(uniqueTitleVi)
                .titleEn(uniqueTitleEn)
                .bodyVi("Sân 02 đã sẵn sàng check-in")
                .bodyEn("Court 02 is ready for check-in")
                .targetPage("schedule")
                .targetTab("TICKETS")
                .entityType("RESERVATION")
                .entityId(UUID.randomUUID().toString())
                .dedupeKey(dedupeKey)
                .forceAlways(true)
                .build();
        userNotificationService.notify(cmd);
        // Duplicate dedupeKey for same user must be ignored idempotently
        userNotificationService.notify(cmd);

        // Role-scoped query: USER sees it, MANAGER scope does not, other user does not, EN header uses titleEn
        String feedBody = mvc.perform(get("/api/v1/account/notifications")
                        .header("Authorization", "Bearer " + userToken)
                        .param("roleScope", "USER")
                        .param("unreadOnly", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount", greaterThanOrEqualTo(1)))
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        JsonNode items = json.readTree(feedBody).get("items");
        String createdNotifId = null;
        int matchCount = 0;
        for (JsonNode n : items) {
            if (uniqueTitleVi.equals(n.get("title").asText())) {
                matchCount++;
                createdNotifId = n.get("id").asText();
            }
        }
        assertEquals(1, matchCount, "Duplicate dedupeKey must not create 2 notifications");
        assertNotNull(createdNotifId, "Created notification not found in feedBody=" + feedBody);

        // Manager replying in step 1 also created a personal CHAT_MESSAGE notification for userId
        assertTrue(
                items.findValuesAsText("category").contains("CHAT_MESSAGE"),
                "Venue chat reply should automatically create a personal CHAT_MESSAGE notification for customer"
        );

        // English locale returns stored titleEn cleanly
        mvc.perform(get("/api/v1/account/notifications")
                        .header("Authorization", "Bearer " + userToken)
                        .header("Accept-Language", "en")
                        .param("roleScope", "USER")
                        .param("unreadOnly", "true"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.id == '%s')].title", createdNotifId).value(contains(uniqueTitleEn)));

        // Different roleScope does not leak USER notifications
        mvc.perform(get("/api/v1/account/notifications")
                        .header("Authorization", "Bearer " + userToken)
                        .param("roleScope", "MANAGER"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.id == '%s')]", createdNotifId).isEmpty());

        mvc.perform(patch("/api/v1/account/notifications/{id}/read", createdNotifId)
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.read").value(true));

        mvc.perform(post("/api/v1/account/notifications/read-all")
                        .header("Authorization", "Bearer " + userToken)
                        .param("roleScope", "USER"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(0));

        assertTrue(notifRepo.count() >= 1);

        // 4. Real Platform Announcements in MongoDB (per-user read tracking, zero guest unread)
        String annTitleVi = "Bảo trì sân số 03 tối nay " + UUID.randomUUID().toString().substring(0, 6);
        String annTitleEn = "Court 03 maintenance tonight " + UUID.randomUUID().toString().substring(0, 6);
        String annResp = mvc.perform(post("/api/v1/announcements")
                        .header("Authorization", "Bearer " + adminToken)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "locationId": "ALL",
                                  "venueName": "ArenaPulse Central",
                                  "city": "Hà Nội",
                                  "targetRoles": ["USER"],
                                  "category": "MAINTENANCE",
                                  "severity": "IMPORTANT",
                                  "pinned": true,
                                  "titleVi": "%s",
                                  "titleEn": "%s",
                                  "summaryVi": "Tạm đóng bảo trì hệ thống đèn LED từ 22:00 đến 23:00.",
                                  "summaryEn": "LED lighting maintenance from 22:00 to 23:00."
                                }
                                """.formatted(annTitleVi, annTitleEn)))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
        UUID annId = UUID.fromString(json.readTree(annResp).get("id").asText());

        // Anonymous guest always sees unreadCount = 0
        mvc.perform(get("/api/v1/announcements"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.unreadCount").value(0));

        // Signed-in USER sees unread=false in English, marks read -> userId unreadCount drops, manager stays untouched
        mvc.perform(get("/api/v1/announcements")
                        .header("Authorization", "Bearer " + userToken)
                        .header("Accept-Language", "en")
                        .param("role", "USER"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.id == '%s')].title", annId).value(contains(annTitleEn)))
                .andExpect(jsonPath("$.items[?(@.id == '%s')].read", annId).value(contains(false)));

        mvc.perform(patch("/api/v1/announcements/{id}/read", annId)
                        .header("Authorization", "Bearer " + userToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.read").value(true));

        mvc.perform(get("/api/v1/announcements")
                        .header("Authorization", "Bearer " + userToken)
                        .param("role", "USER"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[?(@.id == '%s')].read", annId).value(contains(true)));

        assertTrue(announcementRepo.existsById(annId.toString()));
        assertTrue(announcementReadRepo.count() >= 1);

        // 5. Re-running migrator must stay strictly idempotent
        long beforeMsgs = chatMsgRepo.count();
        long beforeAudit = auditRepo.count();
        long beforeNotif = notifRepo.count();
        long beforeAnn = announcementRepo.count();
        migrator.migrateExistingRecords();
        assertEquals(beforeMsgs, chatMsgRepo.count());
        assertEquals(beforeAudit, auditRepo.count());
        assertEquals(beforeNotif, notifRepo.count());
        assertEquals(beforeAnn, announcementRepo.count());
    }
}

