package com.yieldengine.service;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.builder.CommunityAndReviewBuilder;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.account.NotificationCommand;
import com.yieldengine.record.review.CourtRatingSummaryDto;
import com.yieldengine.record.review.CourtReviewFeedResponse;
import com.yieldengine.record.review.CourtReviewItemDto;
import com.yieldengine.record.review.EligibleBookingForReviewDto;
import com.yieldengine.record.review.SubmitReviewRequest;
import com.yieldengine.repository.custom.CourtReviewRepositoryCustom;
import com.yieldengine.repository.custom.CourtReviewRepositoryCustom.*;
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
 * High-concurrency Shopee-style Court Product Reviews & O(1) Rating Summaries
 * service.
 * Uses 2-tier SingleFlightReadCache for sub-10ms reads under 1,000+ CCU load.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class CourtReviewService {

    private static final String CACHE_SUMMARY_ALL = "review:summary:all";
    private static final String CACHE_FEED_PREFIX = "review:feed:";
    private static final TypeReference<Map<UUID, CourtRatingSummaryDto>> SUMMARY_MAP_TYPE = new TypeReference<>() {
    };
    private static final TypeReference<CourtReviewFeedResponse> FEED_CACHE_TYPE = new TypeReference<>() {
    };

    private final CourtReviewRepositoryCustom courtReviewRepository;
    private final ObjectMapper objectMapper;
    private final SingleFlightReadCache readCache;
    private final CommunityRateLimiter rateLimiter;
    private final AntiToxicScannerService antiToxicScanner;
    private final ReviewAndCommunityValidator validator;
    private final RealtimeEventBridge realtimeBridge;

    @Autowired(required = false)
    private UserNotificationService userNotificationService;

    @Transactional(readOnly = true)
    public Map<UUID, CourtRatingSummaryDto> getAllGroupSummaries() {
        return readCache.getOrLoad(
                CACHE_SUMMARY_ALL,
                Duration.ofSeconds(5),
                Duration.ofSeconds(30),
                SUMMARY_MAP_TYPE,
                courtReviewRepository::findAllGroupSummaries);
    }

    @Transactional(readOnly = true)
    public CourtReviewFeedResponse getGroupReviewFeed(
            UUID groupId,
            Integer star,
            boolean hasComment,
            boolean hasMedia,
            boolean hasReply,
            String cursor,
            int limit,
            UUID viewerId) {
        int safeLimit = Math.max(1, Math.min(30, limit));
        boolean isDefaultFirstPage = (cursor == null || cursor.isBlank()) && star == null && !hasComment && !hasMedia
                && !hasReply && safeLimit == 12;
        String cacheKey = CACHE_FEED_PREFIX + groupId + ":s" + (star == null ? "0" : star)
                + ":c" + (hasComment ? 1 : 0) + ":m" + (hasMedia ? 1 : 0) + ":r" + (hasReply ? 1 : 0)
                + ":cur=" + (cursor == null ? "head" : cursor) + ":lim=" + safeLimit;

        CourtReviewFeedResponse base = isDefaultFirstPage || cursor == null || cursor.isBlank()
                ? readCache.getOrLoad(
                        cacheKey,
                        Duration.ofSeconds(4),
                        Duration.ofSeconds(25),
                        FEED_CACHE_TYPE,
                        () -> loadGroupFeedFromDb(groupId, star, hasComment, hasMedia, hasReply, cursor, safeLimit))
                : loadGroupFeedFromDb(groupId, star, hasComment, hasMedia, hasReply, cursor, safeLimit);

        if (viewerId == null) {
            return base;
        }

        // Overlay personalized state (helpful votes, editable flag, and user's eligible
        // completed bookings)
        Set<UUID> helpfulIds = loadViewerHelpfulIds(viewerId, base.items());
        List<CourtReviewItemDto> personalizedItems = base.items().stream()
                .map(item -> CommunityAndReviewBuilder.withViewerOverlay(item, helpfulIds.contains(item.id()),
                        viewerId))
                .toList();

        List<EligibleBookingForReviewDto> eligible = listUserReviewableBookingsForGroup(viewerId, groupId);
        return new CourtReviewFeedResponse(base.summary(), personalizedItems, base.nextCursor(), eligible);
    }

    @Transactional(readOnly = true)
    public List<EligibleBookingForReviewDto> listUserReviewableBookings(UUID userId) {
        return listUserReviewableBookingsForGroup(userId, null);
    }

    @Transactional
    public CourtReviewItemDto submitReview(UUID userId, UUID groupId, SubmitReviewRequest req) {
        rateLimiter.checkAllowed(userId, "review_write", 10, Duration.ofMinutes(10));
        if (req.reservationId() == null) {
            throw new IllegalArgumentException(Messages.get("review.reservation_id_required"));
        }

        AntiToxicScannerService.ScanVerdict scan = antiToxicScanner.scanText(req.commentText());
        validator.validateReviewSubmission(req, scan);

        // Verify booking ownership & completion/check-in eligibility on partitioned
        // reservations table
        EligibleReservationRow booking = courtReviewRepository.findReservationForReview(req.reservationId(), userId)
                .orElseThrow(() -> new ResourceNotFoundException("REVIEW_BOOKING_NOT_FOUND",
                        Messages.get("review.booking_not_found")));

        if (!groupId.equals(booking.groupId())) {
            throw new IllegalArgumentException(Messages.get("review.booking_group_mismatch"));
        }

        if (!"COMPLETED".equalsIgnoreCase(booking.status()) && booking.checkedInAt() == null) {
            throw new BusinessConflictException("REVIEW_BOOKING_NOT_ELIGIBLE",
                    Messages.get("review.reservation_not_eligible"));
        }

        if (courtReviewRepository.reviewExistsForReservation(req.reservationId())) {
            throw new BusinessConflictException("REVIEW_ALREADY_EXISTS", Messages.get("review.already_submitted"));
        }

        UUID tenantId = booking.tenantId();
        UUID unitId = booking.unitId();
        Instant playedAt = booking.slotStart() != null ? booking.slotStart() : Instant.now();
        String authorName = courtReviewRepository.resolveAuthorName(userId);
        boolean isAnon = Boolean.TRUE.equals(req.anonymous());

        UUID reviewId = UUID.randomUUID();
        int surf = req.surfaceRating() != null ? req.surfaceRating() : req.overallRating();
        int light = req.lightingRating() != null ? req.lightingRating() : req.overallRating();
        int serv = req.serviceRating() != null ? req.serviceRating() : req.overallRating();
        String status = scan.holdForModeration() ? "REPORTED" : "VISIBLE";

        courtReviewRepository.insertReview(
                reviewId, req.reservationId(), tenantId, groupId, unitId, userId,
                authorName, isAnon, req.overallRating(), surf, light, serv,
                toJson(sanitizeList(req.quickTags(), 8)),
                req.commentText() != null ? req.commentText().trim() : "",
                toJson(sanitizeList(req.mediaUrls(), 6)),
                status,
                playedAt);

        CourtRatingSummaryDto summary = recomputeGroupSummary(groupId, tenantId);
        evictGroupReviewCaches(groupId);

        CourtReviewItemDto created = getSingleReview(reviewId, userId);
        realtimeBridge.emitAfterCommit("review:created", List.of("community:feed", "tenant:" + tenantId), Map.of(
                "groupId", groupId,
                "review", created,
                "summary", summary));
        if (scan.holdForModeration()) {
            realtimeBridge.emitAfterCommit("mod:queue_updated", List.of("role:MODERATOR"),
                    Map.of("type", "REVIEW", "targetId", reviewId));
        }
        return created;
    }

    @Transactional
    public CourtReviewItemDto updateReview(UUID userId, UUID reviewId, SubmitReviewRequest req) {
        rateLimiter.checkAllowed(userId, "review_edit", 10, Duration.ofMinutes(10));
        AntiToxicScannerService.ScanVerdict scan = antiToxicScanner.scanText(req.commentText());
        validator.validateReviewSubmission(req, scan);

        ReviewEditTargetRow existing = courtReviewRepository.findReviewForEdit(reviewId)
                .orElseThrow(() -> new ResourceNotFoundException("REVIEW_NOT_FOUND", Messages.get("review.not_found")));

        if (!userId.equals(existing.userId())) {
            throw new ForbiddenAccessException("AUTH_FORBIDDEN_REVIEW",
                    Messages.get("review.edit_forbidden"));
        }
        if (existing.editCount() >= 2) {
            throw new BusinessConflictException("REVIEW_EDIT_LIMIT", Messages.get("review.edit_limit_2"));
        }

        UUID groupId = existing.groupId();
        UUID tenantId = existing.tenantId();
        int surf = req.surfaceRating() != null ? req.surfaceRating() : req.overallRating();
        int light = req.lightingRating() != null ? req.lightingRating() : req.overallRating();
        int serv = req.serviceRating() != null ? req.serviceRating() : req.overallRating();

        courtReviewRepository.updateReview(
                reviewId, req.overallRating(), surf, light, serv,
                toJson(sanitizeList(req.quickTags(), 8)),
                req.commentText() != null ? req.commentText().trim() : "",
                toJson(sanitizeList(req.mediaUrls(), 6)),
                Boolean.TRUE.equals(req.anonymous()));

        recomputeGroupSummary(groupId, tenantId);
        evictGroupReviewCaches(groupId);
        return getSingleReview(reviewId, userId);
    }

    @Transactional
    public Map<String, Object> toggleHelpful(UUID userId, UUID reviewId) {
        rateLimiter.checkAllowed(userId, "review_helpful", 60, Duration.ofMinutes(1));
        UUID groupId = courtReviewRepository.findVisibleReviewGroupId(reviewId)
                .orElseThrow(() -> new ResourceNotFoundException("REVIEW_NOT_FOUND", Messages.get("review.not_found")));

        int deleted = courtReviewRepository.deleteHelpfulVote(reviewId, userId);
        boolean helpful;
        if (deleted > 0) {
            helpful = false;
        } else {
            courtReviewRepository.insertHelpfulVoteIfAbsent(reviewId, userId);
            helpful = true;
        }

        int helpfulCount = courtReviewRepository.countAndSyncHelpfulVotes(reviewId);
        evictGroupReviewCaches(groupId);
        return Map.of("reviewId", reviewId, "helpful", helpful, "helpfulCount", helpfulCount);
    }

    @Transactional(readOnly = true)
    public List<CourtReviewItemDto> listTenantReviews(UUID tenantId, Integer star, boolean unrepliedOnly, int limit) {
        int safeLimit = Math.max(1, Math.min(100, limit));
        return courtReviewRepository.findTenantReviews(tenantId, star, unrepliedOnly, safeLimit);
    }

    @Transactional
    public CourtReviewItemDto replyToReview(UUID managerId, UUID tenantId, UUID reviewId, String replyText) {
        AntiToxicScannerService.ScanVerdict scan = antiToxicScanner.scanText(replyText);
        validator.validateLessorReply(replyText, scan);

        ReviewReplyTargetRow target = courtReviewRepository.findReviewReplyTarget(reviewId)
                .orElseThrow(() -> new ResourceNotFoundException("REVIEW_NOT_FOUND", Messages.get("review.not_found")));

        if (!tenantId.equals(target.tenantId())) {
            throw new ForbiddenAccessException("AUTH_FORBIDDEN_TENANT", Messages.get("review.reply_tenant_mismatch"));
        }

        UUID groupId = target.groupId();
        UUID reviewerUserId = target.userId();
        courtReviewRepository.updateLessorReply(reviewId, managerId, replyText.trim());

        recomputeGroupSummary(groupId, tenantId);
        evictGroupReviewCaches(groupId);
        CourtReviewItemDto updated = getSingleReview(reviewId, null);
        realtimeBridge.emitAfterCommit("review:replied", List.of("tenant:" + tenantId), Map.of(
                "groupId", groupId,
                "review", updated));
        if (userNotificationService != null && reviewerUserId != null && !reviewerUserId.equals(managerId)) {
            String snippet = replyText.trim();
            if (snippet.length() > 110)
                snippet = snippet.substring(0, 107) + "...";
            userNotificationService.notify(NotificationCommand.builder()
                    .userId(reviewerUserId)
                    .roleScope("USER")
                    .category("REVIEW_REPLY")
                    .priority("INFO")
                    .titleVi(Messages.vi("notif.review.reply_title"))
                    .titleEn(Messages.en("notif.review.reply_title"))
                    .bodyVi("\"" + snippet + "\"")
                    .bodyEn("\"" + snippet + "\"")
                    .targetPage("courts")
                    .entityType("RESOURCE_GROUP")
                    .entityId(groupId.toString())
                    .dedupeKey("review-reply:" + reviewId)
                    .build());
        }
        return updated;
    }

    @Transactional
    public CourtRatingSummaryDto recomputeGroupSummary(UUID groupId, UUID tenantId) {
        return courtReviewRepository.recomputeAndFetchGroupSummary(groupId, tenantId);
    }

    public void evictGroupReviewCaches(UUID groupId) {
        readCache.evictByPrefix(CACHE_SUMMARY_ALL);
        readCache.evictByPrefix(CACHE_FEED_PREFIX + groupId);
    }

    private CourtReviewFeedResponse loadGroupFeedFromDb(
            UUID groupId,
            Integer star,
            boolean hasComment,
            boolean hasMedia,
            boolean hasReply,
            String cursor,
            int limit) {
        CourtRatingSummaryDto summary = courtReviewRepository.findGroupSummary(groupId)
                .orElse(CourtRatingSummaryDto.empty(groupId));

        Instant cursorTime = null;
        UUID cursorId = null;
        if (cursor != null && !cursor.isBlank()) {
            String[] parts = cursor.split("_", 2);
            if (parts.length == 2) {
                cursorTime = Instant.ofEpochMilli(Long.parseLong(parts[0]));
                cursorId = UUID.fromString(parts[1]);
            }
        }

        List<CourtReviewItemDto> fetched = courtReviewRepository.findGroupReviews(
                groupId, star, hasComment, hasMedia, hasReply, cursorTime, cursorId, limit + 1);

        String nextCursor = null;
        if (fetched.size() > limit) {
            fetched = fetched.subList(0, limit);
            CourtReviewItemDto last = fetched.get(fetched.size() - 1);
            nextCursor = last.createdAt().toEpochMilli() + "_" + last.id();
        }

        return new CourtReviewFeedResponse(summary, fetched, nextCursor, List.of());
    }

    private List<EligibleBookingForReviewDto> listUserReviewableBookingsForGroup(UUID userId, UUID filterGroupId) {
        return courtReviewRepository.findReviewableBookingsForUser(userId, filterGroupId);
    }

    private Set<UUID> loadViewerHelpfulIds(UUID viewerId, List<CourtReviewItemDto> items) {
        if (viewerId == null || items.isEmpty())
            return Set.of();
        List<UUID> ids = items.stream().map(CourtReviewItemDto::id).toList();
        return courtReviewRepository.findViewerHelpfulVoteReviewIds(viewerId, ids);
    }

    private CourtReviewItemDto getSingleReview(UUID reviewId, UUID viewerId) {
        return courtReviewRepository.findReviewById(reviewId, viewerId)
                .orElseThrow(() -> new ResourceNotFoundException("REVIEW_NOT_FOUND", Messages.get("review.not_found")));
    }

    private List<String> sanitizeList(List<String> items, int max) {
        if (items == null || items.isEmpty())
            return List.of();
        return items.stream()
                .filter(Objects::nonNull)
                .map(String::trim)
                .filter(s -> !s.isEmpty() && s.length() <= 300)
                .distinct()
                .limit(max)
                .toList();
    }

    private String toJson(List<String> items) {
        try {
            return objectMapper.writeValueAsString(items == null ? List.of() : items);
        } catch (Exception ex) {
            return "[]";
        }
    }
}
