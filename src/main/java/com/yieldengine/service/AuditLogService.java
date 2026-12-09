package com.yieldengine.service;

import com.yieldengine.id.UuidV7;

import com.yieldengine.entity.AuditLog;
import com.yieldengine.entity.AuditLogId;
import com.yieldengine.entity.Tenant;
import com.yieldengine.entity.User;
import com.yieldengine.mongo.store.MongoAuditLogStore;
import com.yieldengine.repository.AuditLogRepository;
import com.yieldengine.repository.TenantRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.security.AuthContext;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.utils.TimeAndRangeUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class AuditLogService {

    private final AuditLogRepository auditLogRepository;

    @Autowired(required = false)
    private MongoAuditLogStore mongoAuditLogStore;

    @Autowired(required = false)
    private UserRepository userRepository;

    @Autowired(required = false)
    private TenantRepository tenantRepository;

    @Transactional
    public void record(
            UUID explicitActorId,
            String explicitActorRole,
            UUID tenantId,
            String action,
            String entityType,
            String entityId,
            Map<String, Object> details
    ) {
        UUID actorId = explicitActorId;
        String actorRole = explicitActorRole;
        String actorUsername = null;
        SessionPrincipal current = AuthContext.current().orElse(null);
        if (actorId == null && current != null) {
            actorId = current.userId();
            actorRole = current.primaryRoleCode();
            actorUsername = current.username();
        } else if (actorId != null && current != null && actorId.equals(current.userId())) {
            actorUsername = current.username();
        }

        UUID auditId = UuidV7.next();
        Instant now = Instant.now();
        Map<String, Object> safeDetails = details != null ? details : Map.of();

        if (mongoAuditLogStore != null) {
            if (actorUsername == null && actorId != null && userRepository != null) {
                actorUsername = userRepository.findById(actorId)
                        .map(User::getUsername)
                        .orElse(MongoAuditLogStore.DEFAULT_ACTOR_USERNAME);
            }
            String tenantName = (tenantId != null && tenantRepository != null)
                    ? tenantRepository.findById(tenantId)
                            .map(Tenant::getName)
                            .orElseGet(MongoAuditLogStore::defaultPlatformTenantName)
                    : MongoAuditLogStore.defaultPlatformTenantName();
            mongoAuditLogStore.record(
                    auditId, actorId, actorUsername, actorRole, tenantId, tenantName,
                    action, entityType, entityId, safeDetails, now
            );
            return;
        }

        AuditLog entry = AuditLog.builder()
                .id(new AuditLogId(auditId, now))
                .actorUserId(actorId)
                .actorRole(actorRole)
                .tenantId(tenantId)
                .action(action)
                .entityType(entityType)
                .entityId(entityId)
                .details(safeDetails)
                .build();
        auditLogRepository.save(entry);
    }

    @Transactional(readOnly = true)
    public Page<AuditLog> searchLogs(
            UUID tenantId,
            UUID actorUserId,
            String action,
            Instant fromTime,
            Instant toTime,
            Pageable pageable
    ) {
        Instant from = TimeAndRangeUtils.resolveFromTimeOrEpoch(fromTime);
        Instant to = TimeAndRangeUtils.resolveToTimeOrNowBuffer(toTime);
        if (mongoAuditLogStore != null) {
            return mongoAuditLogStore.searchLogs(tenantId, actorUserId, action, from, to, pageable);
        }
        return auditLogRepository.searchAuditLogs(
                tenantId,
                actorUserId,
                action,
                from,
                to,
                pageable
        );
    }
}
