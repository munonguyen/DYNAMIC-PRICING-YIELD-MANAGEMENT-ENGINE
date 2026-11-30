package com.yieldengine.controller.publicapi;

import com.yieldengine.record.finance.PersonalIdentityKycDto;
import com.yieldengine.record.finance.SubmitPersonalIdentityKycRequest;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.BankAndIdentityKycService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@Tag(name = "[USER & ALL] Personal Identity CCCD Verification", description = "Submit and track personal CCCD identity KYC verified by MODERATOR / ADMIN")
@RestController
@RequestMapping("/api/v1/users/me/identity-kyc")
@RequiredArgsConstructor
public class IdentityKycController {

    private final BankAndIdentityKycService kycService;
    private final RbacGuard rbacGuard;

    @Operation(summary = "[USER] List current user's personal CCCD KYC submissions")
    @GetMapping
    public ResponseEntity<List<PersonalIdentityKycDto>> listMine() {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        return ResponseEntity.ok(kycService.listMyPersonalIdentityKyc(actor.userId()));
    }

    @Operation(summary = "[USER] Submit personal CCCD identity verification request for MODERATOR review")
    @PostMapping
    public ResponseEntity<PersonalIdentityKycDto> submit(@Valid @RequestBody SubmitPersonalIdentityKycRequest request) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        return ResponseEntity.status(HttpStatus.CREATED).body(kycService.submitPersonalIdentityKyc(request, actor));
    }
}

