package com.yieldengine.service.worker;

import com.yieldengine.entity.OutboxEvent;
import com.yieldengine.entity.Reservation;
import com.yieldengine.entity.ResourceGroup;
import com.yieldengine.entity.TimeSlot;
import com.yieldengine.enums.ReservationStatus;
import com.yieldengine.repository.OutboxEventRepository;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.repository.ResourceGroupRepository;
import com.yieldengine.repository.SlotInventoryRepository;
import com.yieldengine.repository.TimeSlotRepository;
import com.yieldengine.repository.UnitTimeLockRepository;
import com.yieldengine.service.TimeSlotSequenceHelper;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Background sweeper releasing unpaid HELD reservations past hold_expires_at (BR-BKG-05).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class HoldExpirySweeper {

    private static final int SWEEP_BATCH_SIZE = 100;

    private final ReservationRepository reservationRepository;
    private final ResourceGroupRepository resourceGroupRepository;
    private final UnitTimeLockRepository unitTimeLockRepository;
    private final SlotInventoryRepository slotInventoryRepository;
    private final TimeSlotRepository timeSlotRepository;
    private final OutboxEventRepository outboxEventRepository;

    @Scheduled(fixedDelayString = "${pricing.hold.sweep-ms:15000}")
    @Transactional
    public int sweepExpiredHolds() {
        Instant now = Instant.now();
        List<Reservation> expired = reservationRepository.claimExpiredHolds(now, SWEEP_BATCH_SIZE);
        if (expired.isEmpty()) {
            return 0;
        }

        Map<UUID, Integer> slotMinutesByGroup = loadSlotMinutes(expired);
        List<UUID> reservationIds = new ArrayList<>(expired.size());
        List<OutboxEvent> outboxEvents = new ArrayList<>(expired.size());

        for (Reservation reservation : expired) {
            reservation.setStatus(ReservationStatus.EXPIRED.name());
            reservationIds.add(reservation.getReservationId());

            int slotMinutes = slotMinutesByGroup.getOrDefault(reservation.getGroupId(), 60);
            Instant blockEnd = TimeSlotSequenceHelper.effectiveSlotEnd(
                    reservation.getSlotStart(), reservation.getSlotEnd(), slotMinutes, reservation.resolvedDurationSlots()
            );
            List<Instant> covered = timeSlotRepository
                    .findSlotsInRange(reservation.getGroupId(), reservation.getSlotStart(), blockEnd)
                    .stream().map(TimeSlot::getSlotStart).toList();
            for (Instant slot : (covered.isEmpty() ? List.of(reservation.getSlotStart()) : covered)) {
                slotInventoryRepository.releaseHold(reservation.getGroupId(), slot);
                outboxEvents.add(OutboxEvent.ofSlotOccupancyChanged(
                        reservation.getTenantId(),
                        reservation.getGroupId(),
                        slot,
                        reservation.getReservationId()
                ));
            }
        }

        reservationRepository.saveAll(expired);
        unitTimeLockRepository.deleteHoldLocksByReservationIds(reservationIds);
        if (!outboxEvents.isEmpty()) {
            outboxEventRepository.saveAll(outboxEvents);
        }

        log.info("Swept {} expired HELD reservations and released court inventory", expired.size());
        return expired.size();
    }

    private Map<UUID, Integer> loadSlotMinutes(List<Reservation> reservations) {
        List<UUID> groupIds = reservations.stream().map(Reservation::getGroupId).distinct().toList();
        Map<UUID, Integer> map = new HashMap<>(groupIds.size());
        for (ResourceGroup group : resourceGroupRepository.findAllById(groupIds)) {
            map.put(group.getId(), group.getSlotMinutes() != null ? group.getSlotMinutes() : 60);
        }
        return map;
    }
}

