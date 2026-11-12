package com.yieldengine.controller.publicapi;

import com.yieldengine.record.community.CommunityCommentDto;
import com.yieldengine.record.community.CommunityFeedResponse;
import com.yieldengine.record.community.CommunityPostDto;
import com.yieldengine.record.community.CreateCommentRequest;
import com.yieldengine.record.community.CreatePostRequest;
import com.yieldengine.record.community.ReactPostRequest;
import com.yieldengine.record.community.SubmitReportRequest;
import com.yieldengine.record.community.UpdatePostMatchStatusRequest;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.AuthContext;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.CommunityHubService;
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

@Tag(name = "[PUBLIC & USER] Sports Community Hub", description = "Facebook-style matchmaking feed, realtime comments, reactions, and anti-toxic report flow")
@RestController
@RequestMapping("/api/v1/community")
@RequiredArgsConstructor
public class CommunityController {

    private final CommunityHubService communityService;
    private final RbacGuard rbacGuard;

    @Operation(summary = "[PUBLIC] Browse approved community matchmaking and court-finding feed")
    @GetMapping("/posts")
    public ResponseEntity<CommunityFeedResponse> getFeed(
            @RequestParam(required = false, defaultValue = "ALL") String sport,
            @RequestParam(required = false, defaultValue = "ALL") String type,
            @RequestParam(required = false, defaultValue = "") String q,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false, defaultValue = "15") int limit
    ) {
        UUID viewerId = AuthContext.current().map(SessionPrincipal::userId).orElse(null);
        return ResponseEntity.ok(communityService.getPublicFeed(sport, type, q, cursor, limit, viewerId));
    }

    @Operation(summary = "[USER] List current user's submitted posts across moderation states")
    @GetMapping("/my-posts")
    public ResponseEntity<List<CommunityPostDto>> getMyPosts() {
        SessionPrincipal user = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(communityService.listMyPosts(user.userId()));
    }

    @Operation(summary = "[USER] Submit a new community post (scanned immediately & queued for MODERATOR approval)")
    @PostMapping("/posts")
    public ResponseEntity<CommunityPostDto> createPost(@Valid @RequestBody CreatePostRequest request) {
        SessionPrincipal user = rbacGuard.requireAuthenticated();
        return ResponseEntity.status(HttpStatus.CREATED).body(communityService.createPost(user, request));
    }

    @Operation(summary = "[USER] Update filled slots or close/reopen a matchmaking post")
    @PatchMapping("/posts/{postId}/match-status")
    public ResponseEntity<CommunityPostDto> updateMatchStatus(
            @PathVariable UUID postId,
            @Valid @RequestBody UpdatePostMatchStatusRequest request
    ) {
        SessionPrincipal user = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(communityService.updateMatchStatus(user, postId, request));
    }

    @Operation(summary = "[PUBLIC] Fetch approved 2-level comments for a community post")
    @GetMapping("/posts/{postId}/comments")
    public ResponseEntity<List<CommunityCommentDto>> listComments(@PathVariable UUID postId) {
        return ResponseEntity.ok(communityService.listPostComments(postId));
    }

    @Operation(summary = "[USER] Post a low-latency realtime comment or reply with anti-toxic screening")
    @PostMapping("/posts/{postId}/comments")
    public ResponseEntity<CommunityCommentDto> createComment(
            @PathVariable UUID postId,
            @Valid @RequestBody CreateCommentRequest request
    ) {
        SessionPrincipal user = rbacGuard.requireAuthenticated();
        return ResponseEntity.status(HttpStatus.CREATED).body(communityService.createComment(user, postId, request));
    }

    @Operation(summary = "[USER] Toggle Facebook-style reaction (LIKE, LOVE, FIRE, HAHA, WOW, SAD, ANGRY) on a community post")
    @PostMapping("/posts/{postId}/react")
    public ResponseEntity<Map<String, Object>> toggleReaction(
            @PathVariable UUID postId,
            @Valid @RequestBody ReactPostRequest request
    ) {
        SessionPrincipal user = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(communityService.toggleReaction(user.userId(), postId, request != null ? request.reactionType() : "LIKE"));
    }

    @Operation(summary = "[USER] Report abusive/toxic community post, comment or court review")
    @PostMapping("/reports")
    public ResponseEntity<Map<String, Object>> submitReport(@Valid @RequestBody SubmitReportRequest request) {
        SessionPrincipal user = rbacGuard.requireAuthenticated();
        return ResponseEntity.status(HttpStatus.CREATED).body(communityService.submitReport(user.userId(), request));
    }
}

