package com.yieldengine.validate;

import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.community.CreatePostRequest;
import com.yieldengine.record.community.SubmitReportRequest;
import com.yieldengine.record.community.UpsertKeywordRuleRequest;
import com.yieldengine.record.review.SubmitReviewRequest;
import com.yieldengine.service.AntiToxicScannerService;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Set;

/**
 * Dedicated clean-code validator for Shopee-style Court Reviews, Facebook-style Community Posts,
 * Comments, Reactions, and Trust & Safety Moderation rules.
 */
@Component
public class ReviewAndCommunityValidator {

    private static final Set<String> VALID_POST_TYPES = Set.of(
            "FIND_OPPONENT", "FIND_COURT", "RECRUIT_PLAYERS", "EXPERIENCE_SHARE"
    );
    private static final Set<String> VALID_REACTIONS = Set.of(
            "LIKE", "LOVE", "FIRE", "HAHA", "WOW", "SAD", "ANGRY"
    );
    private static final Set<String> VALID_REPORT_TARGETS = Set.of("POST", "COMMENT", "REVIEW");
    private static final Set<String> VALID_KEYWORD_CATEGORIES = Set.of(
            "PROFANITY", "HARASSMENT", "GAMBLING_SCAM", "SPAM_LINK", "HATE_SPEECH"
    );
    private static final Set<String> VALID_KEYWORD_SEVERITIES = Set.of("BLOCK_IMMEDIATE", "HOLD_FOR_REVIEW");

    private static final DateTimeFormatter VI_TIME_FMT = DateTimeFormatter.ofPattern("HH:mm dd/MM/yyyy")
            .withZone(ZoneId.of("Asia/Ho_Chi_Minh"));

    public void validateReviewSubmission(SubmitReviewRequest req, AntiToxicScannerService.ScanVerdict scan) {
        validateStars(req.overallRating());
        if (req.surfaceRating() != null) validateStars(req.surfaceRating());
        if (req.lightingRating() != null) validateStars(req.lightingRating());
        if (req.serviceRating() != null) validateStars(req.serviceRating());

        String text = req.commentText() != null ? req.commentText().trim() : "";
        if (text.length() > 1500) {
            throw new IllegalArgumentException(Messages.get("review.comment_too_long"));
        }
        if (req.mediaUrls() != null && req.mediaUrls().size() > 6) {
            throw new IllegalArgumentException(Messages.get("review.media_limit_exceeded"));
        }
        if (scan.blockedImmediate()) {
            throw new BusinessConflictException(
                    "CONTENT_TOXIC_BLOCKED",
                    Messages.get("community.toxic_blocked", formatFlags(scan.matchedFlags()))
            );
        }
    }

    public void validateLessorReply(String replyText, AntiToxicScannerService.ScanVerdict scan) {
        if (replyText == null || replyText.trim().isEmpty()) {
            throw new IllegalArgumentException(Messages.get("review.reply_blank"));
        }
        if (replyText.trim().length() > 1000) {
            throw new IllegalArgumentException(Messages.get("review.reply_too_long"));
        }
        if (scan.blockedImmediate()) {
            throw new BusinessConflictException(
                    "CONTENT_TOXIC_BLOCKED",
                    Messages.get("community.toxic_blocked", formatFlags(scan.matchedFlags()))
            );
        }
    }

    public void validateUserNotMuted(Instant mutedUntil, String muteReason) {
        if (mutedUntil != null && mutedUntil.isAfter(Instant.now())) {
            String untilStr = VI_TIME_FMT.format(mutedUntil);
            throw new BusinessConflictException(
                    "COMMUNITY_USER_MUTED",
                    Messages.get("community.user_muted", untilStr, muteReason != null ? muteReason : Messages.get("community.default_mute_reason"))
            );
        }
    }

