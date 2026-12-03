package com.yieldengine.repository.custom;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.i18n.Messages;
import com.yieldengine.mongo.document.AnnouncementReadDocument;
import com.yieldengine.mongo.document.AuditLogDocument;
import com.yieldengine.mongo.document.ChatMessageDocument;
import com.yieldengine.mongo.document.PlatformAnnouncementDocument;
import com.yieldengine.mongo.document.UserNotificationDocument;
import com.yieldengine.mongo.store.MongoAnnouncementStore;
import com.yieldengine.mongo.store.MongoAuditLogStore;
import com.yieldengine.utils.CommonTextAndPageUtils;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Map;

@Slf4j
@Repository
@RequiredArgsConstructor
public class PostgresMongoBackfillRepositoryImpl implements PostgresMongoBackfillRepository {

    private static final TypeReference<Map<String, Object>> MAP_TYPE = new TypeReference<>() {};

    private final JdbcTemplate jdbcTemplate;
    private final ObjectMapper objectMapper;

    @Override
    public List<ChatMessageDocument> findMessagesBatch(int limit, int offset) {
        String sql = """
                SELECT id::text AS id, conversation_id::text AS conversation_id,
                       sender_user_id::text AS sender_user_id, sender_role, body, created_at
                FROM messages
                ORDER BY created_at ASC, id ASC
                LIMIT ? OFFSET ?
                """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> ChatMessageDocument.builder()
                .id(rs.getString("id"))
                .conversationId(rs.getString("conversation_id"))
                .senderUserId(rs.getString("sender_user_id"))
                .senderRole(rs.getString("sender_role"))
                .body(rs.getString("body"))
                .createdAt(toInstantOrNow(rs.getTimestamp("created_at")))
                .build(), limit, offset);
    }

    @Override
    public List<AuditLogDocument> findAuditLogsBatch(int limit, int offset) {
        String sql = """
                SELECT a.id::text AS id, a.actor_user_id::text AS actor_user_id,
                       COALESCE(u.username, ?) AS actor_username,
                       COALESCE(a.actor_role, ?) AS actor_role,
                       a.tenant_id::text AS tenant_id,
                       COALESCE(t.name, ?) AS tenant_name,
                       a.action, a.entity_type, a.entity_id, a.ip_address,
                       a.details::text AS details_json, a.created_at
                FROM audit_logs a
                LEFT JOIN users u ON u.id = a.actor_user_id
                LEFT JOIN tenants t ON t.id = a.tenant_id
                ORDER BY a.created_at ASC, a.id ASC
                LIMIT ? OFFSET ?
                """;
        return jdbcTemplate.query(
                sql,
                (rs, rowNum) -> AuditLogDocument.builder()
                        .id(rs.getString("id"))
                        .actorUserId(rs.getString("actor_user_id"))
                        .actorUsername(rs.getString("actor_username"))
                        .actorRole(rs.getString("actor_role"))
                        .tenantId(rs.getString("tenant_id"))
                        .tenantName(rs.getString("tenant_name"))
                        .action(rs.getString("action"))
                        .entityType(rs.getString("entity_type"))
                        .entityId(rs.getString("entity_id"))
                        .ipAddress(rs.getString("ip_address"))
                        .details(parseJsonMap(rs.getString("details_json")))
                        .createdAt(toInstantOrNow(rs.getTimestamp("created_at")))
                        .build(),
                MongoAuditLogStore.DEFAULT_ACTOR_USERNAME,
                MongoAuditLogStore.DEFAULT_ACTOR_ROLE,
                MongoAuditLogStore.defaultPlatformTenantName(),
                limit,
                offset
        );
    }

    @Override
    public List<UserNotificationDocument> findNotificationsBatch(int limit, int offset) {
        String sql = """
                SELECT id::text AS id, user_id::text AS user_id, role_scope, category, priority,
                       title, title_en, body, body_en, reservation_id::text AS reservation_id,
                       target_page, target_tab, entity_type, entity_id, dedupe_key,
                       is_read, read_at, created_at
                FROM user_notifications
                ORDER BY created_at ASC, id ASC
                LIMIT ? OFFSET ?
                """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> UserNotificationDocument.builder()
                .id(rs.getString("id"))
                .userId(rs.getString("user_id"))
                .roleScope(CommonTextAndPageUtils.resolveFirstNonBlank(rs.getString("role_scope"), "USER"))
                .category(rs.getString("category"))
                .priority(CommonTextAndPageUtils.resolveFirstNonBlank(rs.getString("priority"), "INFO"))
                .title(rs.getString("title"))
                .titleEn(rs.getString("title_en"))
                .body(rs.getString("body"))
                .bodyEn(rs.getString("body_en"))
                .reservationId(rs.getString("reservation_id"))
                .targetPage(rs.getString("target_page"))
                .targetTab(rs.getString("target_tab"))
                .entityType(rs.getString("entity_type"))
                .entityId(rs.getString("entity_id"))
                .dedupeKey(rs.getString("dedupe_key"))
                .read(rs.getBoolean("is_read"))
                .readAt(toNullableInstant(rs.getTimestamp("read_at")))
                .createdAt(toInstantOrNow(rs.getTimestamp("created_at")))
                .build(), limit, offset);
    }

    @Override
    public List<PlatformAnnouncementDocument> findAnnouncementsBatch(int limit, int offset) {
        String sql = """
                SELECT id::text AS id, tenant_id::text AS tenant_id, location_id, venue_name, city,
                       target_roles, category, severity, pinned, title_vi, title_en, summary_vi, summary_en,
                       effective_window, related_sport_code, action_label, action_target_page,
                       author_user_id::text AS author_user_id, author_name, active_from, expires_at, created_at
                FROM platform_announcements
                ORDER BY created_at ASC, id ASC
                LIMIT ? OFFSET ?
                """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> PlatformAnnouncementDocument.builder()
                .id(rs.getString("id"))
                .tenantId(rs.getString("tenant_id"))
                .locationId(CommonTextAndPageUtils.resolveFirstNonBlank(rs.getString("location_id"), "ALL"))
                .venueName(rs.getString("venue_name"))
                .city(CommonTextAndPageUtils.resolveFirstNonBlank(rs.getString("city"), Messages.get("announcement.default_city")))
                .targetRoles(MongoAnnouncementStore.parseRolesCsv(rs.getString("target_roles")))
                .category(rs.getString("category"))
                .severity(CommonTextAndPageUtils.resolveFirstNonBlank(rs.getString("severity"), "INFO"))
                .pinned(rs.getBoolean("pinned"))
                .titleVi(rs.getString("title_vi"))
                .titleEn(rs.getString("title_en"))
                .summaryVi(rs.getString("summary_vi"))
                .summaryEn(rs.getString("summary_en"))
                .effectiveWindow(rs.getString("effective_window"))
                .relatedSportCode(rs.getString("related_sport_code"))
                .actionLabel(rs.getString("action_label"))
                .actionTargetPage(rs.getString("action_target_page"))
                .authorUserId(rs.getString("author_user_id"))
                .authorName(rs.getString("author_name"))
                .activeFrom(toInstantOrNow(rs.getTimestamp("active_from")))
                .expiresAt(toNullableInstant(rs.getTimestamp("expires_at")))
                .createdAt(toInstantOrNow(rs.getTimestamp("created_at")))
                .build(), limit, offset);
    }

    @Override
    public List<AnnouncementReadDocument> findAnnouncementReadsBatch(int limit, int offset) {
        String sql = """
                SELECT (user_id::text || ':' || announcement_id::text) AS id,
                       user_id::text AS user_id,
                       announcement_id::text AS announcement_id,
                       read_at
                FROM announcement_reads
                ORDER BY read_at ASC, user_id ASC, announcement_id ASC
                LIMIT ? OFFSET ?
                """;
        return jdbcTemplate.query(sql, (rs, rowNum) -> AnnouncementReadDocument.builder()
                .id(rs.getString("id"))
                .userId(rs.getString("user_id"))
                .announcementId(rs.getString("announcement_id"))
                .readAt(toInstantOrNow(rs.getTimestamp("read_at")))
                .build(), limit, offset);
    }

    private Map<String, Object> parseJsonMap(String json) {
        if (json == null || json.isBlank()) {
            return Map.of();
        }
        try {
            return objectMapper.readValue(json, MAP_TYPE);
        } catch (Exception ex) {
            log.debug("Failed to parse PostgreSQL audit details JSON during backfill: {}", ex.getMessage());
            return Map.of();
        }
    }

    private static Instant toInstantOrNow(Timestamp ts) {
        return ts != null ? ts.toInstant() : Instant.now();
    }

    private static Instant toNullableInstant(Timestamp ts) {
        return ts != null ? ts.toInstant() : null;
    }
}

