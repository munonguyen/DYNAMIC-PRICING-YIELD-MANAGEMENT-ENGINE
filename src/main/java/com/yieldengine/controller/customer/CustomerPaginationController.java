package com.yieldengine.controller.customer;

import com.yieldengine.record.complaint.ComplaintRecords.ComplaintCase;
import com.yieldengine.record.ops.MyTicketResponse;
import com.yieldengine.record.pagination.*;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.CustomerComplaintService;
import com.yieldengine.service.pagination.CustomerPageService;

import lombok.RequiredArgsConstructor;

import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class CustomerPaginationController {
    private final CustomerPageService pages;
    private final com.yieldengine.service.pagination.NotificationPageService notifications;
    private final CustomerComplaintService complaints;
    private final RbacGuard guard;

    @GetMapping("/bookings/my-tickets/page")
    public ResponseEntity<PageResponse<MyTicketResponse>> tickets(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return response(
                pages.tickets(
                        guard.requireAuthenticated().userId(),
                        false,
                        status,
                        q,
                        new PageWindow(page, size)));
    }

    @GetMapping("/payments/history/page")
    public ResponseEntity<PageResponse<MyTicketResponse>> history(
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String q,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return response(
                pages.tickets(
                        guard.requireAuthenticated().userId(),
                        true,
                        status,
                        q,
                        new PageWindow(page, size)));
    }

    @GetMapping("/complaints/page")
    public ResponseEntity<PageResponse<ComplaintCase>> complaints(
            @RequestParam(required = false) UUID reservationId,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return response(complaints.minePage(reservationId, new PageWindow(page, size)));
    }

    @GetMapping("/account/notifications/page")
    public ResponseEntity<PageResponse<com.yieldengine.record.account.UserNotificationDto>>
            notifications(
                    @RequestParam(required = false) String roleScope,
                    @RequestParam(defaultValue = "false") boolean unreadOnly,
                    @RequestParam(defaultValue = "0") int page,
                    @RequestParam(defaultValue = "20") int size) {
        return response(
                notifications.page(
                        guard.requireAuthenticated().userId(),
                        roleScope,
                        unreadOnly,
                        new PageWindow(page, size)));
    }

    private static <T> ResponseEntity<T> response(T body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);
    }
}
