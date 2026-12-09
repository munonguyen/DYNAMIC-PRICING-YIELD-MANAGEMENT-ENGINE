package com.yieldengine.service.worker;

import com.yieldengine.entity.OutboxEvent;
import com.yieldengine.entity.SlotId;
import com.yieldengine.repository.OutboxEventRepository;
import com.yieldengine.repository.TimeSlotRepository;
import com.yieldengine.service.PricingEngineService;
import com.yieldengine.service.QrTicketEmailService;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

/**
 * Claims outbox events with a short lease, dispatches without holding dual DB connections
 * or idle-in-transaction locks during external I/O, then persists the delivery outcome.
 */
@Slf4j
@Component
public class OutboxRelayScheduler {
    private static final int MAX_ATTEMPTS = 6;
    private static final int CLAIM_LEASE_SECONDS = 30;

    private final OutboxEventRepository outbox;
    private final TimeSlotRepository timeSlots;
    private final PricingEngineService pricing;
    private final QrTicketEmailService tickets;
    private final TransactionTemplate tx;

    public OutboxRelayScheduler(
            OutboxEventRepository outbox,
            TimeSlotRepository timeSlots,
            PricingEngineService pricing,
            QrTicketEmailService tickets,
            PlatformTransactionManager transactions
    ) {
        this.outbox = outbox;
        this.timeSlots = timeSlots;
        this.pricing = pricing;
        this.tickets = tickets;
        this.tx = new TransactionTemplate(transactions);
        this.tx.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @Scheduled(fixedDelayString = "${pricing.outbox.poll-ms:5000}")
    public int relayPendingEvents() {
        int processed = 0;
        for (Long id : outbox.findReadyEventIds()) {
            try {
                OutboxEvent leased = tx.execute(status -> leaseEvent(id));
                if (leased != null && processLeasedEvent(leased)) {
                    processed++;
                }
            } catch (RuntimeException error) {
                log.warn("Outbox relay failed eventId={} cause={}", id, error.getClass().getSimpleName());
            }
        }
        return processed;
    }

    private OutboxEvent leaseEvent(Long id) {
        return outbox.lockReadyEvent(id).map(event -> {
            event.setLeaseToken(com.yieldengine.id.UuidV7.next());
            event.setNextAttemptAt(Instant.now().plusSeconds(CLAIM_LEASE_SECONDS));
            return outbox.save(event);
        }).orElse(null);
    }

    private boolean processLeasedEvent(OutboxEvent event) {
        try {
            if ("SLOT_OCCUPANCY_CHANGED".equals(event.getEventType())) {
                tx.executeWithoutResult(status -> dispatch(event));
            } else {
                // Email/external dispatch runs outside open DB locks so SMTP latency never stalls Hikari.
                dispatch(event);
            }
            return Boolean.TRUE.equals(tx.execute(status -> markPublished(event.getId(),event.getLeaseToken())));
        } catch (RuntimeException error) {
            boolean contactProofBlocked = "BOOKING_QR_EMAIL_REQUESTED".equals(event.getEventType())
                    && error instanceof com.yieldengine.exception.AppException app
                    && app.getError() == com.yieldengine.exception.ErrorCode.PROFILE_EMAIL_VERIFICATION_REQUIRED;
            String errorCode = contactProofBlocked ? "PROFILE_EMAIL_VERIFICATION_REQUIRED" : error.getClass().getSimpleName();
            int attemptNumber = tx.execute(status -> markFailedAttempt(event.getId(),event.getLeaseToken(), errorCode, contactProofBlocked));
            log.warn("Outbox delivery failed eventId={} type={} attempt={} terminal={} cause={}",
                    event.getId(), event.getEventType(), attemptNumber, contactProofBlocked || attemptNumber >= MAX_ATTEMPTS, errorCode);
            return false;
        }
    }

    private boolean markPublished(Long id,UUID token) {
        return outbox.lockByLease(id,token).map(event -> {
            event.setPublishedAt(Instant.now());
            event.setLastErrorCode(null);
            outbox.save(event);
            return true;
        }).orElse(false);
    }

    private int markFailedAttempt(Long id,UUID token, String errorCode, boolean terminal) {
        return outbox.lockByLease(id,token).map(event -> {
            int attempts = event.getAttempts() + 1;
            event.setAttempts(attempts);
            event.setLastErrorCode(errorCode);
            Instant now = Instant.now();
            if (terminal || attempts >= MAX_ATTEMPTS) {
                event.setFailedAt(now);
            } else {
                event.setNextAttemptAt(now.plusSeconds(5L << (attempts - 1)));
            }
            outbox.save(event);
            return attempts;
        }).orElse(0);
    }

    private void dispatch(OutboxEvent event) {
        Map<String, Object> payload = event.getPayload();
        switch (event.getEventType()) {
            case "SLOT_OCCUPANCY_CHANGED" -> {
                UUID groupId = UUID.fromString(String.valueOf(payload.get("groupId")));
                Instant slotStart = Instant.parse(String.valueOf(payload.get("slotStart")));
                timeSlots.findById(new SlotId(groupId, slotStart)).ifPresent(pricing::recalculateAndSnapshot);
            }
            case "BOOKING_QR_EMAIL_REQUESTED" -> {
                UUID reservationId = UUID.fromString(String.valueOf(payload.get("reservationId")));
                Object rawLocale = payload.get("locale");
                Locale locale = rawLocale instanceof String tag && !tag.isBlank()
                        ? Locale.forLanguageTag(tag)
                        : null;
                var result = tickets.sendQrTicketEmailForReservation(
                        reservationId,
                        null, // Resolve the current verified profile email when the job actually runs.
                        (String) payload.get("recipientName"),
                        locale
                );
                if (!result.sentOverSmtp()) {
                    throw new TicketEmailNotDeliveredException();
                }
            }
            default -> throw new IllegalArgumentException("Unknown outbox event type.");
        }
    }

    private static final class TicketEmailNotDeliveredException extends IllegalStateException {}
}
