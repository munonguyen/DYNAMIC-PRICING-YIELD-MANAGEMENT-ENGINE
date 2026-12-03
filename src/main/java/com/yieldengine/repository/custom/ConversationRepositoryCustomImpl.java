package com.yieldengine.repository.custom;

import com.yieldengine.i18n.Messages;
import com.yieldengine.mongo.document.ChatConversationDocument;
import com.yieldengine.mongo.store.MongoChatStore;
import com.yieldengine.record.ops.ConversationSummaryResponse;
import com.yieldengine.utils.CommonTextAndPageUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.jdbc.core.namedparam.MapSqlParameterSource;
import org.springframework.jdbc.core.namedparam.NamedParameterJdbcTemplate;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class ConversationRepositoryCustomImpl implements ConversationRepositoryCustom {

    private static final String BASE_SUMMARY_SELECT = """
            SELECT c.id, c.tenant_id, t.name AS venue_name, c.user_id, c.booking_id, c.status, c.last_message_at,
                   COALESCE(NULLIF(BTRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), u.username, :defaultCustomerName) AS customer_name,
                   COALESCE(u.phone, '') AS customer_phone,
                   lm.body AS last_message_body,
                   lm.sender_role AS last_sender_role,
                   COALESCE((
                       SELECT COUNT(*)
                       FROM messages m
                       LEFT JOIN conversation_reads cr ON cr.conversation_id = m.conversation_id AND cr.user_id = :viewerUserId
                       WHERE m.conversation_id = c.id
                         AND m.sender_user_id <> :viewerUserId
                         AND (cr.last_read_at IS NULL OR m.created_at > cr.last_read_at)
                   ), 0) AS unread_count
            FROM conversations c
            JOIN tenants t ON t.id = c.tenant_id
            JOIN users u ON u.id = c.user_id
            LEFT JOIN LATERAL (
                SELECT m2.body, m2.sender_role
                FROM messages m2
                WHERE m2.conversation_id = c.id
                ORDER BY m2.created_at DESC, m2.id DESC
                LIMIT 1
            ) lm ON true
            """;

    private static final String SUMMARY_BY_TENANT_SQL = BASE_SUMMARY_SELECT + """
            WHERE c.tenant_id = :scopeId
            ORDER BY COALESCE(c.last_message_at, c.created_at) DESC
            LIMIT :limit OFFSET :offset
            """;

    private static final String SUMMARY_BY_USER_SQL = BASE_SUMMARY_SELECT + """
            WHERE c.user_id = :scopeId
            ORDER BY COALESCE(c.last_message_at, c.created_at) DESC
            LIMIT :limit OFFSET :offset
            """;

    private static final String BACKFILL_CONVERSATIONS_SQL = """
            SELECT c.id::text AS id, c.tenant_id::text AS tenant_id, t.name AS venue_name,
                   c.user_id::text AS user_id,
                   COALESCE(NULLIF(BTRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), u.username, :defaultCustomerName) AS customer_name,
                   COALESCE(u.phone, '') AS customer_phone,
                   c.booking_id::text AS booking_id, c.status, c.last_message_at, c.created_at,
                   lm.body AS last_message_body, lm.sender_role AS last_sender_role,
                   COALESCE((
                       SELECT COUNT(*)
                       FROM messages m
                       LEFT JOIN conversation_reads cr ON cr.conversation_id = m.conversation_id AND cr.user_id = c.user_id
                       WHERE m.conversation_id = c.id AND m.sender_user_id <> c.user_id
                         AND (cr.last_read_at IS NULL OR m.created_at > cr.last_read_at)
                   ), 0) AS customer_unread,
                   COALESCE((
                       SELECT COUNT(*)
                       FROM messages m
                       WHERE m.conversation_id = c.id AND m.sender_user_id = c.user_id
                         AND m.created_at > COALESCE((
                             SELECT MAX(cr.last_read_at)
                             FROM conversation_reads cr
                             WHERE cr.conversation_id = c.id AND cr.user_id <> c.user_id
                         ), TO_TIMESTAMP(0))
                   ), 0) AS venue_unread
            FROM conversations c
            JOIN tenants t ON t.id = c.tenant_id
            JOIN users u ON u.id = c.user_id
            LEFT JOIN LATERAL (
                SELECT m2.body, m2.sender_role
                FROM messages m2 WHERE m2.conversation_id = c.id
                ORDER BY m2.created_at DESC, m2.id DESC LIMIT 1
            ) lm ON true
            ORDER BY c.created_at ASC, c.id ASC
            LIMIT :limit OFFSET :offset
            """;

    private final NamedParameterJdbcTemplate jdbc;

    @Override
    public List<ConversationSummaryResponse> findConversationSummaries(
            UUID viewerUserId,
            UUID venueTenantId,
            Pageable pageable
    ) {
        String sql = venueTenantId != null ? SUMMARY_BY_TENANT_SQL : SUMMARY_BY_USER_SQL;
        UUID scopeId = venueTenantId != null ? venueTenantId : viewerUserId;
        var params = new MapSqlParameterSource()
                .addValue("viewerUserId", viewerUserId)
                .addValue("scopeId", scopeId)
                .addValue("defaultCustomerName", Messages.get("common.guest_customer"))
                .addValue("limit", pageable.getPageSize())
                .addValue("offset", pageable.getOffset());
        return jdbc.query(sql, params, (rs, idx) -> mapSummaryRow(rs));
    }

    @Override
    public Map<String, Map<String, Instant>> findAllConversationReadMarkers() {
        Map<String, Map<String, Instant>> map = new HashMap<>();
        jdbc.getJdbcOperations().query(
                "SELECT conversation_id::text AS conv_id, user_id::text AS user_id, last_read_at FROM conversation_reads",
                rs -> {
                    Timestamp ts = rs.getTimestamp("last_read_at");
                    if (ts != null) {
                        map.computeIfAbsent(rs.getString("conv_id"), ignored -> new HashMap<>())
                                .put(rs.getString("user_id"), ts.toInstant());
                    }
                }
        );
        return map;
    }

    @Override
    public List<ChatConversationDocument> findBackfillConversations(
            Map<String, Map<String, Instant>> readsByConversation,
            int limit,
            int offset
    ) {
        var params = new MapSqlParameterSource()
                .addValue("defaultCustomerName", MongoChatStore.defaultCustomerName())
                .addValue("limit", limit)
                .addValue("offset", offset);
        return jdbc.query(BACKFILL_CONVERSATIONS_SQL, params, (rs, idx) -> {
            String id = rs.getString("id");
            String userId = rs.getString("user_id");

            Map<String, Long> unread = new HashMap<>();
            unread.put(userId, rs.getLong("customer_unread"));
            unread.put(MongoChatStore.VENUE_UNREAD_BUCKET, rs.getLong("venue_unread"));

            Map<String, Instant> lastReadByUser = readsByConversation.getOrDefault(id, Map.of());
            Timestamp lastTs = rs.getTimestamp("last_message_at");
            Timestamp createdTs = rs.getTimestamp("created_at");

            return ChatConversationDocument.builder()
                    .id(id)
                    .tenantId(rs.getString("tenant_id"))
                    .venueName(rs.getString("venue_name"))
                    .userId(userId)
                    .customerName(rs.getString("customer_name"))
                    .customerPhoneLast4(CommonTextAndPageUtils.extractPhoneLast4(rs.getString("customer_phone")))
                    .bookingId(rs.getString("booking_id"))
                    .status(rs.getString("status"))
                    .lastMessageAt(lastTs != null ? lastTs.toInstant() : null)
                    .createdAt(createdTs != null ? createdTs.toInstant() : Instant.now())
                    .lastMessageBody(rs.getString("last_message_body"))
                    .lastSenderRole(rs.getString("last_sender_role"))
                    .lastReadAtByUser(new HashMap<>(lastReadByUser))
                    .unreadCountByUser(unread)
                    .build();
        });
    }

    private static ConversationSummaryResponse mapSummaryRow(ResultSet rs) throws SQLException {
        String bookingStr = rs.getString("booking_id");
        Timestamp lastTs = rs.getTimestamp("last_message_at");
        return new ConversationSummaryResponse(
                UUID.fromString(rs.getString("id")),
                UUID.fromString(rs.getString("tenant_id")),
                rs.getString("venue_name"),
                UUID.fromString(rs.getString("user_id")),
                rs.getString("customer_name"),
                CommonTextAndPageUtils.extractPhoneLast4(rs.getString("customer_phone")),
                bookingStr != null ? UUID.fromString(bookingStr) : null,
                rs.getString("status"),
                lastTs != null ? lastTs.toInstant() : null,
                rs.getString("last_message_body"),
                rs.getString("last_sender_role"),
                rs.getLong("unread_count")
        );
    }
}

