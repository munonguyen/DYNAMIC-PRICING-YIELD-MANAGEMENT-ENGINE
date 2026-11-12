package com.yieldengine.mongo.document;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

/**
 * Platform and tenant audit log stored in MongoDB {@code audit_logs} with a 180-day TTL index.
 */
@Document(collection = "audit_logs")
@CompoundIndexes({
        @CompoundIndex(name = "idx_audit_tenant_time", def = "{'tenantId': 1, 'createdAt': -1}"),
        @CompoundIndex(name = "idx_audit_actor_time", def = "{'actorUserId': 1, 'createdAt': -1}"),
        @CompoundIndex(name = "idx_audit_action_time", def = "{'action': 1, 'createdAt': -1}")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AuditLogDocument {

    @Id
    private String id;

    private String actorUserId;
    private String actorUsername;
    private String actorRole;
    private String tenantId;
    private String tenantName;
    private String action;
    private String entityType;
    private String entityId;
    private String ipAddress;

    @Builder.Default
    private Map<String, Object> details = new HashMap<>();

    @Indexed(name = "idx_audit_ttl_180d", expireAfter = "180d")
    private Instant createdAt;
}

