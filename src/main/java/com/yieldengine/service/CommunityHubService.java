package com.yieldengine.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.builder.CommunityAndReviewBuilder;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.account.NotificationCommand;
import com.yieldengine.record.community.CommunityCommentDto;
import com.yieldengine.record.community.CommunityFeedResponse;
import com.yieldengine.record.community.CommunityPostDto;
import com.yieldengine.record.community.CreateCommentRequest;
import com.yieldengine.record.community.CreatePostRequest;
import com.yieldengine.record.community.SubmitReportRequest;
import com.yieldengine.record.community.UpdatePostMatchStatusRequest;
import com.yieldengine.record.community.UserMuteStatusDto;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.custom.CommunityHubRepositoryCustom;
import com.yieldengine.repository.custom.CommunityHubRepositoryCustom.*;
import com.yieldengine.utils.CommunityRateLimiter;
import com.yieldengine.utils.SingleFlightReadCache;
import com.yieldengine.validate.ReviewAndCommunityValidator;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.*;

/**
 * Facebook-style Sports Community Hub service with strict 2-layer Anti-Toxic safety,
 * keyset pagination, single-flight cache protection, and sub-50ms Socket.IO realtime comments.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CommunityHubService {

    public static final String CACHE_FEED_PREFIX = "comm:feed:";
    public static final String CACHE_COMMENTS_PREFIX = "comm:comments:";

    private static final TypeReference<CommunityFeedResponse> FEED_CACHE_TYPE = new TypeReference<>() {};
    private static final TypeReference<List<CommunityCommentDto>> COMMENT_LIST_TYPE = new TypeReference<>() {};

    private final CommunityHubRepositoryCustom communityHubRepository;
    private final ObjectMapper objectMapper;
    private final SingleFlightReadCache readCache;
    private final CommunityRateLimiter rateLimiter;
    private final AntiToxicScannerService antiToxicScanner;
    private final ReviewAndCommunityValidator validator;
    private final RealtimeEventBridge realtimeBridge;

    @Autowired(required = false)
    private UserNotificationService userNotificationService;
    private final CourtReviewService courtReviewService;

    public CommunityFeedResponse getPublicFeed(
            String sportCode,
            String postType,
            String query,
            String cursor,
            int limit,
            UUID viewerId
    ) {
        int safeLimit = Math.max(1, Math.min(30, limit));
        String normSport = normalizeFilter(sportCode);
        String normType = normalizeFilter(postType);
        String normQuery = query != null ? query.trim() : "";

        CommunityFeedResponse base;
        if (normQuery.isEmpty() && (cursor == null || cursor.isBlank())) {
            String key = CACHE_FEED_PREFIX + "s=" + normSport + ":t=" + normType + ":lim=" + safeLimit;
            base = readCache.getOrLoad(
                    key,
                    Duration.ofSeconds(3),
                    Duration.ofSeconds(15),
                    FEED_CACHE_TYPE,
                    () -> queryPublicPosts(normSport, normType, normQuery, cursor, safeLimit)
            );
        } else {
            base = queryPublicPosts(normSport, normType, normQuery, cursor, safeLimit);
        }

        if (viewerId == null) {
            return base;
        }

        Map<UUID, String> reactions = loadViewerReactions(viewerId, base.items());
        List<CommunityPostDto> personalized = base.items().stream()
                .map(p -> withViewerReaction(p, reactions.get(p.id())))
                .toList();

        return new CommunityFeedResponse(personalized, base.nextCursor(), loadUserSafety(viewerId));
    }

    public List<CommunityPostDto> listMyPosts(UUID userId) {
        return communityHubRepository.findPostsByAuthor(userId);
    }

    @Transactional
    public CommunityPostDto createPost(SessionPrincipal actor, CreatePostRequest req) {
        rateLimiter.checkAllowed(actor.userId(), "comm_post", 6, Duration.ofMinutes(10));

        UserMuteStatusDto safety = loadUserSafety(actor.userId());
        validator.validateUserNotMuted(safety.mutedUntil(), safety.muteReason());

        AntiToxicScannerService.ScanVerdict scan = antiToxicScanner.scanText(
                req.title(), req.body(), req.districtArea(), req.playTimeText(), req.skillLevel()
        );
        validator.validatePostCreation(req, scan);

        UUID linkedGroupId = validateLinkedGroupIfPresent(req.linkedGroupId());
        UUID postId = UUID.randomUUID();
        String authorName = communityHubRepository.resolveAuthorName(actor.userId(), actor.username());
        String authorRole = actor.primaryRoleCode();

        int slotsNeeded = req.slotsNeeded() != null ? Math.max(0, req.slotsNeeded()) : 0;
        int slotsFilled = req.slotsFilled() != null ? Math.max(0, Math.min(slotsNeeded, req.slotsFilled())) : 0;

        communityHubRepository.insertPost(
                postId, actor.userId(), authorName, authorRole,
                req.postType().trim().toUpperCase(Locale.ROOT),
                req.sportCode().trim().toUpperCase(Locale.ROOT),
                trimOrNull(req.title()),
                req.body().trim(),
                trimOrNull(req.districtArea()),
                trimOrNull(req.playTimeText()),
                trimOrNull(req.skillLevel()),
                slotsNeeded,
                slotsFilled,
                linkedGroupId,
                toJson(sanitizeMediaUrls(req.mediaUrls())),
                scan.riskScore(),
                toJson(scan.matchedFlags())
        );

        CommunityPostDto created = getPostById(postId, null);
        realtimeBridge.emitAfterCommit("mod:queue_updated", List.of("role:MODERATOR"), Map.of(
                "type", "POST",
                "post", created
        ));
        return created;
    }

    @Transactional
    public CommunityPostDto updateMatchStatus(SessionPrincipal actor, UUID postId, UpdatePostMatchStatusRequest req) {
        PostMatchRow row = communityHubRepository.findPostMatchInfo(postId)
                .orElseThrow(() -> new ResourceNotFoundException("COMMUNITY_POST_NOT_FOUND", Messages.get("community.post_not_found")));

        boolean canManage = actor.userId().equals(row.authorId()) || actor.hasPlatformRole("ADMIN", "MODERATOR");
        if (!canManage) {
            throw new ForbiddenAccessException("AUTH_FORBIDDEN_POST", Messages.get("community.post_manage_forbidden"));
        }

        int slotsNeeded = row.slotsNeeded();
        int nextFilled = req.slotsFilled() != null
                ? Math.max(0, Math.min(Math.max(slotsNeeded, req.slotsFilled()), req.slotsFilled()))
                : row.slotsFilled();
        boolean nextOpen = req.matchOpen() != null
                ? req.matchOpen()
                : (slotsNeeded == 0 || nextFilled < slotsNeeded);

        communityHubRepository.updatePostMatchStatus(postId, nextFilled, nextOpen);

        evictFeedCaches();
        CommunityPostDto updated = getPostById(postId, null);
        realtimeBridge.emitAfterCommit(
                "community:post_updated",
                List.of("community:feed", "community:post:" + postId),
                Map.of("post", updated)
        );
        return updated;
    }

    public List<CommunityCommentDto> listPostComments(UUID postId) {
        String key = CACHE_COMMENTS_PREFIX + postId;
        return readCache.getOrLoad(
                key,
                Duration.ofSeconds(2),
                Duration.ofSeconds(10),
                COMMENT_LIST_TYPE,
                () -> communityHubRepository.findApprovedCommentsByPost(postId)
        );
    }

    @Transactional
    public CommunityCommentDto createComment(SessionPrincipal actor, UUID postId, CreateCommentRequest req) {
        rateLimiter.checkAllowed(actor.userId(), "comm_comment", 25, Duration.ofMinutes(1));

        UserMuteStatusDto safety = loadUserSafety(actor.userId());
        validator.validateUserNotMuted(safety.mutedUntil(), safety.muteReason());

        PostCommentTargetRow post = communityHubRepository.findPostForComment(postId)
                .orElseThrow(() -> new ResourceNotFoundException("COMMUNITY_POST_NOT_FOUND", Messages.get("community.post_not_found")));

        if (!"APPROVED".equals(post.status())) {
            throw new BusinessConflictException("COMMUNITY_POST_NOT_PUBLISHED", Messages.get("community.post_not_approved"));
        }

        UUID parentId = req.parentCommentId();
        if (parentId != null && !communityHubRepository.commentExistsInPost(parentId, postId)) {
            throw new IllegalArgumentException(Messages.get("community.parent_comment_not_found"));
        }

        AntiToxicScannerService.ScanVerdict scan = antiToxicScanner.scanText(req.body());
        validator.validateCommentCreation(req.body(), scan);

        String commentStatus = scan.holdForModeration() ? "PENDING_MODERATION" : "APPROVED";
        UUID commentId = UUID.randomUUID();
        String authorName = communityHubRepository.resolveAuthorName(actor.userId(), actor.username());

        communityHubRepository.insertComment(
                commentId, postId, parentId, actor.userId(), authorName, actor.primaryRoleCode(),
                req.body().trim(), commentStatus, scan.riskScore()
        );

        if ("APPROVED".equals(commentStatus)) {
            communityHubRepository.incrementPostCommentCount(postId);
        }

        readCache.evictByPrefix(CACHE_COMMENTS_PREFIX + postId);
        evictFeedCaches();

        CommunityCommentDto created = communityHubRepository.findCommentById(commentId)
                .orElseThrow(() -> new ResourceNotFoundException("COMMUNITY_COMMENT_NOT_FOUND", Messages.get("community.comment_not_found")));

        if ("APPROVED".equals(commentStatus)) {
            int totalComments = communityHubRepository.findPostCommentCount(postId);
            realtimeBridge.emitAfterCommit(
                    "community:comment_created",
                    List.of("community:post:" + postId, "community:feed"),
                    Map.of(
                            "postId", postId,
                            "comment", created,
                            "commentCount", totalComments
                    )
            );
            UUID postAuthorId = post.authorId();
            if (userNotificationService != null && postAuthorId != null && !postAuthorId.equals(actor.userId())) {
                String snippet = created.body().length() > 100
                        ? created.body().substring(0, 97) + "..."
                        : created.body();
                userNotificationService.notify(NotificationCommand.builder()
                        .userId(postAuthorId)
                        .roleScope("USER")
                        .category("COMMUNITY_REPLY")
                        .priority("ACTION")
                        .titleVi(Messages.vi("notif.community.comment_title", authorName))
                        .titleEn(Messages.en("notif.community.comment_title", authorName))
                        .bodyVi("\"" + snippet + "\"")
                        .bodyEn("\"" + snippet + "\"")
                        .targetPage("community")
                        .entityType("COMMUNITY_POST")
                        .entityId(postId.toString())
                        .dedupeKey("comm-comment:" + commentId)
                        .build());
            }
        } else {
            realtimeBridge.emitAfterCommit(
                    "mod:queue_updated",
                    List.of("role:MODERATOR"),
                    Map.of("type", "COMMENT", "comment", created)
            );
        }
        return created;
    }

    @Transactional
    public Map<String, Object> toggleReaction(UUID userId, UUID postId, String rawReactionType) {
        rateLimiter.checkAllowed(userId, "comm_react", 60, Duration.ofMinutes(1));
        String reactionType = validator.normalizeReactionType(rawReactionType);

        if (!communityHubRepository.isApprovedPost(postId)) {
            throw new ResourceNotFoundException("COMMUNITY_POST_NOT_FOUND", Messages.get("community.post_not_found"));
        }

        Optional<String> existing = communityHubRepository.findViewerReactionForPost(postId, userId);

        String activeReaction;
        if (existing.isPresent() && reactionType.equals(existing.get())) {
            communityHubRepository.deletePostReaction(postId, userId);
            activeReaction = null;
        } else {
            communityHubRepository.upsertPostReaction(postId, userId, reactionType);
            activeReaction = reactionType;
        }

        ReactionCountsRow counts = communityHubRepository.recomputeAndFetchPostReactionCounts(postId);

        evictFeedCaches();
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("postId", postId);
        payload.put("likeCount", counts.likeCount());
        payload.put("fireCount", counts.fireCount());
        payload.put("loveCount", counts.loveCount());
        payload.put("hahaCount", counts.hahaCount());
        payload.put("wowCount", counts.wowCount());
        payload.put("sadCount", counts.sadCount());
        payload.put("angryCount", counts.angryCount());
        payload.put("viewerReaction", activeReaction);

        realtimeBridge.emitAfterCommit(
                "community:reaction_updated",
                List.of("community:feed", "community:post:" + postId),
                payload
        );
        return payload;
    }

    @Transactional
    public Map<String, Object> submitReport(UUID reporterId, SubmitReportRequest req) {
        rateLimiter.checkAllowed(reporterId, "comm_report", 15, Duration.ofMinutes(10));
        validator.validateReportSubmission(req);

        String type = req.targetType().trim().toUpperCase(Locale.ROOT);
        UUID targetId = req.targetId();
        ensureReportTargetExists(type, targetId);

        int inserted = communityHubRepository.insertModerationReportIfAbsent(
                UUID.randomUUID(),
                type,
                targetId,
                reporterId,
                req.reasonCode().trim().toUpperCase(Locale.ROOT),
                trimOrNull(req.details())
        );

        boolean autoHidden = false;
        if (inserted > 0) {
            if ("POST".equals(type)) {
                communityHubRepository.incrementPostReportCount(targetId);
            } else if ("COMMENT".equals(type)) {
                CommentReportStateRow cRow = communityHubRepository.incrementAndFetchCommentReportState(targetId)
                        .orElseThrow(() -> new ResourceNotFoundException("REPORT_TARGET_NOT_FOUND", Messages.get("community.report_target_not_found")));
                if (cRow.reportCount() >= 3 && "APPROVED".equals(cRow.status())) {
                    UUID postId = cRow.postId();
                    communityHubRepository.autoHideComment(targetId);
                    recomputePostCommentCount(postId);
                    readCache.evictByPrefix(CACHE_COMMENTS_PREFIX + postId);
                    evictFeedCaches();
                    autoHidden = true;
                    realtimeBridge.emitAfterCommit(
                            "community:comment_removed",
                            List.of("community:post:" + postId, "community:feed"),
                            Map.of("postId", postId, "commentId", targetId)
                    );
                }
            } else if ("REVIEW".equals(type)) {
                if (communityHubRepository.countOpenReviewReports(targetId) >= 3) {
                    communityHubRepository.markReviewReportedIfVisible(
                            targetId, req.reasonCode().trim().toUpperCase(Locale.ROOT)
                    );
                    communityHubRepository.findReviewGroupId(targetId)
                            .ifPresent(courtReviewService::evictGroupReviewCaches);
                }
            }
            realtimeBridge.emitAfterCommit(
                    "mod:queue_updated",
                    List.of("role:MODERATOR"),
                    Map.of("type", "REPORT", "targetType", type, "targetId", targetId)
            );
        }

        return Map.of(
                "accepted", true,
                "duplicate", inserted == 0,
                "autoHidden", autoHidden
        );
    }

    public UserMuteStatusDto loadUserSafety(UUID userId) {
        return communityHubRepository.loadUserSafety(userId);
    }

    public CommunityPostDto getPostById(UUID postId, UUID viewerId) {
        CommunityPostDto base = communityHubRepository.findPostById(postId)
                .orElseThrow(() -> new ResourceNotFoundException("COMMUNITY_POST_NOT_FOUND", Messages.get("community.post_not_found")));
        if (viewerId == null) return base;
        Map<UUID, String> reactions = loadViewerReactions(viewerId, List.of(base));
        return withViewerReaction(base, reactions.get(base.id()));
    }

    public void recomputePostCommentCount(UUID postId) {
        communityHubRepository.recomputePostCommentCount(postId);
    }

    public void evictFeedCaches() {
        readCache.evictByPrefix(CACHE_FEED_PREFIX);
    }

    public void readCacheEvictComment(UUID postId) {
        readCache.evictByPrefix(CACHE_COMMENTS_PREFIX + postId);
        readCache.evictByPrefix(CACHE_FEED_PREFIX);
    }

    private CommunityFeedResponse queryPublicPosts(
            String sportCode,
            String postType,
            String searchQuery,
            String cursor,
            int limit
    ) {
        Instant cursorTime = null;
        UUID cursorId = null;
        if (cursor != null && !cursor.isBlank()) {
            String[] parts = cursor.split("_", 2);
            if (parts.length == 2) {
                cursorTime = Instant.ofEpochMilli(Long.parseLong(parts[0]));
                cursorId = UUID.fromString(parts[1]);
            }
        }

        List<CommunityPostDto> fetched = communityHubRepository.findPublicApprovedPosts(
                sportCode, postType, searchQuery, cursorTime, cursorId, limit + 1
        );

        String nextCursor = null;
        if (fetched.size() > limit) {
            fetched = fetched.subList(0, limit);
            CommunityPostDto last = fetched.get(fetched.size() - 1);
            Instant cursorTs = last.publishedAt() != null ? last.publishedAt() : last.createdAt();
            nextCursor = cursorTs.toEpochMilli() + "_" + last.id();
        }

        return new CommunityFeedResponse(fetched, nextCursor, null);
    }

    private void ensureReportTargetExists(String type, UUID targetId) {
        if (!communityHubRepository.reportTargetExists(type, targetId)) {
            throw new ResourceNotFoundException("REPORT_TARGET_NOT_FOUND", Messages.get("community.report_target_not_found"));
        }
    }

    private UUID validateLinkedGroupIfPresent(UUID linkedGroupId) {
        if (linkedGroupId == null) return null;
        if (!communityHubRepository.isActiveResourceGroup(linkedGroupId)) {
            throw new IllegalArgumentException(Messages.get("community.linked_group_invalid"));
        }
        return linkedGroupId;
    }

    private Map<UUID, String> loadViewerReactions(UUID viewerId, List<CommunityPostDto> posts) {
        if (viewerId == null || posts.isEmpty()) return Map.of();
        List<UUID> ids = posts.stream().map(CommunityPostDto::id).toList();
        return communityHubRepository.findViewerReactions(viewerId, ids);
    }

    private static CommunityPostDto withViewerReaction(CommunityPostDto p, String reaction) {
        return CommunityAndReviewBuilder.withViewerReaction(p, reaction);
    }

    private static String normalizeFilter(String raw) {
        if (raw == null || raw.isBlank() || "ALL".equalsIgnoreCase(raw.trim())) return "ALL";
        return raw.trim().toUpperCase(Locale.ROOT);
    }

    private static String trimOrNull(String raw) {
        if (raw == null) return null;
        String trimmed = raw.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }

    private List<String> sanitizeMediaUrls(List<String> urls) {
        if (urls == null || urls.isEmpty()) return List.of();
        return urls.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty() && s.length() <= 500)
                .distinct()
                .limit(6)
                .toList();
    }

    private String toJson(List<String> list) {
        try {
            return objectMapper.writeValueAsString(list == null ? List.of() : list);
        } catch (Exception ex) {
            return "[]";
        }
    }
}
