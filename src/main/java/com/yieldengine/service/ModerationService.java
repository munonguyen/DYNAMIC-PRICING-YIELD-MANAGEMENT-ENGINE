package com.yieldengine.service;

import com.yieldengine.id.UuidV7;

import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.ErrorCode;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.account.NotificationCommand;
import com.yieldengine.record.community.CommunityCommentDto;
import com.yieldengine.record.community.CommunityPostDto;
import com.yieldengine.record.community.ModerationDashboardDto;
import com.yieldengine.record.community.ModerationDecisionRequest;
import com.yieldengine.record.community.ModerationReportDto;
import com.yieldengine.record.community.MuteUserRequest;
import com.yieldengine.record.community.ToxicKeywordDto;
import com.yieldengine.record.community.UpsertKeywordRuleRequest;
import com.yieldengine.record.community.UserMuteStatusDto;
import com.yieldengine.repository.custom.ModerationRepositoryCustom;
import com.yieldengine.validate.ReviewAndCommunityValidator;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * Trust & Safety Moderation governance service for MODERATOR and ADMIN roles.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class ModerationService {

    private final ModerationRepositoryCustom moderationRepository;
    private final CommunityHubService communityService;
    private final CourtReviewService courtReviewService;
    private final AntiToxicScannerService antiToxicScanner;
    private final ReviewAndCommunityValidator validator;
    private final RealtimeEventBridge realtimeBridge;

    @Autowired(required = false)
    private UserNotificationService userNotificationService;

    @Transactional(readOnly = true)
    public ModerationDashboardDto getDashboardOverview() {
        return new ModerationDashboardDto(
                moderationRepository.countPendingPosts(),
                moderationRepository.countHeldComments(),
                moderationRepository.countOpenReports(),
                moderationRepository.countActiveKeywords(),
                moderationRepository.countMutedUsers(),
                moderationRepository.findPendingPosts(60),
                moderationRepository.findFlaggedComments(60),
                moderationRepository.findOpenReports(60)
        );
    }

    @Transactional
    public CommunityPostDto decidePost(UUID moderatorId, UUID postId, ModerationDecisionRequest req) {
        String action = normalizeDecision(req.action());
        var previous = moderationRepository.lockPostState(postId)
                .orElseThrow(() -> new ResourceNotFoundException(ErrorCode.COMMUNITY_POST_NOT_FOUND, Messages.get("community.post_not_found")));
        UUID authorId = previous.authorId();
        String nextStatus = switch (action) {
            case "APPROVE" -> "APPROVED";
            case "HIDE" -> "HIDDEN_BY_MOD";
            default -> "REJECTED";
        };
        if (nextStatus.equals(previous.status())) {
            moderationRepository.refreshApprovedPostCount(authorId);
            moderationRepository.resolveOpenReportsForTarget("POST", postId, moderatorId,
                    "APPROVE".equals(action) ? "DISMISSED" : "RESOLVED_ACTIONED", req.note());
            return communityService.getPostById(postId, null);
        }
        String note = req.note() != null ? req.note().trim() : null;

        if ("APPROVE".equals(action)) {
            moderationRepository.approvePost(postId, moderatorId, note);
            moderationRepository.resolveOpenReportsForTarget("POST", postId, moderatorId, "DISMISSED", note);
        } else {
            String targetStatus = "HIDE".equals(action) ? "HIDDEN_BY_MOD" : "REJECTED";
            moderationRepository.rejectOrHidePost(postId, targetStatus, moderatorId, note);
            moderationRepository.resolveOpenReportsForTarget("POST", postId, moderatorId, "RESOLVED_ACTIONED", note);
        }

        moderationRepository.refreshApprovedPostCount(authorId);

        communityService.evictFeedCaches();
        CommunityPostDto updated = communityService.getPostById(postId, null);

        if ("APPROVE".equals(action)) {
            realtimeBridge.emitAfterCommit(
                    "community:post_approved",
                    List.of("community:feed", "user:" + authorId, "role:MODERATOR"),
                    Map.of("post", updated)
            );
            if (userNotificationService != null) {
                userNotificationService.notify(NotificationCommand.builder()
                        .userId(authorId)
                        .roleScope("USER")
                        .category("COMMUNITY_MOD")
                        .priority("SUCCESS")
                        .titleVi(Messages.vi("moderation.post_approved_title"))
                        .titleEn(Messages.en("moderation.post_approved_title"))
                        .bodyVi(Messages.vi("moderation.post_approved_body"))
                        .bodyEn(Messages.en("moderation.post_approved_body"))
                        .targetPage("community")
                        .entityType("COMMUNITY_POST")
                        .entityId(postId.toString())
                        .dedupeKey("mod-post:" + postId + ":APPROVED")
                        .build());
            }
        } else {
            realtimeBridge.emitAfterCommit(
                    "community:post_removed",
                    List.of("community:feed", "user:" + authorId, "role:MODERATOR"),
                    Map.of("postId", postId, "status", updated.status(), "note", note != null ? note : "")
            );
            if (userNotificationService != null) {
                userNotificationService.notify(NotificationCommand.builder()
                        .userId(authorId)
                        .roleScope("USER")
                        .category("COMMUNITY_MOD")
                        .priority("URGENT")
                        .titleVi(Messages.vi("moderation.post_hidden_title"))
                        .titleEn(Messages.en("moderation.post_hidden_title"))
                        .bodyVi(note != null && !note.isBlank()
                                ? Messages.vi("moderation.post_hidden_note", note)
                                : Messages.vi("moderation.post_hidden_default"))
                        .bodyEn(note != null && !note.isBlank()
                                ? Messages.en("moderation.post_hidden_note", note)
                                : Messages.en("moderation.post_hidden_default"))
                        .targetPage("community")
                        .entityType("COMMUNITY_POST")
                        .entityId(postId.toString())
                        .dedupeKey("mod-post:" + postId + ":" + updated.status())
                        .build());
            }
        }
        return updated;
    }

    @Transactional
    public CommunityCommentDto decideComment(UUID moderatorId, UUID commentId, ModerationDecisionRequest req) {
        String action = normalizeDecision(req.action());
        UUID postId = moderationRepository.findCommentPostId(commentId)
                .orElseThrow(() -> new ResourceNotFoundException(ErrorCode.COMMUNITY_COMMENT_NOT_FOUND, Messages.get("moderation.comment_not_found")));
        String nextStatus = "APPROVE".equals(action) ? "APPROVED" : "REJECTED";

        moderationRepository.updateCommentStatus(commentId, nextStatus);
        communityService.recomputePostCommentCount(postId);
        communityService.readCacheEvictComment(postId);

        CommunityCommentDto updated = moderationRepository.findCommentById(commentId).orElseThrow();

        if ("APPROVE".equals(action)) {
            moderationRepository.resolveOpenReportsForTarget("COMMENT", commentId, moderatorId, "DISMISSED", req.note());
            Integer totalComments = moderationRepository.findPostCommentCount(postId);
            realtimeBridge.emitAfterCommit(
                    "community:comment_created",
                    List.of("community:post:" + postId, "community:feed", "role:MODERATOR"),
                    Map.of("postId", postId, "comment", updated, "commentCount", totalComments != null ? totalComments : 1)
            );
        } else {
            moderationRepository.resolveOpenReportsForTarget("COMMENT", commentId, moderatorId, "RESOLVED_ACTIONED", req.note());
            realtimeBridge.emitAfterCommit(
                    "community:comment_removed",
                    List.of("community:post:" + postId, "community:feed", "role:MODERATOR"),
                    Map.of("postId", postId, "commentId", commentId)
            );
        }
        return updated;
    }

    @Transactional
    public Map<String, Object> decideReview(UUID moderatorId, UUID reviewId, ModerationDecisionRequest req) {
        String action = normalizeDecision(req.action());
        var scope = moderationRepository.findReviewScope(reviewId)
                .orElseThrow(() -> new ResourceNotFoundException(ErrorCode.REVIEW_NOT_FOUND, Messages.get("moderation.review_not_found")));
        String nextStatus = "APPROVE".equals(action) ? "VISIBLE" : "HIDDEN_BY_MOD";

        moderationRepository.updateReviewStatus(reviewId, nextStatus, req.note());
        moderationRepository.resolveOpenReportsForTarget(
                "REVIEW",
                reviewId,
                moderatorId,
                "APPROVE".equals(action) ? "DISMISSED" : "RESOLVED_ACTIONED",
                req.note()
        );
        courtReviewService.recomputeGroupSummary(scope.groupId(), scope.tenantId());
        courtReviewService.evictGroupReviewCaches(scope.groupId());
        return Map.of("reviewId", reviewId, "status", nextStatus);
    }

    @Transactional
    public Map<String, Object> resolveReport(UUID moderatorId, UUID reportId, ModerationDecisionRequest req) {
        String action = req.action() != null ? req.action().trim().toUpperCase(Locale.ROOT) : "DISMISS";
        if (!Set.of("DISMISS", "ACTION", "HIDE", "REJECT").contains(action)) {
            throw new IllegalArgumentException("Unsupported moderation report action.");
        }
        String nextStatus = ("ACTION".equals(action) || "HIDE".equals(action) || "REJECT".equals(action))
                ? "RESOLVED_ACTIONED"
                : "DISMISSED";

        var target = moderationRepository.findReportTarget(reportId)
                .orElseThrow(() -> new ResourceNotFoundException(ErrorCode.REPORT_NOT_FOUND, Messages.get("moderation.report_not_found")));

        if ("RESOLVED_ACTIONED".equals(nextStatus)) {
            String targetType = target.targetType();
            UUID targetId = target.targetId();
            if ("POST".equals(targetType)) {
                decidePost(moderatorId, targetId, new ModerationDecisionRequest("HIDE", req.note()));
            } else if ("COMMENT".equals(targetType)) {
                decideComment(moderatorId, targetId, new ModerationDecisionRequest("HIDE", req.note()));
            } else if ("REVIEW".equals(targetType)) {
                decideReview(moderatorId, targetId, new ModerationDecisionRequest("HIDE", req.note()));
            }
        } else {
            moderationRepository.dismissReport(reportId, moderatorId, req.note());
        }
        return Map.of("reportId", reportId, "status", nextStatus);
    }

    @Transactional
    public UserMuteStatusDto muteOrUnmuteUser(UUID moderatorId, UUID targetUserId, MuteUserRequest req) {
        int hours = req.durationHours();
        if (hours <= 0) {
            moderationRepository.unmuteUserProfile(targetUserId, moderatorId);
        } else {
            Instant until = Instant.now().plus(Math.min(hours, 24 * 365), ChronoUnit.HOURS);
            String reason = req.reason() != null && !req.reason().isBlank()
                    ? req.reason().trim()
                    : Messages.get("moderation.default_mute_reason");
            moderationRepository.muteUserProfile(targetUserId, until, reason, moderatorId);
        }
        UserMuteStatusDto status = communityService.loadUserSafety(targetUserId);
        log.info("Moderator {} {} community user {} (hours={})",
                moderatorId, hours <= 0 ? "unmuted" : "muted", targetUserId, hours);
        realtimeBridge.emitAfterCommit("community:safety_updated", List.of("user:" + targetUserId), status);
        return status;
    }

    @Transactional(readOnly = true)
    public List<ToxicKeywordDto> listKeywordRules() {
        return antiToxicScanner.listAllRulesFromDb().stream()
                .map(r -> new ToxicKeywordDto(r.id(), r.pattern(), r.category(), r.severity(), r.active()))
                .toList();
    }

    @Transactional
    public ToxicKeywordDto upsertKeywordRule(UUID moderatorId, UpsertKeywordRuleRequest req) {
        validator.validateKeywordRule(req);
        String pat = req.pattern().trim().toLowerCase(Locale.ROOT);
        String cat = req.category().trim().toUpperCase(Locale.ROOT);
        String sev = req.severity().trim().toUpperCase(Locale.ROOT);
        boolean active = req.active() == null || req.active();
        UUID id = UuidV7.next();

        moderationRepository.upsertKeywordRule(id, pat, cat, sev, active, moderatorId);
        antiToxicScanner.invalidateCache();
        return moderationRepository.findKeywordRuleByPattern(pat).orElseThrow();
    }

    @Transactional
    public void deleteKeywordRule(UUID ruleId) {
        int removed = moderationRepository.deleteKeywordRuleById(ruleId);
        if (removed == 0) {
            throw new ResourceNotFoundException(ErrorCode.KEYWORD_RULE_NOT_FOUND, Messages.get("moderation.keyword_rule_not_found"));
        }
        antiToxicScanner.invalidateCache();
    }

    private static String normalizeDecision(String raw) {
        String upper = raw != null ? raw.trim().toUpperCase(Locale.ROOT) : "";
        if (!Set.of("APPROVE", "REJECT", "HIDE").contains(upper)) {
            throw new IllegalArgumentException(Messages.get("moderation.invalid_decision"));
        }
        return upper;
    }
}

