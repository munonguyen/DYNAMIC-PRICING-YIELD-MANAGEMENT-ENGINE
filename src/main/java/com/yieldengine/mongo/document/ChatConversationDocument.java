package com.yieldengine.mongo.document;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

/**
 * Denormalized conversation thread stored in MongoDB {@code chat_conversations}.
 * Embeds last message preview and per-user unread counters to serve inbox summaries in a single query.
 */
@Document(collection = "chat_conversations")
@CompoundIndexes({
        @CompoundIndex(name = "uq_conv_thread", def = "{'tenantId': 1, 'userId': 1, 'bookingId': 1}", unique = true),
        @CompoundIndex(name = "idx_conv_tenant_last", def = "{'tenantId': 1, 'lastMessageAt': -1, 'createdAt': -1}"),
        @CompoundIndex(name = "idx_conv_user_last", def = "{'userId': 1, 'lastMessageAt': -1, 'createdAt': -1}")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ChatConversationDocument {

    @Id
    private String id;

    private String tenantId;
    private String venueName;
    private String userId;
    private String customerName;
    private String customerPhoneLast4;
    private String bookingId;

    @Builder.Default
    private String status = "OPEN";

    private Instant lastMessageAt;
    private Instant createdAt;
    private String lastMessageBody;
    private String lastSenderRole;

    @Builder.Default
    private Map<String, Instant> lastReadAtByUser = new HashMap<>();

    @Builder.Default
    private Map<String, Long> unreadCountByUser = new HashMap<>();
}

