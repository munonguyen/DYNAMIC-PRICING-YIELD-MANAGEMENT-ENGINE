package com.yieldengine.controller.lessor;

import com.yieldengine.constant.SystemConstant;
import com.yieldengine.entity.CancellationPolicy;
import com.yieldengine.entity.Tenant;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.auth.CreateStaffRequest;
import com.yieldengine.record.auth.UserSummaryResponse;
import com.yieldengine.record.finance.CreatePartnerPayoutRequest;
import com.yieldengine.record.finance.PartnerEscrowWalletResponse;
import com.yieldengine.record.finance.SubmitTenantBankKycRequest;
import com.yieldengine.record.finance.TenantBankKycRequestDto;
import com.yieldengine.record.finance.ToggleDirectTransferRequest;
import com.yieldengine.record.marketplace.CreateCancellationPolicyRequest;
import com.yieldengine.record.marketplace.UpdateVenueSettingsRequest;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.AccountantRevenueService;
import com.yieldengine.service.AuthService;
import com.yieldengine.service.BankAndIdentityKycService;
import com.yieldengine.service.CommissionDebtService;
import com.yieldengine.service.InventoryService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@Tag(name = "[ROLE: MANAGER] Venue Profile, Staff & Cancellation Policies", description = "Venue configuration, staff provisioning & cancellation refund policies for court lessors")
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class LessorVenueSettingsController {

    private final InventoryService inventoryService;
    private final AuthService authService;
    private final AccountantRevenueService accountantRevenueService;
    private final BankAndIdentityKycService bankAndIdentityKycService;
    private final CommissionDebtService debtService;
    private final RbacGuard rbacGuard;

    @Operation(summary = "[MANAGER] Submit or change Lessor receiving bank account (requires MODERATOR / ADMIN KYC approval)")
    @PostMapping("/tenants/{id}/bank-kyc-request")
    public ResponseEntity<TenantBankKycRequestDto> submitBankKycRequest(
            @PathVariable UUID id,
            @Valid @RequestBody SubmitTenantBankKycRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requireTenantRoleOrAdmin(id, SystemConstant.ROLE_MANAGER);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(bankAndIdentityKycService.submitTenantBankKycRequest(id, request, actor));
    }

    @Operation(summary = "[MANAGER] Enable or disable direct user transfer routing to KYC-verified Lessor bank")
    @PatchMapping("/tenants/{id}/direct-transfer")
    public ResponseEntity<java.util.Map<String, Object>> toggleDirectTransfer(
            @PathVariable UUID id,
            @Valid @RequestBody ToggleDirectTransferRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requireTenantRoleOrAdmin(id, SystemConstant.ROLE_MANAGER);
        return ResponseEntity.ok(bankAndIdentityKycService.toggleDirectTransferMode(id, request.enabled(), actor));
    }

    @Operation(summary = "[MANAGER / ACCOUNTANT / ADMIN] Load live partner escrow wallet & settlement statement")
    @GetMapping("/tenants/{id}/escrow-wallet")
    public ResponseEntity<PartnerEscrowWalletResponse> getVenueEscrowWallet(@PathVariable UUID id) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        if (!actor.hasPlatformRole(SystemConstant.ROLE_ADMIN, SystemConstant.ROLE_ACCOUNTANT)
                && !actor.hasTenantRole(id, SystemConstant.ROLE_MANAGER)) {
            throw new com.yieldengine.exception.ForbiddenAccessException(Messages.get("auth.forbidden_escrow_wallet"));
        }
        return ResponseEntity.ok(accountantRevenueService.getTenantEscrowWallet(id));
    }

    @PostMapping("/tenants/{id}/commission-debt/qr")
    public CommissionDebtService.DebtQr debtQr(@PathVariable UUID id) {
        rbacGuard.requireTenantRoleOrAdmin(id, SystemConstant.ROLE_MANAGER);
        return debtService.issue(id);
    }

    @Operation(summary = "[MANAGER] Submit payout settlement request to Platform Accountant")
    @PostMapping("/tenants/{id}/payout-requests")
    public ResponseEntity<PartnerEscrowWalletResponse.PayoutRequestReceipt> createPayoutRequest(
            @PathVariable UUID id,
            @Valid @RequestBody CreatePartnerPayoutRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requireTenantRoleOrAdmin(id, SystemConstant.ROLE_MANAGER);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(accountantRevenueService.submitPartnerPayoutRequest(id, request, actor));
    }

    @Operation(summary = "[MANAGER] Update venue profile, check-in mode & staff chat toggle (UC-05)")
    @PatchMapping("/tenants/{id}/settings")
    public ResponseEntity<Tenant> updateVenueSettings(
            @PathVariable UUID id,
            @Valid @RequestBody UpdateVenueSettingsRequest request
    ) {
        rbacGuard.requireTenantRoleOrAdmin(id, SystemConstant.ROLE_MANAGER);
        return ResponseEntity.ok(inventoryService.updateVenueSettings(id, request));
    }

    @Operation(summary = "[MANAGER] Create staff account for venue (UC-06)")
    @PostMapping("/tenants/{id}/staff")
    public ResponseEntity<UserSummaryResponse> createVenueStaff(
            @PathVariable UUID id,
            @Valid @RequestBody CreateStaffRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requireTenantRoleOrAdmin(id, SystemConstant.ROLE_MANAGER);
        return ResponseEntity.status(HttpStatus.CREATED).body(authService.createVenueStaff(id, request, actor));
    }

    @Operation(summary = "[MANAGER] List active staff of venue (UC-06)")
    @GetMapping("/tenants/{id}/staff")
    public ResponseEntity<List<UserSummaryResponse>> listVenueStaff(@PathVariable UUID id) {
        rbacGuard.requireTenantRoleOrAdmin(id, SystemConstant.ROLE_MANAGER);
        return ResponseEntity.ok(authService.listVenueStaff(id));
    }

    @Operation(summary = "[MANAGER] Create cancellation policy with refund tiers (UC-10)")
    @PostMapping("/cancellation-policies")
    public ResponseEntity<CancellationPolicy> createCancellationPolicy(
            @Valid @RequestBody CreateCancellationPolicyRequest request
    ) {
        UUID authorizedTenantId = rbacGuard.resolveAuthorizedTenantId(request.tenantId(), SystemConstant.ROLE_MANAGER);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(inventoryService.createCancellationPolicy(authorizedTenantId, request));
    }

    @Operation(summary = "[MANAGER / STAFF] List cancellation policies of venue")
    @GetMapping("/cancellation-policies")
    public ResponseEntity<List<CancellationPolicy>> listCancellationPolicies(
            @RequestParam(required = false) UUID tenantId
    ) {
        UUID authorizedTenantId = rbacGuard.resolveAuthorizedTenantId(
                tenantId, SystemConstant.ROLE_MANAGER, SystemConstant.ROLE_STAFF
        );
        return ResponseEntity.ok(inventoryService.listCancellationPolicies(authorizedTenantId));
    }
}

