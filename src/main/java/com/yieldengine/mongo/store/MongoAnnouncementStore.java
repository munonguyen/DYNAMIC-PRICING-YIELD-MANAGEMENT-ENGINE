package com.yieldengine.mongo.store;

import com.yieldengine.id.UuidV7;

import com.yieldengine.entity.PlatformAnnouncement;
import com.yieldengine.i18n.Messages;
import com.yieldengine.mongo.document.AnnouncementReadDocument;
import com.yieldengine.mongo.document.PlatformAnnouncementDocument;
import com.yieldengine.mongo.repository.AnnouncementReadMongoRepository;
import com.yieldengine.mongo.repository.PlatformAnnouncementMongoRepository;
import com.yieldengine.utils.CommonTextAndPageUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Sort;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.Arrays;
import java.util.Collection;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * MongoDB storage adapter for real operational announcements and per-user read markers.
 */
@Component
@ConditionalOnProperty(name = "app.mongodb.enabled", havingValue = "true")
@RequiredArgsConstructor
public class MongoAnnouncementStore {

    private final PlatformAnnouncementMongoRepository announcementRepo;
    private final AnnouncementReadMongoRepository readRepo;
    private final MongoTemplate mongoTemplate;

    public PlatformAnnouncement save(PlatformAnnouncement entity, List<String> targetRoles) {
        String id = entity.getId() != null ? entity.getId().toString() : UuidV7.next().toString();
        Instant now = entity.getCreatedAt() != null ? entity.getCreatedAt() : Instant.now();
        Instant activeFrom = entity.getActiveFrom() != null ? entity.getActiveFrom() : now;

        PlatformAnnouncementDocument doc = PlatformAnnouncementDocument.builder()
                .id(id)
                .tenantId(entity.getTenantId() != null ? entity.getTenantId().toString() : null)
                .locationId(CommonTextAndPageUtils.resolveFirstNonBlank(entity.getLocationId(), "ALL"))
                .venueName(entity.getVenueName())
                .city(CommonTextAndPageUtils.resolveFirstNonBlank(entity.getCity(), Messages.get("announcement.default_city")))
                .targetRoles(targetRoles != null && !targetRoles.isEmpty() ? targetRoles : List.of("ALL"))
                .category(entity.getCategory())
                .severity(CommonTextAndPageUtils.resolveFirstNonBlank(entity.getSeverity(), "INFO"))
                .pinned(entity.isPinned())
                .titleVi(entity.getTitleVi())
                .titleEn(entity.getTitleEn())
                .summaryVi(entity.getSummaryVi())
                .summaryEn(entity.getSummaryEn())
                .effectiveWindow(entity.getEffectiveWindow())
                .relatedSportCode(entity.getRelatedSportCode())
                .actionLabel(entity.getActionLabel())
                .actionTargetPage(entity.getActionTargetPage())
                .authorUserId(entity.getAuthorUserId() != null ? entity.getAuthorUserId().toString() : null)
                .authorName(entity.getAuthorName())
                .activeFrom(activeFrom)
                .expiresAt(entity.getExpiresAt())
                .createdAt(now)
                .build();

        return toEntity(announcementRepo.save(doc));
    }

    public List<PlatformAnnouncement> findActive(Instant now, int limit) {
        Criteria activeCriteria = new Criteria().andOperator(
                Criteria.where("activeFrom").lte(now),
                new Criteria().orOperator(
                        Criteria.where("expiresAt").is(null),
                        Criteria.where("expiresAt").gt(now)
                )
        );
        Query query = Query.query(activeCriteria)
                .with(Sort.by(
                        Sort.Order.desc("pinned"),
                        Sort.Order.desc("activeFrom"),
                        Sort.Order.desc("createdAt")
                ))
                .limit(limit);
        return mongoTemplate.find(query, PlatformAnnouncementDocument.class)
                .stream()
                .map(this::toEntity)
                .toList();
    }

    public Optional<PlatformAnnouncement> findById(UUID id) {
        return announcementRepo.findById(id.toString()).map(this::toEntity);
    }

    public void deleteById(UUID id) {
        announcementRepo.deleteById(id.toString());
        mongoTemplate.remove(
                Query.query(Criteria.where("announcementId").is(id.toString())),
                AnnouncementReadDocument.class
        );
    }

    public Set<UUID> findReadAnnouncementIds(UUID userId, Collection<UUID> announcementIds) {
        if (userId == null || announcementIds == null || announcementIds.isEmpty()) {
            return Set.of();
        }
        List<String> strIds = announcementIds.stream().map(UUID::toString).toList();
        return readRepo.findByUserIdAndAnnouncementIdIn(userId.toString(), strIds).stream()
                .map(AnnouncementReadDocument::getAnnouncementId)
                .map(CommonTextAndPageUtils::parseUuidOrNull)
                .collect(Collectors.toCollection(HashSet::new));
    }

    public void markRead(UUID userId, UUID announcementId) {
        markReadBatch(userId, List.of(announcementId));
    }

    public void markReadBatch(UUID userId, Collection<UUID> announcementIds) {
        if (userId == null || announcementIds == null || announcementIds.isEmpty()) {
            return;
        }
        String uid = userId.toString();
        Instant now = Instant.now();
        for (UUID annId : announcementIds) {
            if (annId == null) {
                continue;
            }
            String aid = annId.toString();
            try {
                readRepo.save(AnnouncementReadDocument.builder()
                        .id(uid + ":" + aid)
                        .userId(uid)
                        .announcementId(aid)
                        .readAt(now)
                        .build());
            } catch (DuplicateKeyException ignored) {
                // Already marked read
            }
        }
    }

    private PlatformAnnouncement toEntity(PlatformAnnouncementDocument doc) {
        PlatformAnnouncement entity = PlatformAnnouncement.builder()
                .tenantId(CommonTextAndPageUtils.parseUuidOrNull(doc.getTenantId()))
                .locationId(doc.getLocationId())
                .venueName(doc.getVenueName())
                .city(doc.getCity())
                .targetRoles(doc.getTargetRoles() != null && !doc.getTargetRoles().isEmpty()
                        ? String.join(",", doc.getTargetRoles())
                        : "ALL")
                .category(doc.getCategory())
                .severity(doc.getSeverity())
                .pinned(doc.isPinned())
                .titleVi(doc.getTitleVi())
                .titleEn(doc.getTitleEn())
                .summaryVi(doc.getSummaryVi())
                .summaryEn(doc.getSummaryEn())
                .effectiveWindow(doc.getEffectiveWindow())
                .relatedSportCode(doc.getRelatedSportCode())
                .actionLabel(doc.getActionLabel())
                .actionTargetPage(doc.getActionTargetPage())
                .authorUserId(CommonTextAndPageUtils.parseUuidOrNull(doc.getAuthorUserId()))
                .authorName(doc.getAuthorName())
                .activeFrom(doc.getActiveFrom())
                .expiresAt(doc.getExpiresAt())
                .build();
        entity.setId(UUID.fromString(doc.getId()));
        entity.setCreatedAt(doc.getCreatedAt());
        return entity;
    }

    public static List<String> parseRolesCsv(String csv) {
        if (csv == null || csv.isBlank()) {
            return List.of("ALL");
        }
        List<String> parsed = Arrays.stream(csv.split(","))
                .map(String::trim)
                .filter(s -> !s.isEmpty())
                .map(String::toUpperCase)
                .toList();
        return parsed.isEmpty() ? List.of("ALL") : parsed;
    }
}