    public void validatePostCreation(CreatePostRequest req, AntiToxicScannerService.ScanVerdict scan) {
        String type = req.postType() != null ? req.postType().trim().toUpperCase() : "";
        if (!VALID_POST_TYPES.contains(type)) {
            throw new IllegalArgumentException(Messages.get("community.post_type_invalid"));
        }
        if (req.sportCode() == null || req.sportCode().trim().isEmpty() || req.sportCode().trim().length() > 40) {
            throw new IllegalArgumentException(Messages.get("community.sport_code_required"));
        }
        String body = req.body() != null ? req.body().trim() : "";
        if (body.length() < 10 || body.length() > 3000) {
            throw new IllegalArgumentException(Messages.get("community.post_body_invalid"));
        }
        if (req.title() != null && req.title().trim().length() > 180) {
            throw new IllegalArgumentException(Messages.get("community.post_title_too_long"));
        }
        if (req.slotsNeeded() != null && (req.slotsNeeded() < 0 || req.slotsNeeded() > 40)) {
            throw new IllegalArgumentException(Messages.get("community.slots_needed_range"));
        }
        if (scan.blockedImmediate()) {
            throw new BusinessConflictException(
                    "CONTENT_TOXIC_BLOCKED",
                    Messages.get("community.toxic_blocked", formatFlags(scan.matchedFlags()))
            );
        }
    }

    public void validateCommentCreation(String rawBody, AntiToxicScannerService.ScanVerdict scan) {
        String body = rawBody != null ? rawBody.trim() : "";
        if (body.isEmpty() || body.length() > 1000) {
            throw new IllegalArgumentException(Messages.get("community.comment_body_invalid"));
        }
        if (scan.blockedImmediate()) {
            throw new BusinessConflictException(
                    "CONTENT_TOXIC_BLOCKED",
                    Messages.get("community.toxic_blocked", formatFlags(scan.matchedFlags()))
            );
        }
    }

    public String normalizeReactionType(String raw) {
        String upper = raw != null ? raw.trim().toUpperCase() : "";
        if (!VALID_REACTIONS.contains(upper)) {
            throw new IllegalArgumentException(
                    Messages.get("community.reaction_invalid")
            );
        }
        return upper;
    }

    public void validateReportSubmission(SubmitReportRequest req) {
        String targetType = req.targetType() != null ? req.targetType().trim().toUpperCase() : "";
        if (!VALID_REPORT_TARGETS.contains(targetType)) {
            throw new IllegalArgumentException(Messages.get("community.report_target_invalid"));
        }
        if (req.targetId() == null) {
            throw new IllegalArgumentException(Messages.get("community.report_target_id_required"));
        }
        if (req.reasonCode() == null || req.reasonCode().trim().isEmpty() || req.reasonCode().trim().length() > 40) {
            throw new IllegalArgumentException(Messages.get("community.report_reason_required"));
        }
    }

    public void validateKeywordRule(UpsertKeywordRuleRequest req) {
        String pat = req.pattern() != null ? req.pattern().trim() : "";
        if (pat.length() < 2 || pat.length() > 120) {
            throw new IllegalArgumentException(Messages.get("community.keyword_invalid"));
        }
        String cat = req.category() != null ? req.category().trim().toUpperCase() : "";
        if (!VALID_KEYWORD_CATEGORIES.contains(cat)) {
            throw new IllegalArgumentException(Messages.get("community.keyword_category_invalid"));
        }
        String sev = req.severity() != null ? req.severity().trim().toUpperCase() : "";
        if (!VALID_KEYWORD_SEVERITIES.contains(sev)) {
            throw new IllegalArgumentException(Messages.get("community.keyword_severity_invalid"));
        }
    }

    private static void validateStars(int rating) {
        if (rating < 1 || rating > 5) {
            throw new IllegalArgumentException(Messages.get("review.rating_out_of_range"));
        }
    }

    private static String formatFlags(List<String> flags) {
        if (flags == null || flags.isEmpty()) return Messages.get("community.default_flag_label");
        return flags.get(0).split(":")[0];
    }
}

