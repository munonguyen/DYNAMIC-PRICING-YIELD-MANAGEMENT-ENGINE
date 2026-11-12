package com.yieldengine.controller.publicapi;

import com.yieldengine.constant.SystemConstant;
import com.yieldengine.record.review.CourtRatingSummaryDto;
import com.yieldengine.record.review.CourtReviewFeedResponse;
import com.yieldengine.record.review.CourtReviewItemDto;
import com.yieldengine.record.review.EligibleBookingForReviewDto;
import com.yieldengine.record.review.LessorReplyRequest;
import com.yieldengine.record.review.SubmitReviewRequest;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.AuthContext;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.CourtReviewService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;
import java.util.UUID;

@Tag(name = "[PUBLIC & USER & LESSOR] Shopee-Style Court Reviews", description = "Verified court product ratings, 1-5 star filter feed, helpful votes and official lessor replies")
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class CourtReviewController {

    private final CourtReviewService reviewService;
    private final RbacGuard rbacGuard;

    @Operation(summary = "[PUBLIC] Bulk O(1) court rating summaries for marketplace cards")
    @GetMapping("/listings/rating-summaries")
    public ResponseEntity<Map<UUID, CourtRatingSummaryDto>> getAllSummaries() {
        return ResponseEntity.ok(reviewService.getAllGroupSummaries());
    }

    @Operation(summary = "[PUBLIC] Shopee-style review summary + cursor-paginated review feed")
    @GetMapping("/listings/{groupId}/reviews")
    public ResponseEntity<CourtReviewFeedResponse> getGroupReviews(
            @PathVariable UUID groupId,
            @RequestParam(required = false) Integer star,
            @RequestParam(required = false, defaultValue = "false") boolean hasComment,
            @RequestParam(required = false, defaultValue = "false") boolean hasMedia,
            @RequestParam(required = false, defaultValue = "false") boolean hasReply,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false, defaultValue = "12") int limit
    ) {
        UUID viewerId = AuthContext.current().map(SessionPrincipal::userId).orElse(null);
        return ResponseEntity.ok(reviewService.getGroupReviewFeed(groupId, star, hasComment, hasMedia, hasReply, cursor, limit, viewerId));
    }

    @Operation(summary = "[USER] List player's completed/checked-in bookings eligible to review")
    @GetMapping("/users/me/reviewable-bookings")
    public ResponseEntity<List<EligibleBookingForReviewDto>> listMyReviewableBookings() {
        SessionPrincipal user = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(reviewService.listUserReviewableBookings(user.userId()));
    }

    @Operation(summary = "[USER] Submit a verified Shopee-style court review for a completed reservation")
    @PostMapping("/listings/{groupId}/reviews")
    public ResponseEntity<CourtReviewItemDto> submitReview(
            @PathVariable UUID groupId,
            @Valid @RequestBody SubmitReviewRequest request
    ) {
        SessionPrincipal user = rbacGuard.requireAuthenticated();
        return ResponseEntity.status(HttpStatus.CREATED).body(reviewService.submitReview(user.userId(), groupId, request));
    }

    @Operation(summary = "[USER] Edit an existing review authored by the current player")
    @PatchMapping("/reviews/{reviewId}")
    public ResponseEntity<CourtReviewItemDto> updateReview(
            @PathVariable UUID reviewId,
            @Valid @RequestBody SubmitReviewRequest request
    ) {
        SessionPrincipal user = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(reviewService.updateReview(user.userId(), reviewId, request));
    }

    @Operation(summary = "[USER] Toggle helpful upvote on a court review")
    @PostMapping("/reviews/{reviewId}/helpful")
    public ResponseEntity<Map<String, Object>> toggleHelpful(@PathVariable UUID reviewId) {
        SessionPrincipal user = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(reviewService.toggleHelpful(user.userId(), reviewId));
    }

    @Operation(summary = "[MANAGER / STAFF] List customer reviews belonging to the current venue tenant")
    @GetMapping("/lessor/reviews")
    public ResponseEntity<List<CourtReviewItemDto>> listLessorReviews(
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(required = false) Integer star,
            @RequestParam(required = false, defaultValue = "false") boolean unrepliedOnly,
            @RequestParam(required = false, defaultValue = "50") int limit
    ) {
        UUID authorizedTenant = rbacGuard.resolveAuthorizedTenantId(tenantId, SystemConstant.ROLE_MANAGER, SystemConstant.ROLE_STAFF);
        return ResponseEntity.ok(reviewService.listTenantReviews(authorizedTenant, star, unrepliedOnly, limit));
    }

    @Operation(summary = "[MANAGER] Post official Lessor reply on a customer court review")
    @PostMapping("/lessor/reviews/{reviewId}/reply")
    public ResponseEntity<CourtReviewItemDto> replyToReview(
            @PathVariable UUID reviewId,
            @RequestParam(required = false) UUID tenantId,
            @Valid @RequestBody LessorReplyRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        UUID authorizedTenant = rbacGuard.resolveAuthorizedTenantId(tenantId, SystemConstant.ROLE_MANAGER);
        return ResponseEntity.ok(reviewService.replyToReview(actor.userId(), authorizedTenant, reviewId, request != null ? request.replyText() : ""));
    }
}

