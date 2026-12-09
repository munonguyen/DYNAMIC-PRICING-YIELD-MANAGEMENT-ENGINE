package com.yieldengine.controller.staff;

import com.yieldengine.record.analytics.LessorOrderSummaryDto;
import com.yieldengine.record.ops.CheckInHistoryItem;
import com.yieldengine.record.pagination.*;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.pagination.VenuePageService;

import lombok.RequiredArgsConstructor;

import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/checkins")
@RequiredArgsConstructor
public class VenuePaginationController {
    private final VenuePageService pages;
    private final RbacGuard guard;

    @GetMapping("/orders/page")
    public ResponseEntity<PageResponse<LessorOrderSummaryDto>> orders(
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) UUID groupId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
                    Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME)
                    Instant to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        UUID tenant = guard.resolveAuthorizedTenantId(tenantId, "STAFF", "MANAGER");
        return response(
                pages.orders(tenant, status, q, groupId, from, to, new PageWindow(page, size)));
    }

    @GetMapping("/history/page")
    public ResponseEntity<PageResponse<CheckInHistoryItem>> history(
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(required = false) String method,
            @RequestParam(required = false) UUID groupId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        UUID tenant = guard.resolveAuthorizedTenantId(tenantId, "STAFF", "MANAGER");
        return response(pages.history(tenant, method, groupId, new PageWindow(page, size)));
    }

    private static <T> ResponseEntity<T> response(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
