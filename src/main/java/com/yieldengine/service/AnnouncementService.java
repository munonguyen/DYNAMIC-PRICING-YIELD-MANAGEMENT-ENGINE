package com.yieldengine.service;

import com.yieldengine.id.UuidV7;

import com.yieldengine.builder.AccountAndNotificationBuilder;
import com.yieldengine.entity.AnnouncementRead;
import com.yieldengine.entity.AnnouncementReadId;
import com.yieldengine.entity.PlatformAnnouncement;
import com.yieldengine.entity.Tenant;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.DynamicTranslationService;
import com.yieldengine.i18n.Messages;
import com.yieldengine.mongo.store.MongoAnnouncementStore;
import com.yieldengine.record.account.AnnouncementDto;
import com.yieldengine.record.account.AnnouncementFeedResponse;
import com.yieldengine.record.account.CreateAnnouncementRequest;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.AnnouncementReadRepository;
import com.yieldengine.repository.PlatformAnnouncementRepository;
import com.yieldengine.repository.TenantRepository;
import com.yieldengine.security.AuthContext;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.utils.CommonTextAndPageUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Serves and publishes real platform/venue operational announcements stored in MongoDB
 * (with PostgreSQL fallback) and tracks per-user read markers across devices.
 */
@Service
@RequiredArgsConstructor
public class AnnouncementService {

    private final PlatformAnnouncementRepository announcementRepo;
    private final AnnouncementReadRepository readRepo;
    private final TenantRepository tenantRepository;
    private final RbacGuard rbacGuard;

    @Autowired(required = false)
    private MongoAnnouncementStore mongoStore;

    @Autowired(required = false)
    private DynamicTranslationService translationService;

    @Autowired(required = false)
    private RealtimeEventBridge realtimeEventBridge;

    @Transactional(readOnly = true)
    public AnnouncementFeedResponse listActive(String roleFilter, String locationId, String category) {
        Instant now = Instant.now();
        int fetchLimit = 100;
        List<PlatformAnnouncement> active = mongoStore != null
                ? mongoStore.findActive(now, fetchLimit)
                : announcementRepo.findActive(now, CommonTextAndPageUtils.boundedPageable(0, fetchLimit, fetchLimit));

        String normalizedRole = CommonTextAndPageUtils.normalizeOptionalUpperCode(roleFilter);
        String normalizedLoc = CommonTextAndPageUtils.resolveFirstNonBlank(locationId, null);
        String normalizedCat = CommonTextAndPageUtils.normalizeOptionalUpperCode(category);

        List<PlatformAnnouncement> filtered = active.stream()
                .filter(a -> matchesRole(a.getTargetRoles(), normalizedRole))
                .filter(a -> normalizedLoc == null || "ALL".equalsIgnoreCase(normalizedLoc)
                        || normalizedLoc.equalsIgnoreCase(a.getLocationId()))
                .filter(a -> normalizedCat == null || "ALL".equalsIgnoreCase(normalizedCat)
                        || normalizedCat.equalsIgnoreCase(a.getCategory()))
                .toList();

        SessionPrincipal current = AuthContext.current().orElse(null);
        Set<UUID> readIds = resolveReadIds(current != null ? current.userId() : null, filtered);
        boolean english = Messages.isEnglish();

        List<AnnouncementDto> dtos = filtered.stream()
                .map(a -> toDto(a, current != null && readIds.contains(a.getId()), english))
                .toList();

        long unreadCount = current == null
                ? 0L
                : dtos.stream().filter(d -> !d.read()).count();

        return new AnnouncementFeedResponse(dtos, unreadCount);
    }

    @Transactional
    public AnnouncementDto create(CreateAnnouncementRequest req) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        boolean isAdmin = actor.hasPlatformRole("ADMIN");
        if (!isAdmin && !actor.hasAnyRole("MANAGER")) {
            throw new ForbiddenAccessException(Messages.get("announcement.forbidden_create"));
        }

