package com.yieldengine.repository.custom;

import com.yieldengine.mongo.document.AnnouncementReadDocument;
import com.yieldengine.mongo.document.AuditLogDocument;
import com.yieldengine.mongo.document.ChatMessageDocument;
import com.yieldengine.mongo.document.PlatformAnnouncementDocument;
import com.yieldengine.mongo.document.UserNotificationDocument;

import java.util.List;

/**
 * Custom PostgreSQL batch read queries used for idempotent Postgres-to-MongoDB backfill.
 */
public interface PostgresMongoBackfillRepository {

    List<ChatMessageDocument> findMessagesBatch(int limit, int offset);

    List<AuditLogDocument> findAuditLogsBatch(int limit, int offset);

    List<UserNotificationDocument> findNotificationsBatch(int limit, int offset);

    List<PlatformAnnouncementDocument> findAnnouncementsBatch(int limit, int offset);

    List<AnnouncementReadDocument> findAnnouncementReadsBatch(int limit, int offset);
}

