package com.yieldengine.repository.custom;

import com.yieldengine.record.community.CommunityCommentDto;
import com.yieldengine.record.community.CommunityPostDto;
import com.yieldengine.record.community.ModerationReportDto;
import com.yieldengine.record.community.ToxicKeywordDto;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ModerationRepositoryCustom {

    long countPendingPosts();

    long countHeldComments();

    long countOpenReports();

    long countActiveKeywords();

    long countMutedUsers();

    List<CommunityPostDto> findPendingPosts(int limit);

    List<CommunityCommentDto> findFlaggedComments(int limit);

    List<ModerationReportDto> findOpenReports(int limit);

    Optional<PostState> lockPostState(UUID postId);

    void refreshApprovedPostCount(UUID authorId);

    void approvePost(UUID postId, UUID moderatorId, String note);

    void rejectOrHidePost(UUID postId, String status, UUID moderatorId, String note);

    Optional<UUID> findCommentPostId(UUID commentId);

    void updateCommentStatus(UUID commentId, String status);

    Optional<CommunityCommentDto> findCommentById(UUID commentId);

    Integer findPostCommentCount(UUID postId);

    Optional<ReviewScope> findReviewScope(UUID reviewId);

    void updateReviewStatus(UUID reviewId, String status, String note);

    Optional<ReportTarget> findReportTarget(UUID reportId);

    void dismissReport(UUID reportId, UUID moderatorId, String note);

    void resolveOpenReportsForTarget(String targetType, UUID targetId, UUID modId, String status, String note);

    void unmuteUserProfile(UUID targetUserId, UUID moderatorId);

    void muteUserProfile(UUID targetUserId, Instant mutedUntil, String reason, UUID moderatorId);

    void upsertKeywordRule(UUID id, String pattern, String category, String severity, boolean active, UUID moderatorId);

    Optional<ToxicKeywordDto> findKeywordRuleByPattern(String pattern);

    int deleteKeywordRuleById(UUID ruleId);

    record ReviewScope(UUID groupId, UUID tenantId) {}

    record PostState(UUID authorId, String status) {}

    record ReportTarget(String targetType, UUID targetId) {}
}

