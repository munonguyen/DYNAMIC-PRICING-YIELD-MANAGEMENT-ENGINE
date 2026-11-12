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
import java.util.Map;
import java.util.UUID;

/** Claims and records one outbox delivery per transaction. */
@Slf4j
@Component
public class OutboxRelayScheduler {
    private static final int MAX_ATTEMPTS = 6;

    private final OutboxEventRepository outbox;
    private final TimeSlotRepository timeSlots;
    private final PricingEngineService pricing;
    private final QrTicketEmailService tickets;
    private final TransactionTemplate claim;
    private final TransactionTemplate delivery;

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
        this.claim = new TransactionTemplate(transactions);
        this.claim.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
        this.delivery = new TransactionTemplate(transactions);
        this.delivery.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    @Scheduled(fixedDelayString = "${pricing.outbox.poll-ms:5000}")
    public int relayPendingEvents() {
        int processed = 0;
        for (Long id : outbox.findReadyEventIds()) {
            try {
                if (Boolean.TRUE.equals(claim.execute(transaction ->
                        outbox.lockReadyEvent(id).map(this::deliver).orElse(false)))) {
                    processed++;
                }
            } catch (RuntimeException error) {
                log.warn("Outbox claim failed eventId={} cause={}", id, error.getClass().getSimpleName());
            }
        }
        return processed;
    }

    private boolean deliver(OutboxEvent event) {
        int attempts = event.getAttempts() + 1;
        event.setAttempts(attempts);
        try {
            // A delivery failure must roll back its work without discarding the locked event's retry state.
            delivery.executeWithoutResult(transaction -> dispatch(event));
            event.setPublishedAt(Instant.now());
            event.setLastErrorCode(null);
            return true;
        } catch (RuntimeException error) {
            Instant now = Instant.now();
            String errorCode = error.getClass().getSimpleName();
            event.setLastErrorCode(errorCode);
            if (attempts >= MAX_ATTEMPTS) {
                event.setFailedAt(now);
            } else {
                event.setNextAttemptAt(now.plusSeconds(5L << (attempts - 1)));
            }
            log.warn("Outbox delivery failed eventId={} type={} attempt={} terminal={} cause={}",
                    event.getId(), event.getEventType(), attempts, attempts >= MAX_ATTEMPTS, errorCode);
            return false;
        }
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
                var result = tickets.sendQrTicketEmailForReservation(
                        reservationId,
                        (String) payload.get("recipientEmail"),
                        (String) payload.get("recipientName")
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
