package com.yieldengine.service.worker;

import com.yieldengine.entity.OutboxEvent;
import com.yieldengine.entity.Reservation;
import com.yieldengine.entity.ReservationId;
import com.yieldengine.entity.ResourceGroup;
import com.yieldengine.entity.SlotId;
import com.yieldengine.entity.TimeSlot;
import com.yieldengine.repository.AccountVerificationChallengeRepository;
import com.yieldengine.repository.ConsumedTokenRepository;
import com.yieldengine.repository.IdempotencyKeyRepository;
import com.yieldengine.repository.OutboxEventRepository;
import com.yieldengine.repository.ReservationRepository;
import com.yieldengine.repository.ResourceGroupRepository;
import com.yieldengine.repository.SlotInventoryRepository;
import com.yieldengine.repository.TimeSlotRepository;
import com.yieldengine.repository.UnitTimeLockRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.transaction.TransactionStatus;
import org.springframework.transaction.support.TransactionCallback;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class HoldExpirySweeperAndHousekeepingTest {

    @Mock private ReservationRepository reservationRepository;
    @Mock private ResourceGroupRepository resourceGroupRepository;
    @Mock private UnitTimeLockRepository unitTimeLockRepository;
    @Mock private SlotInventoryRepository slotInventoryRepository;
    @Mock private TimeSlotRepository timeSlotRepository;
    @Mock private OutboxEventRepository outboxEventRepository;

    @Mock private ConsumedTokenRepository consumedTokens;
    @Mock private IdempotencyKeyRepository idempotencyKeys;
    @Mock private AccountVerificationChallengeRepository verificationChallenges;
    @Mock private TransactionTemplate transactions;

    @Test
    void holdExpirySweeperBatchesLocksAndRespectsGroupSlotMinutes() {
        HoldExpirySweeper sweeper = new HoldExpirySweeper(
                reservationRepository, resourceGroupRepository, unitTimeLockRepository,
                slotInventoryRepository, timeSlotRepository, outboxEventRepository
        );

        UUID tenantId = UUID.randomUUID();
        UUID groupId = UUID.randomUUID();
        UUID reservationId = UUID.randomUUID();
        Instant slotStart = Instant.parse("2026-12-02T10:00:00Z");

        Reservation expired = Reservation.builder()
                .id(new ReservationId(reservationId, slotStart))
                .tenantId(tenantId)
                .groupId(groupId)
                .durationSlots((short) 2)
                .status("HELD")
                .build();
        ResourceGroup group = ResourceGroup.builder().slotMinutes(30).build();
        group.setId(groupId);

        when(reservationRepository.claimExpiredHolds(any(Instant.class), eq(100)))
                .thenReturn(List.of(expired));
        when(resourceGroupRepository.findAllById(any()))
                .thenReturn(List.of(group));
        Instant slot2 = slotStart.plus(Duration.ofMinutes(30));
        when(timeSlotRepository.findSlotsInRange(groupId, slotStart, slotStart.plus(Duration.ofMinutes(60))))
                .thenReturn(List.of(
                        TimeSlot.builder().id(new SlotId(groupId, slotStart)).slotEnd(slot2).build(),
                        TimeSlot.builder().id(new SlotId(groupId, slot2)).slotEnd(slotStart.plus(Duration.ofMinutes(60))).build()
                ));

        int swept = sweeper.sweepExpiredHolds();

        assertEquals(1, swept);
        assertEquals("EXPIRED", expired.getStatus());
        verify(reservationRepository).saveAll(List.of(expired));
        verify(unitTimeLockRepository).deleteHoldLocksByReservationIds(List.of(reservationId));
        verify(slotInventoryRepository).releaseHold(groupId, slotStart);
        verify(slotInventoryRepository).releaseHold(groupId, slot2);
        @SuppressWarnings("unchecked")
        ArgumentCaptor<List<OutboxEvent>> outboxCaptor = ArgumentCaptor.forClass(List.class);
        verify(outboxEventRepository).saveAll(outboxCaptor.capture());
        assertEquals(2, outboxCaptor.getValue().size());
    }

    @Test
    void holdExpirySweeperSkipsWritesWhenNoExpiredHoldsFound() {
        HoldExpirySweeper sweeper = new HoldExpirySweeper(
                reservationRepository, resourceGroupRepository, unitTimeLockRepository,
                slotInventoryRepository, timeSlotRepository, outboxEventRepository
        );
        when(reservationRepository.claimExpiredHolds(any(Instant.class), eq(100))).thenReturn(List.of());

        assertEquals(0, sweeper.sweepExpiredHolds());
        verify(reservationRepository, never()).saveAll(any());
        verify(unitTimeLockRepository, never()).deleteHoldLocksByReservationIds(any());
    }

    @Test
    void databaseHousekeepingPrunesBoundedBatchesIndependently() {
        DatabaseHousekeepingScheduler scheduler = new DatabaseHousekeepingScheduler(
                consumedTokens, idempotencyKeys, outboxEventRepository, verificationChallenges, transactions
        );
        when(transactions.execute(any())).thenAnswer(invocation -> {
            TransactionCallback<?> cb = invocation.getArgument(0);
            return cb.doInTransaction(mock(TransactionStatus.class));
        });
        when(consumedTokens.pruneExpiredBefore(any(), anyInt())).thenThrow(new RuntimeException("transient lock"));
        when(idempotencyKeys.pruneOlderThan(any(), anyInt())).thenReturn(12);
        when(outboxEventRepository.prunePublishedBefore(any(), anyInt())).thenReturn(30);
        when(verificationChallenges.pruneExpiredUnverified(any(), anyInt())).thenReturn(5);

        scheduler.pruneExpiredOperationalRows();

        verify(idempotencyKeys).pruneOlderThan(any(), eq(1000));
        verify(outboxEventRepository).prunePublishedBefore(any(), eq(1000));
        verify(verificationChallenges).pruneExpiredUnverified(any(), eq(1000));
    }
}
