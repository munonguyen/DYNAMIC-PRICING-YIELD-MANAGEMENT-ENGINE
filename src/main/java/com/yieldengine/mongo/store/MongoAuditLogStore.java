package com.yieldengine.mongo.store;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.entity.AuditLog;
import com.yieldengine.entity.AuditLogId;
import com.yieldengine.i18n.Messages;
import com.yieldengine.mongo.document.AuditLogDocument;
import com.yieldengine.mongo.repository.AuditLogMongoRepository;
import com.yieldengine.record.admin.AdminAuditLogDto;
import com.yieldengine.record.pagination.PageResponse;
import com.yieldengine.record.pagination.PageWindow;
import com.yieldengine.utils.TimeAndRangeUtils;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/** MongoDB storage adapter for platform and tenant audit logs. */
@Slf4j
@Component
@ConditionalOnProperty(name = "app.mongodb.enabled", havingValue = "true")
@RequiredArgsConstructor
public class MongoAuditLogStore {

    public static final String DEFAULT_ACTOR_USERNAME = "system";
    public static final String DEFAULT_ACTOR_ROLE = "SYSTEM";

    public static String defaultPlatformTenantName() {
        return Messages.get("common.platform_tenant");
    }

    private final AuditLogMongoRepository auditRepo;
    private final MongoTemplate mongoTemplate;
    private final ObjectMapper objectMapper;

    public void record(
            UUID auditId,
            UUID actorUserId,
            String actorUsername,
            String actorRole,
            UUID tenantId,
            String tenantName,
            String action,
            String entityType,
            String entityId,
            Map<String, Object> details,
            Instant createdAt) {
        UUID safeId = Objects.requireNonNullElseGet(auditId, UUID::randomUUID);
        Instant safeCreatedAt = Objects.requireNonNullElseGet(createdAt, Instant::now);
        Map<String, Object> safeDetails = details != null ? new LinkedHashMap<>(details) : Map.of();

        AuditLogDocument doc =
                AuditLogDocument.builder()
                        .id(safeId.toString())
                        .actorUserId(actorUserId != null ? actorUserId.toString() : null)
                        .actorUsername(nonBlankOrDefault(actorUsername, DEFAULT_ACTOR_USERNAME))
                        .actorRole(nonBlankOrDefault(actorRole, DEFAULT_ACTOR_ROLE))
                        .tenantId(tenantId != null ? tenantId.toString() : null)
                        .tenantName(nonBlankOrDefault(tenantName, defaultPlatformTenantName()))
                        .action(action)
                        .entityType(entityType)
                        .entityId(entityId)
                        .ipAddress(extractIpAddress(safeDetails))
                        .details(safeDetails)
                        .createdAt(safeCreatedAt)
                        .build();
        auditRepo.save(doc);
    }

    public Page<AuditLog> searchLogs(
            UUID tenantId,
            UUID actorUserId,
            String action,
            Instant fromTime,
            Instant toTime,
            Pageable pageable) {
        List<Criteria> criteriaList = buildFilterCriteria(tenantId, actorUserId, action, false);
        Instant resolvedFrom = TimeAndRangeUtils.resolveFromTimeOrEpoch(fromTime);
        Instant resolvedTo = TimeAndRangeUtils.resolveToTimeOrNowBuffer(toTime);
        criteriaList.add(Criteria.where("createdAt").gte(resolvedFrom).lte(resolvedTo));

        Criteria combined = new Criteria().andOperator(criteriaList);
        long total = mongoTemplate.count(Query.query(combined), AuditLogDocument.class);

        Query pageQuery =
                Query.query(combined)
                        .with(Sort.by(Sort.Direction.DESC, "createdAt"))
                        .with(pageable);
        List<AuditLog> rows =
                mongoTemplate.find(pageQuery, AuditLogDocument.class).stream()
                        .map(this::toEntity)
                        .toList();
        return new PageImpl<>(rows, pageable, total);
    }

    public List<AdminAuditLogDto> listAdminAuditLogs(String action, UUID tenantId, int safeLimit) {
        var query = adminAuditQuery(action, tenantId);
        query.with(Sort.by(Sort.Direction.DESC, "createdAt", "id"))
                .limit(Math.min(200, Math.max(1, safeLimit)));
        return mongoTemplate.find(query, AuditLogDocument.class).stream()
                .map(this::toAdminDto)
                .toList();
    }

