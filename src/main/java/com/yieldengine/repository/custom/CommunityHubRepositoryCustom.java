package com.yieldengine.repository.custom;

import com.yieldengine.record.community.CommunityCommentDto;
import com.yieldengine.record.community.CommunityPostDto;
import com.yieldengine.record.community.UserMuteStatusDto;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

public interface CommunityHubRepositoryCustom {

    List<CommunityPostDto> findPostsByAuthor(UUID userId);

    List<CommunityPostDto> findProfilePosts(UUID userId, boolean owner, Instant cursorTime, UUID cursorId, int fetchLimit);
    long countProfilePosts(UUID userId, boolean owner);

    boolean isActiveResourceGroup(UUID groupId);

    void insertPost(
            UUID postId,
            UUID authorId,
            String authorName,
            String authorRole,
            String postType,
            String sportCode,
            String title,
            String body,
            String districtArea,
            String playTimeText,
            String skillLevel,
            int slotsNeeded,
            int slotsFilled,
            UUID linkedGroupId,
            String mediaUrlsJson,
            int riskScore,
            String riskFlagsJson
    );

    Optional<PostMatchRow> findPostMatchInfo(UUID postId);

    void updatePostMatchStatus(UUID postId, int slotsFilled, boolean matchOpen);

    List<CommunityCommentDto> findApprovedCommentsByPost(UUID postId);

    Optional<PostCommentTargetRow> findPostForComment(UUID postId);

    boolean commentExistsInPost(UUID commentId, UUID postId);

    void insertComment(
            UUID commentId,
            UUID postId,
            UUID parentCommentId,
            UUID authorId,
            String authorName,
            String authorRole,
            String body,
            String status,
            int riskScore
    );

    void incrementPostCommentCount(UUID postId);

    Optional<CommunityCommentDto> findCommentById(UUID commentId);

    int findPostCommentCount(UUID postId);

    boolean isApprovedPost(UUID postId);

    Optional<String> findViewerReactionForPost(UUID postId, UUID userId);

    void deletePostReaction(UUID postId, UUID userId);

    void upsertPostReaction(UUID postId, UUID userId, String reactionType);

    ReactionCountsRow recomputeAndFetchPostReactionCounts(UUID postId);

    boolean reportTargetExists(String targetType, UUID targetId);

    int insertModerationReportIfAbsent(
            UUID reportId,
            String targetType,
            UUID targetId,
            UUID reporterId,
            String reasonCode,
            String details
    );

    void incrementPostReportCount(UUID postId);

    Optional<CommentReportStateRow> incrementAndFetchCommentReportState(UUID commentId);

    void autoHideComment(UUID commentId);

    int countOpenReviewReports(UUID reviewId);

    void markReviewReportedIfVisible(UUID reviewId, String reasonCode);

    Optional<UUID> findReviewGroupId(UUID reviewId);

    UserMuteStatusDto loadUserSafety(UUID userId);

    Optional<CommunityPostDto> findPostById(UUID postId);

    void recomputePostCommentCount(UUID postId);

    List<CommunityPostDto> findPublicApprovedPosts(
            String sportCode,
            String postType,
            String searchQuery,
            Instant cursorTime,
            UUID cursorId,
            int fetchLimit
    );

    Map<UUID, String> findViewerReactions(UUID viewerId, List<UUID> postIds);

    String resolveAuthorName(UUID userId, String fallback);

    record PostMatchRow(UUID authorId, int slotsNeeded, int slotsFilled, boolean matchOpen) {}

    record PostCommentTargetRow(UUID id, String status, UUID authorId) {}

    record ReactionCountsRow(
            int likeCount,
            int fireCount,
            int loveCount,
            int hahaCount,
            int wowCount,
            int sadCount,
            int angryCount
    ) {}

    record CommentReportStateRow(UUID postId, int reportCount, String status) {}
}

