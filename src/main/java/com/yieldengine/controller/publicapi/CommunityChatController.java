package com.yieldengine.controller.publicapi;

import com.yieldengine.record.ops.SendMessageRequest;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.CommunityChatService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@Tag(name = "[USER] Community Messenger", description = "Follow-gated direct messages and private community group chats")
@RestController
@RequestMapping("/api/v1/community")
@RequiredArgsConstructor
public class CommunityChatController {
    private final CommunityChatService communityChatService;
    private final RbacGuard rbacGuard;

    @Operation(summary = "[USER] Follow a public community profile")
    @PostMapping("/profiles/{userId}/follow")
    public ResponseEntity<CommunityChatService.FollowResult> follow(@PathVariable UUID userId) {
        rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(communityChatService.follow(userId));
    }

    @Operation(summary = "[USER] Unfollow a public community profile")
    @DeleteMapping("/profiles/{userId}/follow")
    public ResponseEntity<CommunityChatService.FollowResult> unfollow(@PathVariable UUID userId) {
        rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(communityChatService.unfollow(userId));
    }

    @Operation(summary = "[USER] List active community profiles followed by the current user")
    @GetMapping("/chat/following")
    public ResponseEntity<List<CommunityChatService.Contact>> following() {
        return ResponseEntity.ok(communityChatService.listFollowing());
    }

    @Operation(summary = "[USER] List current user's private community conversations")
    @GetMapping("/chat/conversations")
    public ResponseEntity<List<CommunityChatService.ConversationSummary>> conversations() {
        return ResponseEntity.ok(communityChatService.listConversations());
    }

    @Operation(summary = "[USER] Start or retrieve a direct message with a followed user")
    @PostMapping("/chat/direct")
    public ResponseEntity<CommunityChatService.ConversationSummary> direct(
            @Valid @RequestBody OpenCommunityDirectRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(communityChatService.openDirect(request.recipientUserId()));
    }

    @Operation(summary = "[USER] Create a private group chat with followed users")
    @PostMapping("/chat/groups")
    public ResponseEntity<CommunityChatService.ConversationSummary> createGroup(
            @Valid @RequestBody CreateGroupRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(communityChatService.createGroup(request.name(), request.memberUserIds()));
    }

    @Operation(summary = "[USER] Read and mark a conversation's messages as read")
    @GetMapping("/chat/conversations/{id}/messages")
    public ResponseEntity<List<CommunityChatService.CommunityMessage>> messages(
            @PathVariable UUID id,
            @RequestParam(defaultValue = "50") int limit) {
        return ResponseEntity.ok(communityChatService.listMessages(id, limit));
    }

    @Operation(summary = "[USER] Send a message to a community conversation")
    @PostMapping("/chat/conversations/{id}/messages")
    public ResponseEntity<CommunityChatService.CommunityMessage> sendMessage(
            @PathVariable UUID id,
            @Valid @RequestBody SendMessageRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED).body(communityChatService.sendMessage(id, request.body()));
    }

    @Operation(summary = "[USER] Leave a community conversation")
    @PostMapping("/chat/conversations/{id}/leave")
    public ResponseEntity<Void> leave(@PathVariable UUID id) {
        communityChatService.leaveConversation(id);
        return ResponseEntity.noContent().build();
    }

    public record OpenCommunityDirectRequest(@NotNull UUID recipientUserId) {}

    public record CreateGroupRequest(
            @NotBlank @Size(max = 80) String name,
            @NotNull @Size(min = 2, max = 49) List<@NotNull UUID> memberUserIds
    ) {}
}
