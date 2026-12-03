package com.yieldengine.controller.accountant;

import com.yieldengine.constant.SystemConstant;
import com.yieldengine.entity.CommissionRule;
import com.yieldengine.entity.LedgerEntry;
import com.yieldengine.record.finance.CreateCommissionRuleRequest;
import com.yieldengine.record.finance.CommissionAuditResponse;
import com.yieldengine.record.finance.IssueVatInvoiceRequest;
import com.yieldengine.record.finance.PartnerPayoutReceiptResponse;
import com.yieldengine.record.finance.PlatformRevenueReportResponse;
import com.yieldengine.record.finance.ReconciliationReportResponse;
import com.yieldengine.record.finance.RecordPartnerPayoutRequest;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.AccountantRevenueService;
import com.yieldengine.service.FinanceLedgerService;
import com.yieldengine.utils.CommonTextAndPageUtils;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Tag(name = "[ROLE: ACCOUNTANT / ADMIN] Platform Revenue Engine, Partner Settlement & Double-Entry Ledger", description = "System revenue calculation, partner payout settlement, VAT invoice issuance, commission rules, ledger & gateway reconciliation")
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class AccountantFinanceController {

    private static final int MAX_PAGE_SIZE = 200;

    private final FinanceLedgerService financeLedgerService;
    private final AccountantRevenueService accountantRevenueService;
    private final RbacGuard rbacGuard;

    @Operation(summary = "[ACCOUNTANT / ADMIN] Comprehensive platform revenue, VAT & partner settlement report")
    @GetMapping("/finance/revenue-report")
    public ResponseEntity<PlatformRevenueReportResponse> getPlatformRevenueReport(
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to
    ) {
        rbacGuard.requirePlatformRole(SystemConstant.ROLE_ACCOUNTANT, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(accountantRevenueService.buildRevenueReport(tenantId, from, to));
    }

    @Operation(summary = "[ACCOUNTANT / ADMIN] Paginated source-ledger audit of realized platform commissions")
    @GetMapping("/finance/commission-audit")
    public ResponseEntity<CommissionAuditResponse> getCommissionAudit(
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        rbacGuard.requirePlatformRole(SystemConstant.ROLE_ACCOUNTANT, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(accountantRevenueService.buildCommissionAudit(tenantId, from, to, page, size));
    }

    @Operation(summary = "[ACCOUNTANT / ADMIN] Record partner settlement payout onto append-only double-entry ledger")
    @PostMapping("/finance/settlements/payout")
    public ResponseEntity<PartnerPayoutReceiptResponse> recordPartnerPayout(
            @Valid @RequestBody RecordPartnerPayoutRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requirePlatformRole(
                SystemConstant.ROLE_ACCOUNTANT, SystemConstant.ROLE_ADMIN
        );
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(accountantRevenueService.recordPartnerPayout(request, actor));
    }

    @PostMapping("/finance/payout-requests/{id}/reject")
    public ResponseEntity<Void> rejectPayout(@PathVariable UUID id, @Valid @RequestBody ReviewResolution resolution) {
        var actor = rbacGuard.requirePlatformRole(SystemConstant.ROLE_ACCOUNTANT, SystemConstant.ROLE_ADMIN);
        accountantRevenueService.rejectPayout(id, resolution.note(), actor);
        return ResponseEntity.noContent().build();
    }

    @Operation(summary = "[ACCOUNTANT / ADMIN] Issue & record VAT e-invoice for a customer booking")
    @PostMapping("/finance/vat-invoices/{bookingId}/issue")
    public ResponseEntity<Map<String, Object>> issueVatInvoice(
            @PathVariable UUID bookingId,
            @Valid @RequestBody IssueVatInvoiceRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requirePlatformRole(
                SystemConstant.ROLE_ACCOUNTANT, SystemConstant.ROLE_ADMIN
        );
        return ResponseEntity.ok(accountantRevenueService.issueVatInvoice(bookingId, request, actor));
    }

    @Operation(summary = "[ACCOUNTANT / ADMIN] Create non-overlapping commission rule (UC-19)")
    @PostMapping("/finance/commission-rules")
    public ResponseEntity<CommissionRule> createCommissionRule(
            @Valid @RequestBody CreateCommissionRuleRequest request
    ) {
        SessionPrincipal actor = rbacGuard.requirePlatformRole(
                SystemConstant.ROLE_ACCOUNTANT, SystemConstant.ROLE_ADMIN
        );
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(financeLedgerService.createCommissionRule(request, actor.userId()));
    }

    @Operation(summary = "[ACCOUNTANT / ADMIN] Query append-only financial ledger entries (UC-20)")
    @GetMapping("/finance/ledger")
    public ResponseEntity<Page<LedgerEntry>> getLedgerEntries(
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "50") int size
    ) {
        rbacGuard.requirePlatformRole(SystemConstant.ROLE_ACCOUNTANT, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok(financeLedgerService.getLedgerEntries(
                tenantId, from, to, CommonTextAndPageUtils.boundedPageable(page, size, MAX_PAGE_SIZE)
        ));
    }

    @Operation(summary = "[ACCOUNTANT / ADMIN] Run financial reconciliation verifying double-entry balance (UC-20)")
    @GetMapping("/finance/reconciliation")
    public ResponseEntity<ReconciliationReportResponse> reconcile(
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to
    ) {
        rbacGuard.requirePlatformRole(SystemConstant.ROLE_ACCOUNTANT, SystemConstant.ROLE_ADMIN);
        return ResponseEntity.ok(financeLedgerService.reconcile(tenantId, from, to));
    }

    public record ReviewResolution(@NotBlank @Size(max = 500) String note) {}

}