    public PageResponse<AdminAuditLogDto> pageAdminAuditLogs(
            String action, UUID tenantId, String q, PageWindow window) {
        List<Criteria> filters = buildFilterCriteria(tenantId, null, action, true);
        if (q != null && !q.isBlank()) {
            if (q.strip().length() > 200)
                throw new IllegalArgumentException("Search text must not exceed 200 characters");
            String regex = java.util.regex.Pattern.quote(q.strip());
            filters.add(
                    new Criteria()
                            .orOperator(
                                    Criteria.where("action").regex(regex, "i"),
                                    Criteria.where("entityType").regex(regex, "i"),
                                    Criteria.where("entityId").regex(regex, "i"),
                                    Criteria.where("actorUsername").regex(regex, "i"),
                                    Criteria.where("actorRole").regex(regex, "i")));
        }
        Query query =
                filters.isEmpty() ? new Query() : Query.query(new Criteria().andOperator(filters));
        long total = mongoTemplate.count(query, AuditLogDocument.class);
        query.with(Sort.by(Sort.Direction.DESC, "createdAt", "id"))
                .skip(window.offset())
                .limit(window.size());
        var items =
                mongoTemplate.find(query, AuditLogDocument.class).stream()
                        .map(this::toAdminDto)
                        .toList();
        return PageResponse.of(items, window, total);
    }

    private Query adminAuditQuery(String action, UUID tenantId) {
        Query query = new Query();
        List<Criteria> filters = buildFilterCriteria(tenantId, null, action, true);
        if (!filters.isEmpty()) {
            query.addCriteria(new Criteria().andOperator(filters));
        }
        return query;
    }

    private AdminAuditLogDto toAdminDto(AuditLogDocument d) {
        return new AdminAuditLogDto(
                UUID.fromString(d.getId()),
                d.getActorUserId() != null ? UUID.fromString(d.getActorUserId()) : null,
                nonBlankOrDefault(d.getActorUsername(), DEFAULT_ACTOR_USERNAME),
                nonBlankOrDefault(d.getActorRole(), DEFAULT_ACTOR_ROLE),
                d.getTenantId() != null ? UUID.fromString(d.getTenantId()) : null,
                nonBlankOrDefault(d.getTenantName(), defaultPlatformTenantName()),
                d.getAction(),
                d.getEntityType(),
                d.getEntityId(),
                serializeDetails(d.getDetails()),
                d.getCreatedAt());
    }

    private List<Criteria> buildFilterCriteria(
            UUID tenantId, UUID actorUserId, String action, boolean treatAllKeywordAsWildcard) {
        List<Criteria> criteriaList = new ArrayList<>();
        if (tenantId != null) {
            criteriaList.add(Criteria.where("tenantId").is(tenantId.toString()));
        }
        if (actorUserId != null) {
            criteriaList.add(Criteria.where("actorUserId").is(actorUserId.toString()));
        }
        if (action != null && !action.isBlank()) {
            String trimmed = action.trim();
            if (!treatAllKeywordAsWildcard || !"ALL".equalsIgnoreCase(trimmed)) {
                criteriaList.add(Criteria.where("action").is(trimmed));
            }
        }
        return criteriaList;
    }

    private AuditLog toEntity(AuditLogDocument d) {
        return AuditLog.builder()
                .id(new AuditLogId(UUID.fromString(d.getId()), d.getCreatedAt()))
                .actorUserId(
                        d.getActorUserId() != null ? UUID.fromString(d.getActorUserId()) : null)
                .actorRole(d.getActorRole())
                .tenantId(d.getTenantId() != null ? UUID.fromString(d.getTenantId()) : null)
                .action(d.getAction())
                .entityType(d.getEntityType())
                .entityId(d.getEntityId())
                .ipAddress(d.getIpAddress())
                .details(d.getDetails() != null ? d.getDetails() : Map.of())
                .build();
    }

    private String serializeDetails(Map<String, Object> details) {
        if (details == null || details.isEmpty()) {
            return "{}";
        }
        try {
            return objectMapper.writeValueAsString(details);
        } catch (Exception ex) {
            log.debug("Failed to serialize Mongo audit details: {}", ex.getMessage());
            return "{}";
        }
    }

    private static String extractIpAddress(Map<String, Object> details) {
        if (details == null || details.isEmpty()) {
            return null;
        }
        for (String key : List.of("ipAddress", "clientIp", "client.ip", "ip")) {
            Object val = details.get(key);
            if (val instanceof String s && !s.isBlank()) {
                return s.trim();
            }
        }
        return null;
    }

    private static String nonBlankOrDefault(String value, String fallback) {
        return value != null && !value.isBlank() ? value : fallback;
    }
}
