package com.yieldengine.mongo.migration;

import com.yieldengine.mongo.document.AnnouncementReadDocument;
import com.yieldengine.mongo.document.AuditLogDocument;
import com.yieldengine.mongo.document.ChatConversationDocument;
import com.yieldengine.mongo.document.ChatMessageDocument;
import com.yieldengine.mongo.document.PlatformAnnouncementDocument;
import com.yieldengine.mongo.document.UserNotificationDocument;
import com.yieldengine.repository.ConversationRepository;
import com.yieldengine.repository.custom.PostgresMongoBackfillRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;

/**
 * Idempotently backfills existing PostgreSQL chat, audit log, notification, and announcement
 * records into MongoDB in bounded batches when {@code app.mongodb.enabled=true} and
 * {@code app.mongodb.migrate-from-postgres=true}.
 */
@Slf4j
@Component
@ConditionalOnProperty(name = { "app.mongodb.enabled", "app.mongodb.migrate-from-postgres" }, havingValue = "true")
@RequiredArgsConstructor
public class PostgresToMongoMigrator {

    private static final int BATCH_SIZE = 500;

    private final ConversationRepository conversationRepository;
    private final PostgresMongoBackfillRepository backfillRepository;
    private final MongoTemplate mongoTemplate;

    @EventListener(ApplicationReadyEvent.class)
    public void migrateExistingRecords() {
        try {
            Map<String, Map<String, Instant>> readsByConversation = conversationRepository
                    .findAllConversationReadMarkers();
            int convCount = migrateInBatches(
                    (limit, offset) -> conversationRepository.findBackfillConversations(readsByConversation, limit,
                            offset),
                    ChatConversationDocument::getId,
                    ChatConversationDocument.class);
            int msgCount = migrateInBatches(
                    backfillRepository::findMessagesBatch,
                    ChatMessageDocument::getId,
                    ChatMessageDocument.class);
            int auditCount = migrateInBatches(
                    backfillRepository::findAuditLogsBatch,
                    AuditLogDocument::getId,
                    AuditLogDocument.class);
            int notifCount = migrateInBatches(
                    backfillRepository::findNotificationsBatch,
                    UserNotificationDocument::getId,
                    UserNotificationDocument.class);
            int annCount = migrateInBatches(
                    backfillRepository::findAnnouncementsBatch,
                    PlatformAnnouncementDocument::getId,
                    PlatformAnnouncementDocument.class);
            int annReadCount = migrateInBatches(
                    backfillRepository::findAnnouncementReadsBatch,
                    AnnouncementReadDocument::getId,
                    AnnouncementReadDocument.class);
            log.info(
                    "Postgres->MongoDB backfill completed: conversations={}, messages={}, auditLogs={}, notifications={}, announcements={}, announcementReads={}",
                    convCount, msgCount, auditCount, notifCount, annCount, annReadCount);
        } catch (Exception ex) {
            log.warn("Postgres->MongoDB backfill skipped or partially failed: {}", ex.getMessage());
        }
    }

    @FunctionalInterface
    private interface BatchFetcher<T> {
        List<T> fetch(int limit, int offset);
    }

    private <T> int migrateInBatches(
            BatchFetcher<T> fetcher,
            Function<T, String> idExtractor,
            Class<T> docClass) {
        int insertedTotal = 0;
        int offset = 0;
        while (true) {
            List<T> batch = fetcher.fetch(BATCH_SIZE, offset);
            if (batch.isEmpty()) {
                break;
            }
            insertedTotal += insertMissingBatch(batch, idExtractor, docClass);
            if (batch.size() < BATCH_SIZE) {
                break;
            }
            offset += batch.size();
        }
        return insertedTotal;
    }

    private <T> int insertMissingBatch(
            List<T> batch,
            Function<T, String> idExtractor,
            Class<T> docClass) {
        List<String> ids = batch.stream().map(idExtractor).toList();
        Set<String> existingIds = findExistingIds(ids, idExtractor, docClass);

        List<T> missing = batch.stream()
                .filter(doc -> !existingIds.contains(idExtractor.apply(doc)))
                .toList();
        if (missing.isEmpty()) {
            return 0;
        }
        Collection<T> inserted = mongoTemplate.insert(missing, docClass);
        return inserted.size();
    }

    private <T> Set<String> findExistingIds(
            List<String> ids,
            Function<T, String> idExtractor,
            Class<T> docClass) {
        Query query = Query.query(Criteria.where("_id").in(ids));
        query.fields().include("_id");
        return mongoTemplate.find(query, docClass).stream()
                .map(idExtractor)
                .filter(Objects::nonNull)
                .collect(Collectors.toCollection(HashSet::new));
    }}

    
    
        
        
    