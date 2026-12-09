package com.yieldengine.service;

import com.yieldengine.id.UuidV7;

import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.record.complaint.ComplaintRecords.*;
import com.yieldengine.record.pagination.PageResponse;
import com.yieldengine.record.pagination.PageWindow;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.*;
import com.yieldengine.repository.pagination.PageFilters;
import com.yieldengine.security.RbacGuard;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
@RequiredArgsConstructor
public class CustomerComplaintService {
    private static final Set<String> REVIEWABLE =
            Set.of("SUBMITTED", "UNDER_REVIEW", "NEEDS_INFORMATION");
    private final CustomerComplaintRepository cases;
    private final ReservationRepository reservations;
    private final PaymentRepository payments;
    private final PartnerSettlementRepository settlements;
    private final ComplaintRefundApprovalService approval;
    private final RbacGuard roles;
    private final AuditLogService audit;

    @Transactional(readOnly = true)
    public List<ComplaintCase> mine(UUID reservationId) {
        return cases.mine(roles.requireAuthenticated().userId(), reservationId);
    }

    @Transactional(readOnly = true)
    public List<ComplaintCase> queue(String status, int page) {
        roles.requirePlatformRole("ADMIN", "ACCOUNTANT");
        if (page < 0
                || page > 1000000
                || (!status.isEmpty()
                        && !Set.of(
                                        "SUBMITTED",
                                        "UNDER_REVIEW",
                                        "NEEDS_INFORMATION",
                                        "REFUND_APPROVED",
                                        "REFUNDED",
                                        "REJECTED",
                                        "RESOLVED")
                                .contains(status)))
            throw new IllegalArgumentException("Invalid complaint filter or page.");
        return cases.queue(status, page);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<ComplaintCase> minePage(UUID reservation, PageWindow window) {
        return cases.minePage(roles.requireAuthenticated().userId(), reservation, window);
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<ComplaintCase> queuePage(String status, String q, PageWindow window) {
        roles.requirePlatformRole("ADMIN", "ACCOUNTANT");
        String normalized = PageFilters.normalizeStatus(status);
        if (normalized != null
                && !Set.of(
                                "SUBMITTED",
                                "UNDER_REVIEW",
                                "NEEDS_INFORMATION",
                                "REFUND_APPROVED",
                                "REFUNDED",
                                "REJECTED",
                                "RESOLVED")
                        .contains(normalized))
            throw new IllegalArgumentException("Invalid complaint status");
        return cases.queuePage(normalized, q, window);
    }

    @Transactional(readOnly = true)
    public Detail detail(UUID id) {
        var complaint = authorized(id);
        return new Detail(complaint, cases.events(id), cases.evidence(id));
    }

    public ComplaintCase authorized(UUID id) {
        var actor = roles.requireAuthenticated();
        var complaint = cases.find(id).orElseThrow(CustomerComplaintService::missing);
        if (!finance(actor) && !cases.isOwner(id, actor.userId())) throw missing();
        return complaint;
    }

    @Transactional
    public Detail create(CreateComplaint request) {
        var actor = roles.requireAuthenticated();
        var rental =
                reservations
                        .lockByReservationId(request.reservationId())
                        .orElseThrow(CustomerComplaintService::missing);
        BookingOrchestratorService.requireOwner(rental, actor.userId());
        var existing = cases.findByReservation(request.reservationId());
        if (existing.isPresent())
            throw new BusinessConflictException(
                    "This reservation already has a complaint; continue in its history.");
        if (!Set.of("COMPLETED", "CANCELLED", "NO_SHOW").contains(rental.getStatus()))
            throw new BusinessConflictException(
                    "A complaint can be opened after the reservation is completed, cancelled or"
                            + " marked no-show.");
        Instant reference =
                "CANCELLED".equals(rental.getStatus())
                        ? rental.getCancelledAt()
                        : "NO_SHOW".equals(rental.getStatus())
                                ? rental.getNoShowMarkedAt()
                                : rental.getSlotEnd();
        if (reference == null
                || reference.isAfter(Instant.now())
                || reference.plus(30, ChronoUnit.DAYS).isBefore(Instant.now()))
            throw new BusinessConflictException(
                    "Complaints must be submitted within 30 days of the reservation outcome.");
        long paid = payments.sumSuccessfulEscrowByBookingId(rental.getBookingId());
        if (request.amountVnd() > paid)
            throw new BusinessConflictException(
                    "Requested refund exceeds verified online collection; venue payments require"
                            + " venue reconciliation.");
        if (request.amountVnd() > 0
                && (blank(request.bankCode())
                        || blank(request.recipientAccount())
                        || blank(request.recipientName())))
            throw new IllegalArgumentException(
                    "Provide the bank, account and recipient name for the requested refund.");
        if (request.amountVnd() > 0
                && (!request.bankCode().strip().matches("[A-Za-z0-9_-]{2,20}")
                        || !request.recipientAccount().strip().matches("[A-Za-z0-9-]{4,64}")))
            throw new IllegalArgumentException("Invalid recipient bank or account format.");
        settlements.lockTenant(rental.getTenantId());
        UUID id = UuidV7.next();
        cases.create(id, rental.getTenantId(), actor.userId(), rental.getSlotStart(), request);
        // Use the existing hold view; it also blocks payout reservation while a case is reviewed.
        cases.holdSettlement(
                rental.getReservationId(),
                rental.getTenantId(),
                actor.userId(),
                request.subject().strip());
        cases.event(id, actor.userId(), "USER", "SUBMITTED", request.description());
        recordAudit(actor, id, rental.getTenantId(), "COMPLAINT_SUBMITTED");
        return detail(id);
    }

    @Transactional
    public Detail message(UUID id, String message) {
        var actor = roles.requireAuthenticated();
        var current = authorized(id);
        reservations
                .lockByReservationId(current.reservationId())
                .orElseThrow(CustomerComplaintService::missing);
        cases.lock(id);
        current = authorized(id);
        if (!REVIEWABLE.contains(current.status()))
            throw new BusinessConflictException("This complaint no longer accepts messages.");
        if (message == null || message.isBlank() || message.strip().length() > 4000)
            throw new IllegalArgumentException("A message is required (maximum 4000 characters).");
        cases.event(id, actor.userId(), finance(actor) ? "ACCOUNTANT" : "USER", "MESSAGE", message);
        cases.update(
                id,
                "NEEDS_INFORMATION".equals(current.status()) && !finance(actor)
                        ? "UNDER_REVIEW"
                        : current.status(),
                current.approvedAmount(),
                current.refundObligationId());
        return detail(id);
    }

    @Transactional
    public Detail decide(UUID id, Decision decision) {
        var actor = roles.requirePlatformRole("ADMIN", "ACCOUNTANT");
        var current = authorized(id);
        var rental =
                reservations
                        .lockByReservationId(current.reservationId())
                        .orElseThrow(CustomerComplaintService::missing);
        settlements.lockTenant(rental.getTenantId());
        cases.lock(id);
        current = authorized(id);
        if (current.version() != decision.version())
            throw new BusinessConflictException("Complaint changed; reload before deciding.");
        if (!REVIEWABLE.contains(current.status()))
            throw new BusinessConflictException("This complaint already has a final decision.");
        if (decision.note() == null || decision.note().strip().length() < 10)
            throw new IllegalArgumentException("Explain the decision in at least 10 characters.");
        String next =
                switch (decision.action()) {
                    case "START_REVIEW" -> "UNDER_REVIEW";
                    case "REQUEST_INFORMATION" -> "NEEDS_INFORMATION";
                    case "APPROVE_REFUND" -> "REFUND_APPROVED";
                    case "REJECT" -> "REJECTED";
                    case "RESOLVE" -> "RESOLVED";
                    default -> throw new IllegalArgumentException(
                            "Unsupported complaint decision.");
                };
        long amount = current.approvedAmount();
        UUID obligation = current.refundObligationId();
        if ("REFUND_APPROVED".equals(next)) {
            if (decision.approvedAmount() == null
                    || decision.amountVnd() <= 0
                    || decision.amountVnd() > current.requestedAmount())
                throw new BusinessConflictException(
                        "Approved amount must be positive and within the customer request.");
            if (blank(current.bankCode())
                    || blank(current.recipientAccount())
                    || blank(current.recipientName()))
                throw new BusinessConflictException("Refund recipient information is missing.");
            amount = decision.amountVnd();
            obligation = approval.approve(id, rental, amount);
        }
        cases.update(id, next, amount, obligation);
        cases.event(id, actor.userId(), "ACCOUNTANT", decision.action(), decision.note());
        if (Set.of("REFUND_APPROVED", "REJECTED", "RESOLVED").contains(next))
            settlements.resolveSettlementDispute(
                    current.reservationId(), actor.userId(), decision.note());
        recordAudit(actor, id, current.tenantId(), "COMPLAINT_" + decision.action());
        return detail(id);
    }

    private void recordAudit(SessionPrincipal actor, UUID id, UUID tenant, String action) {
        audit.record(
                actor.userId(),
                actor.primaryRoleCode(),
                tenant,
                action,
                "COMPLAINT",
                id.toString(),
                Map.of());
    }

    static boolean finance(SessionPrincipal actor) {
        return actor.hasPlatformRole("ADMIN") || actor.hasPlatformRole("ACCOUNTANT");
    }

    static boolean acceptsUpdates(String status) {
        return REVIEWABLE.contains(status);
    }

    private static boolean blank(String value) {
        return value == null || value.isBlank();
    }

    private static ResourceNotFoundException missing() {
        return new ResourceNotFoundException("Complaint or reservation not found.");
    }
}
