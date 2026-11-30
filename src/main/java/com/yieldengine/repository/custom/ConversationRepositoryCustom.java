package com.yieldengine.repository.custom;

import com.yieldengine.mongo.document.ChatConversationDocument;
import com.yieldengine.record.ops.ConversationSummaryResponse;
import org.springframework.data.domain.Pageable;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Custom PostgreSQL read operations for conversation inbox summaries and MongoDB backfill.
 */
public interface ConversationRepositoryCustom {

    List<ConversationSummaryResponse> findConversationSummaries(
            UUID viewerUserId,
            UUID venueTenantId,
            Pageable pageable
    );

    Map<String, Map<String, Instant>> findAllConversationReadMarkers();

    List<ChatConversationDocument> findBackfillConversations(
            Map<String, Map<String, Instant>> readsByConversation,
            int limit,
            int offset
    );
}