        UUID tenantId = req.tenantId();
        String venueName = CommonTextAndPageUtils.resolveFirstNonBlank(req.venueName(), Messages.get("announcement.default_venue_name"));
        String city = CommonTextAndPageUtils.resolveFirstNonBlank(req.city(), Messages.get("announcement.default_city"));

        if (!isAdmin) {
            tenantId = rbacGuard.resolveAuthorizedTenantId(tenantId, "MANAGER");
            Tenant tenant = tenantRepository.findById(tenantId)
                    .orElseThrow(() -> new ResourceNotFoundException(Messages.get("venue.not_found")));
            venueName = tenant.getName();
            if (req.city() == null || req.city().isBlank()) {
                city = CommonTextAndPageUtils.resolveFirstNonBlank(tenant.getAddress(), city);
            }
        } else if (tenantId != null) {
            Tenant tenant = tenantRepository.findById(tenantId).orElse(null);
            if (tenant != null) {
                venueName = tenant.getName();
            }
        }

        List<String> targetRoles = normalizeTargetRoles(req.targetRoles());
        String category = CommonTextAndPageUtils.normalizeUpperCode(req.category());
        String severity = CommonTextAndPageUtils.resolveFirstNonBlank(
                CommonTextAndPageUtils.normalizeOptionalUpperCode(req.severity()),
                "INFO"
        );
        String titleEn = CommonTextAndPageUtils.resolveFirstNonBlank(req.titleEn(), null);
        String summaryEn = CommonTextAndPageUtils.resolveFirstNonBlank(req.summaryEn(), null);
        if (translationService != null) {
            if (titleEn == null) {
                titleEn = translationService.translate(req.titleVi().trim(), "vi", "en");
            }
            if (summaryEn == null) {
                summaryEn = translationService.translate(req.summaryVi().trim(), "vi", "en");
            }
        }

        Instant now = Instant.now();
        PlatformAnnouncement entity = PlatformAnnouncement.builder()
                .tenantId(tenantId)
                .locationId(CommonTextAndPageUtils.resolveFirstNonBlank(
                        req.locationId(),
                        tenantId != null ? tenantId.toString() : "ALL"
                ))
                .venueName(venueName)
                .city(city)
                .targetRoles(String.join(",", targetRoles))
                .category(category)
                .severity(severity)
                .pinned(Boolean.TRUE.equals(req.pinned()))
                .titleVi(req.titleVi().trim())
                .titleEn(titleEn)
                .summaryVi(req.summaryVi().trim())
                .summaryEn(summaryEn)
                .effectiveWindow(CommonTextAndPageUtils.resolveFirstNonBlank(req.effectiveWindow(), Messages.get("announcement.default_effective_window")))
                .relatedSportCode(CommonTextAndPageUtils.normalizeOptionalUpperCode(req.relatedSportCode()))
                .actionLabel(CommonTextAndPageUtils.resolveFirstNonBlank(req.actionLabel(), null))
                .actionTargetPage(CommonTextAndPageUtils.resolveFirstNonBlank(req.actionTargetPage(), "courts"))
                .authorUserId(actor.userId())
                .authorName(CommonTextAndPageUtils.resolveFirstNonBlank(actor.username(), "ArenaPulse Ops"))
                .activeFrom(now)
                .expiresAt(req.expiresAt())
                .build();
        entity.setId(UuidV7.next());
        entity.setCreatedAt(now);

        PlatformAnnouncement saved = mongoStore != null
                ? mongoStore.save(entity, targetRoles)
                : announcementRepo.save(entity);

