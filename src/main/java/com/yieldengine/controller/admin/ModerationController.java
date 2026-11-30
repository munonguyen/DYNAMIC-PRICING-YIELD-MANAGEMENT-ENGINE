package com.yieldengine.controller.admin;

import com.yieldengine.constant.SystemConstant;
import com.yieldengine.record.community.CommunityCommentDto;
import com.yieldengine.record.community.CommunityPostDto;
import com.yieldengine.record.community.ModerationDashboardDto;
import com.yieldengine.record.community.ModerationDecisionRequest;
import com.yieldengine.record.community.MuteUserRequest;
import com.yieldengine.record.community.ToxicKeywordDto;
import com.yieldengine.record.community.UpsertKeywordRuleRequest;
import com.yieldengine.record.community.UserMuteStatusDto;
import com.yieldengine.record.finance.ModerationKycOverviewDto;
import com.yieldengine.record.finance.PersonalIdentityKycDto;
import com.yieldengine.record.finance.TenantBankKycRequestDto;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.BankAndIdentityKycService;
import com.yieldengine.service.ModerationService;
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

@Tag(name = "[ROLE: MODERATOR & ADMIN] Trust & Safety Moderation Center", description = "Post approval queue, flagged comments/reviews governance, user mute controls and anti-toxic keyword rules")
@RestController
@RequestMapping("/api/v1/moderation")
@RequiredArgsConstructor
public class ModerationController {

    private final ModerationService moderationService;
    private final BankAndIdentityKycService bankAndIdentityKycService;
    private final RbacGuard rbacGuard;

    @Operation(summary = "[MODERATOR / ADMIN] Load pending Lessor Bank KYC & Personal CCCD Identity queues")
    @GetMapping("/kyc-overview")
    public ResponseEntity<ModerationKycOverviewDto> getKycOverview() {
        rbacGuard.requirePlatformRole(SystemConstant.ROLE_MODERATOR, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok(bankAndIdentityKycService.getModerationKycOverview());
    }

    @Operation(summary = "[MODERATOR / ADMIN] Approve or reject Lessor receiving bank account KYC change")
    @PostMapping("/bank-kyc/{requestId}/decision")
    public ResponseEntity<TenantBankKycRequestDto> decideBankKyc(
            @PathVariable UUID requestId,
            @Valid @RequestBody ModerationDecisionRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requirePlatformRole(SystemConstant.ROLE_MODERATOR, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok(bankAndIdentityKycService.decideBankKycRequest(requestId, request.action(), request.note(), actor));
    }

    @Operation(summary = "[MODERATOR / ADMIN] Verify or reject personal CCCD identity KYC submission")
    @PostMapping("/identity-kyc/{submissionId}/decision")
    public ResponseEntity<PersonalIdentityKycDto> decideIdentityKyc(
            @PathVariable UUID submissionId,
            @Valid @RequestBody ModerationDecisionRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requirePlatformRole(SystemConstant.ROLE_MODERATOR, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok(bankAndIdentityKycService.decidePersonalIdentityKyc(submissionId, request.action(), request.note(), actor));
    }

    @Operation(summary = "[MODERATOR / ADMIN] Load live Trust & Safety queue overview")
    @GetMapping("/overview")
    public ResponseEntity<ModerationDashboardDto> getOverview() {
        rbacGuard.requirePlatformRole(SystemConstant.ROLE_MODERATOR, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok(moderationService.getDashboardOverview());
    }

    @Operation(summary = "[MODERATOR / ADMIN] Approve, reject or hide a community post")
    @PostMapping("/posts/{postId}/decision")
    public ResponseEntity<CommunityPostDto> decidePost(
            @PathVariable UUID postId,
            @Valid @RequestBody ModerationDecisionRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requirePlatformRole(SystemConstant.ROLE_MODERATOR, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok(moderationService.decidePost(actor.userId(), postId, request));
    }

    @Operation(summary = "[MODERATOR / ADMIN] Approve or reject a held/auto-hidden comment")
    @PostMapping("/comments/{commentId}/decision")
    public ResponseEntity<CommunityCommentDto> decideComment(
            @PathVariable UUID commentId,
            @Valid @RequestBody ModerationDecisionRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requirePlatformRole(SystemConstant.ROLE_MODERATOR, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok(moderationService.decideComment(actor.userId(), commentId, request));
    }

    @Operation(summary = "[MODERATOR / ADMIN] Approve or hide a reported court review")
    @PostMapping("/reviews/{reviewId}/decision")
    public ResponseEntity<Map<String, Object>> decideReview(
            @PathVariable UUID reviewId,
            @Valid @RequestBody ModerationDecisionRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requirePlatformRole(SystemConstant.ROLE_MODERATOR, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok(moderationService.decideReview(actor.userId(), reviewId, request));
    }

    @Operation(summary = "[MODERATOR / ADMIN] Resolve or dismiss an abuse report")
    @PostMapping("/reports/{reportId}/resolve")
    public ResponseEntity<Map<String, Object>> resolveReport(
            @PathVariable UUID reportId,
            @Valid @RequestBody ModerationDecisionRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requirePlatformRole(SystemConstant.ROLE_MODERATOR, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok(moderationService.resolveReport(actor.userId(), reportId, request));
    }

    @Operation(summary = "[MODERATOR / ADMIN] Mute or unmute a user in community posting & commenting")
    @PostMapping("/users/{userId}/mute")
    public ResponseEntity<UserMuteStatusDto> muteUser(
            @PathVariable UUID userId,
            @Valid @RequestBody MuteUserRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requirePlatformRole(SystemConstant.ROLE_MODERATOR, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok(moderationService.muteOrUnmuteUser(actor.userId(), userId, request));
    }

    @Operation(summary = "[MODERATOR / ADMIN] List anti-toxic keyword rules")
    @GetMapping("/keywords")
    public ResponseEntity<List<ToxicKeywordDto>> listKeywords() {
        rbacGuard.requirePlatformRole(SystemConstant.ROLE_MODERATOR, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok(moderationService.listKeywordRules());
    }

    @Operation(summary = "[MODERATOR / ADMIN] Create or update an anti-toxic keyword rule")
    @PostMapping("/keywords")
    public ResponseEntity<ToxicKeywordDto> upsertKeyword(@Valid @RequestBody UpsertKeywordRuleRequest request) {
        SessionPrincipal actor = rbacGuard.requirePlatformRole(SystemConstant.ROLE_MODERATOR, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.status(HttpStatus.CREATED).body(moderationService.upsertKeywordRule(actor.userId(), request));
    }

    @Operation(summary = "[MODERATOR / ADMIN] Delete an anti-toxic keyword rule")
    @DeleteMapping("/keywords/{ruleId}")
    public ResponseEntity<Void> deleteKeyword(@PathVariable UUID ruleId) {
        rbacGuard.requirePlatformRole(SystemConstant.ROLE_MODERATOR, SystemConstant.ROLE_ADMIN);
        moderationService.deleteKeywordRule(ruleId);
        return ResponseEntity.noContent().build();
    }
}

