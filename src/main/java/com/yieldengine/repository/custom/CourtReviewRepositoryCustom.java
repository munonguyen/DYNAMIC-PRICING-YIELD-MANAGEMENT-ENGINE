package com.yieldengine.repository.custom;

import com.yieldengine.record.review.CourtRatingSummaryDto;
import com.yieldengine.record.review.CourtReviewItemDto;
import com.yieldengine.record.review.EligibleBookingForReviewDto;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

public interface CourtReviewRepositoryCustom {

    Map<UUID, CourtRatingSummaryDto> findAllGroupSummaries();

    Optional<CourtRatingSummaryDto> findGroupSummary(UUID groupId);

    Optional<EligibleReservationRow> findReservationForReview(UUID reservationId, UUID userId);

    boolean reviewExistsForReservation(UUID reservationId);

    void insertReview(
            UUID reviewId,
            UUID reservationId,
            UUID tenantId,
            UUID groupId,
            UUID unitId,
            UUID userId,
            String authorDisplayName,
            boolean anonymous,
            int overallRating,
            int surfaceRating,
            int lightingRating,
            int serviceRating,
            String quickTagsJson,
            String commentText,
            String mediaUrlsJson,
            String status,
            Instant playedAt
    );

    Optional<ReviewEditTargetRow> findReviewForEdit(UUID reviewId);

    void updateReview(
            UUID reviewId,
            int overallRating,
            int surfaceRating,
            int lightingRating,
            int serviceRating,
            String quickTagsJson,
            String commentText,
            String mediaUrlsJson,
            boolean anonymous
    );

    Optional<UUID> findVisibleReviewGroupId(UUID reviewId);

    int deleteHelpfulVote(UUID reviewId, UUID userId);

    void insertHelpfulVoteIfAbsent(UUID reviewId, UUID userId);

    int countAndSyncHelpfulVotes(UUID reviewId);

    List<CourtReviewItemDto> findTenantReviews(UUID tenantId, Integer star, boolean unrepliedOnly, int limit);

    Optional<ReviewReplyTargetRow> findReviewReplyTarget(UUID reviewId);

    void updateLessorReply(UUID reviewId, UUID managerId, String replyText);

    CourtRatingSummaryDto recomputeAndFetchGroupSummary(UUID groupId, UUID tenantId);

    List<CourtReviewItemDto> findGroupReviews(
            UUID groupId,
            Integer star,
            boolean hasComment,
            boolean hasMedia,
            boolean hasReply,
            Instant cursorTime,
            UUID cursorId,
            int fetchLimit
    );

    List<EligibleBookingForReviewDto> findReviewableBookingsForUser(UUID userId, UUID filterGroupId);

    Set<UUID> findViewerHelpfulVoteReviewIds(UUID viewerId, List<UUID> reviewIds);

    Optional<CourtReviewItemDto> findReviewById(UUID reviewId, UUID viewerId);

    String resolveAuthorName(UUID userId);

    record EligibleReservationRow(
            UUID id,
            UUID tenantId,
            UUID groupId,
            UUID unitId,
            Instant slotStart,
            String status,
            Instant checkedInAt
    ) {}

    record ReviewEditTargetRow(UUID id, UUID userId, UUID groupId, UUID tenantId, int editCount) {}

    record ReviewReplyTargetRow(UUID groupId, UUID tenantId, UUID userId) {}
}

