package com.yieldengine.controller.customer;

import com.yieldengine.record.account.*;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.AccountCenterService;
import com.yieldengine.service.ContactVerificationService;
import com.yieldengine.service.UserNotificationService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.UUID;

@Tag(name = "[AUTHENTICATED] Account Center, Verification, Notifications & Settings", description = "Personal profile, email/phone OTP verification, notification inbox, and security preferences")
@RestController
@RequestMapping("/api/v1/account")
@RequiredArgsConstructor
public class CustomerAccountController {

    private final AccountCenterService accountCenterService;
    private final ContactVerificationService contactVerificationService;
    private final UserNotificationService notificationService;
    private final RbacGuard rbacGuard;

    @GetMapping("/checkout-contact")
    public ResponseEntity<CheckoutContactProfile> checkoutContact() {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(contactVerificationService.checkoutProfile(rbacGuard.requireAuthenticated().userId()));
    }

    @Operation(summary = "Get current user full profile, verification status and preferences")
    @GetMapping("/profile")
    public ResponseEntity<AccountProfileResponse> getProfile() {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(accountCenterService.getProfile(actor.userId()));
    }

    @Operation(summary = "Update personal profile details (changing email requires currentPassword and resets verification)")
    @PatchMapping("/profile")
    public ResponseEntity<AccountProfileResponse> updateProfile(@Valid @RequestBody UpdateAccountProfileRequest request) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(accountCenterService.updateProfile(actor.userId(), request, actor));
    }

    @Operation(summary = "Issue 6-digit OTP challenge to verify user Email or Phone")
    @PostMapping("/verification/request")
    public ResponseEntity<AccountVerificationResponse> requestVerification(
            @Valid @RequestBody AccountVerificationRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(accountCenterService.requestVerificationChallenge(actor.userId(), request));
    }

    @Operation(summary = "Verify 6-digit OTP code for Email or Phone")
    @PostMapping("/verification/verify")
    public ResponseEntity<AccountProfileResponse> verifyCode(@Valid @RequestBody AccountVerifyCodeRequest request) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(accountCenterService.verifyChallenge(actor.userId(), request, actor));
    }

    @Operation(summary = "Update notification & booking preference settings")
    @PatchMapping("/settings")
    public ResponseEntity<AccountProfileResponse> updateSettings(@Valid @RequestBody UpdateAccountSettingsRequest request) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(accountCenterService.updateSettings(actor.userId(), request));
    }

    @Operation(summary = "Change authenticated account password")
    @PostMapping("/change-password")
    public ResponseEntity<ChangePasswordResponse> changePassword(@Valid @RequestBody ChangePasswordRequest request) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(accountCenterService.changePassword(actor.userId(), request, actor));
    }

    @Operation(summary = "List personal notifications and unread count")
    @GetMapping("/notifications")
    public ResponseEntity<UserNotificationFeedResponse> listNotifications(
            @RequestParam(defaultValue = "false") boolean unreadOnly,
            @RequestParam(required = false) String roleScope,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "25") int size
    ) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(notificationService.listMyNotifications(actor.userId(), roleScope, unreadOnly, page, size));
    }

    @Operation(summary = "Mark one personal notification as read")
    @PatchMapping("/notifications/{id}/read")
    public ResponseEntity<UserNotificationDto> markRead(@PathVariable UUID id) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(notificationService.markAsRead(actor.userId(), id));
    }

    @Operation(summary = "Mark all personal notifications as read")
    @PostMapping("/notifications/read-all")
    public ResponseEntity<Map<String, Long>> markAllRead(
            @RequestParam(required = false) String roleScope
    ) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(Map.of("unreadCount", notificationService.markAllAsRead(actor.userId(), roleScope)));
    }
}

