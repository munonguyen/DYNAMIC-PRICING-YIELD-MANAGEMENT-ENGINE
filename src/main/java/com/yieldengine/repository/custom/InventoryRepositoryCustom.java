package com.yieldengine.repository.custom;

import com.yieldengine.record.marketplace.SlotListingQuoteDto;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

public interface InventoryRepositoryCustom {

    void initCourtRatingSummary(UUID groupId, UUID tenantId);

    void clearFutureSlotPrices(UUID groupId);

    List<RawSlotRow> findOpenRawSlots(UUID groupId, Instant minSlotStart, Instant dayEnd);

    List<UUID> findActiveUnitIds(UUID groupId);

    List<UnitLockWindow> findActiveUnitLocks(UUID tenantId, List<UUID> unitIds, Instant fromTs, Instant toTs);

    boolean insertTimeSlotAndInventoryIfAbsent(
            UUID groupId,
            UUID tenantId,
            Instant slotStart,
            Instant slotEnd,
            int activeCapacity
    );

    Map<UUID, Integer> countNonRetiredUnitsByGroupIds(List<UUID> groupIds);

    Map<UUID, RatingSnap> findRatingSummariesByGroupIds(List<UUID> groupIds);

    Map<UUID, SummaryAgg> aggregateUpcomingSlotStats(List<UUID> groupIds, Instant from, Instant to);

    Map<UUID, List<SlotListingQuoteDto>> findTopUpcomingSlots(List<UUID> groupIds, Instant from, Instant to);

    void purgeExpiredHoldLocksInGroup(UUID groupId, UUID tenantId);

    boolean hasActiveUpcomingLocks(UUID unitId, UUID tenantId);

    List<ActiveUnitLockRow> lockActiveUpcomingUnitLocks(UUID unitId, UUID tenantId);

    Optional<CandidateUnitRow> findFirstFreeSiblingUnitForUpdate(UUID groupId, UUID sourceUnitId, String periodText);

    void reassignUnitTimeLock(UUID lockId, UUID targetUnitId);

    void reassignReservationUnit(UUID reservationId, UUID targetUnitId);

    long countUnitReferences(UUID unitId);

    Optional<UUID> findGroupIdByUnitId(UUID unitId);

    boolean lockResourceGroupForNoKeyUpdate(UUID groupId);

    void syncFutureSlotCapacity(UUID groupId, int activeCount);

    Integer pruneRetiredUnitFromFloorPlan(UUID groupId, UUID unitId);

    record RawSlotRow(Instant start, Instant end, int capacity, int available, long price) {}

    record UnitLockWindow(UUID unitId, Instant start, Instant end) {}

    record RatingSnap(double avgRating, int reviewCount) {}

    record SummaryAgg(int openCnt, int morningCnt, int afternoonCnt, int eveningCnt, int maxAvail, Long lowestPrice) {}

    record ActiveUnitLockRow(UUID lockId, String periodText, Instant startAt, UUID reservationId) {}

    record CandidateUnitRow(UUID unitId, String unitNumber) {}
}

