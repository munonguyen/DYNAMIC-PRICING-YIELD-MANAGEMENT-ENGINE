package com.yieldengine.controller.accountant;

import com.yieldengine.record.complaint.ComplaintRecords.ComplaintCase;
import com.yieldengine.record.pagination.*;
import com.yieldengine.record.refund.RefundRecords.RefundObligation;
import com.yieldengine.service.CustomerComplaintService;
import com.yieldengine.service.CustomerRefundService;

import lombok.RequiredArgsConstructor;

import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/finance")
@RequiredArgsConstructor
public class FinancePaginationController {
    private final CustomerRefundService refunds;
    private final com.yieldengine.security.RbacGuard guard;
    private final com.yieldengine.service.pagination.PayOsReviewPageService payos;
    private final CustomerComplaintService complaints;

    @GetMapping("/refunds/page")
    public ResponseEntity<PageResponse<RefundObligation>> refunds(
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(defaultValue = "true") boolean pendingOnly,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return response(refunds.page(tenantId, pendingOnly, q, new PageWindow(page, size)));
    }

    @GetMapping("/complaints/page")
    public ResponseEntity<PageResponse<ComplaintCase>> complaints(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return response(complaints.queuePage(status, q, new PageWindow(page, size)));
    }

    @GetMapping("/payos/review/page")
    public ResponseEntity<PageResponse<com.yieldengine.repository.PayOsPaymentRepository.Review>>
            payos(
                    @RequestParam(required = false) String q,
                    @RequestParam(defaultValue = "0") int page,
                    @RequestParam(defaultValue = "20") int size) {
        guard.requirePlatformRole("ADMIN", "ACCOUNTANT");
        return response(payos.page(q, new PageWindow(page, size)));
    }

    private static <T> ResponseEntity<T> response(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
