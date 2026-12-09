package com.yieldengine.service;

import com.yieldengine.dto.request.CreateTimeSlotRequest;
import com.yieldengine.entity.OutboxEvent;
import com.yieldengine.repository.OutboxEventRepository;
import com.yieldengine.service.worker.OutboxRelayScheduler;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.JdbcTemplate;

import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

@SpringBootTest(properties = "pricing.outbox.poll-ms=3600000")
class OutboxRelayIntegrationTest {
    private static final UUID TENANT = UUID.fromString("00000000-0000-0000-0000-000000000001");
    private static final UUID GROUP = UUID.fromString("a0000000-0000-0000-0000-000000000001");

    @Autowired OutboxEventRepository events;
    @Autowired OutboxRelayScheduler relay;
    @Autowired JdbcTemplate jdbc;
    @Autowired InventoryService inventory;

    @Test
    void failedEmailDoesNotRollbackAnotherEventAndEventuallyStopsRetrying() {
        Instant slotStart = Instant.now().truncatedTo(ChronoUnit.MILLIS).plus(Duration.ofDays(14));
        inventory.createTimeSlot(CreateTimeSlotRequest.builder().groupId(GROUP).slotStart(slotStart)
                .slotEnd(slotStart.plus(Duration.ofHours(1))).totalCapacity(10).build());
        assertEquals(1, jdbc.update("DELETE FROM slot_price_current WHERE group_id = ? AND slot_start = ?",
                GROUP, Timestamp.from(slotStart)));
        UUID missingReservation = UUID.randomUUID();
        Long bad = events.save(OutboxEvent.ofBookingQrEmailRequested(TENANT, missingReservation,
                "ticket@example.test", "Test")).getId();
        Long good = events.save(OutboxEvent.ofSlotOccupancyChanged(TENANT, GROUP, slotStart,
                UUID.randomUUID())).getId();

        relay.relayPendingEvents();

        var firstFailure = events.findById(bad).orElseThrow();
        assertNull(firstFailure.getPublishedAt());
        assertNull(firstFailure.getFailedAt());
        assertEquals(1, firstFailure.getAttempts());
        assertEquals("ResourceNotFoundException", firstFailure.getLastErrorCode());
        assertTrue(firstFailure.getNextAttemptAt().isAfter(firstFailure.getCreatedAt()));
        assertNotNull(events.findById(good).orElseThrow().getPublishedAt());
        assertEquals(1, jdbc.queryForObject("SELECT COUNT(*) FROM slot_price_current WHERE group_id = ? AND slot_start = ?",
                Integer.class, GROUP, Timestamp.from(slotStart)));

        relay.relayPendingEvents();
        assertEquals(1, events.findById(bad).orElseThrow().getAttempts());

        jdbc.update("UPDATE outbox_events SET attempts = 5, next_attempt_at = NOW() WHERE id = ?", bad);
        relay.relayPendingEvents();
        var terminal = events.findById(bad).orElseThrow();
        assertEquals(6, terminal.getAttempts());
        assertNotNull(terminal.getFailedAt());
        assertNull(terminal.getPublishedAt());
        assertFalse(events.findReadyEventIds().contains(bad));
    }
}