        AnnouncementDto dto = toDto(saved, false, Messages.isEnglish());
        if (realtimeEventBridge != null) {
            realtimeEventBridge.emitAfterCommit(
                    "announcement:new",
                    List.of("community:feed"),
                    Map.of("announcement", dto)
            );
        }
        return dto;
    }

    @Transactional
    public void markRead(UUID announcementId) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        if (mongoStore != null) {
            if (mongoStore.findById(announcementId).isEmpty()) {
                throw new ResourceNotFoundException(Messages.get("announcement.not_found"));
            }
            mongoStore.markRead(actor.userId(), announcementId);
            return;
        }
        if (!announcementRepo.existsById(announcementId)) {
            throw new ResourceNotFoundException(Messages.get("announcement.not_found"));
        }
        AnnouncementReadId id = new AnnouncementReadId(actor.userId(), announcementId);
        if (!readRepo.existsById(id)) {
            readRepo.save(AnnouncementRead.builder().id(id).readAt(Instant.now()).build());
        }
    }

    @Transactional
    public void markAllRead() {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        Instant now = Instant.now();
        List<PlatformAnnouncement> active = mongoStore != null
                ? mongoStore.findActive(now, 100)
                : announcementRepo.findActive(now, CommonTextAndPageUtils.boundedPageable(0, 100, 100));
        if (active.isEmpty()) {
            return;
        }
        List<UUID> ids = active.stream().map(PlatformAnnouncement::getId).toList();
        if (mongoStore != null) {
            mongoStore.markReadBatch(actor.userId(), ids);
            return;
        }
        Set<UUID> existing = new HashSet<>(readRepo.findReadIdsForUser(actor.userId(), ids));
        List<AnnouncementRead> missing = ids.stream()
                .filter(id -> !existing.contains(id))
                .map(id -> AnnouncementRead.builder().id(new AnnouncementReadId(actor.userId(), id)).readAt(now).build())
                .toList();
        if (!missing.isEmpty()) {
            readRepo.saveAll(missing);
        }
    }

    @Transactional
    public void delete(UUID announcementId) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        PlatformAnnouncement existing = (mongoStore != null
                ? mongoStore.findById(announcementId)
                : announcementRepo.findById(announcementId))
                .orElseThrow(() -> new ResourceNotFoundException(Messages.get("announcement.not_found")));

        if (!actor.hasPlatformRole("ADMIN")) {
            if (existing.getTenantId() == null) {
                throw new ForbiddenAccessException(Messages.get("announcement.delete_superadmin_only"));
            }
            rbacGuard.requireTenantRoleOrAdmin(existing.getTenantId(), "MANAGER");
        }
        if (mongoStore != null) {
            mongoStore.deleteById(announcementId);
        } else {
            announcementRepo.deleteById(announcementId);
        }
    }

    private Set<UUID> resolveReadIds(UUID userId, List<PlatformAnnouncement> items) {
        if (userId == null || items.isEmpty()) {
            return Set.of();
        }
        List<UUID> ids = items.stream().map(PlatformAnnouncement::getId).toList();
        return mongoStore != null
                ? mongoStore.findReadAnnouncementIds(userId, ids)
                : new HashSet<>(readRepo.findReadIdsForUser(userId, ids));
    }

    private static boolean matchesRole(String targetRolesCsv, String requestedRole) {
        if (requestedRole == null || "ALL".equals(requestedRole)) {
            return true;
        }
        List<String> targets = MongoAnnouncementStore.parseRolesCsv(targetRolesCsv);
        return targets.contains("ALL") || targets.contains(requestedRole);
    }

    private static List<String> normalizeTargetRoles(List<String> roles) {
        if (roles == null || roles.isEmpty()) {
            return List.of("ALL");
        }
        List<String> clean = roles.stream()
                .filter(s -> s != null && !s.isBlank())
                .map(s -> s.trim().toUpperCase())
                .distinct()
                .toList();
        return clean.isEmpty() ? List.of("ALL") : clean;
    }

    private AnnouncementDto toDto(PlatformAnnouncement a, boolean read, boolean english) {
        String title = a.getTitleVi();
        String summary = a.getSummaryVi();
        if (english) {
            if (a.getTitleEn() != null && !a.getTitleEn().isBlank()) {
                title = a.getTitleEn();
            } else if (translationService != null) {
                title = translationService.translate(title, "vi", "en");
            }
            if (a.getSummaryEn() != null && !a.getSummaryEn().isBlank()) {
                summary = a.getSummaryEn();
            } else if (translationService != null) {
                summary = translationService.translate(summary, "vi", "en");
            }
        }
        return AccountAndNotificationBuilder.announcement(a, read, title, summary);
    }
}
