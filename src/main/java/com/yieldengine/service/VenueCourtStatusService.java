package com.yieldengine.service;

import com.yieldengine.record.analytics.LessorOrderSummaryDto;
import com.yieldengine.repository.custom.VenueOperationsRepositoryCustom;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class VenueCourtStatusService {
    private static final ZoneId VENUE_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final VenueOperationsRepositoryCustom venueOperationsRepository;
    private final SearchAndAnalyticsSyncService orders;
    private final CourtFloorPlanService courtFloors;
    private final VenueMasterFloorService masterFloors;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Snapshot load(UUID tenantId) {
        Instant asOf = venueOperationsRepository.currentDbTime();
        LocalDate today = asOf.atZone(VENUE_ZONE).toLocalDate();
        List<LessorOrderSummaryDto> bookings = orders.loadVenueOrdersForDay(tenantId,
                today.atStartOfDay(VENUE_ZONE).toInstant(),
                today.plusDays(1).atStartOfDay(VENUE_ZONE).toInstant(), asOf);

        Map<CourtKey, CurrentBooking> currentBookings = new HashMap<>();
        for (LessorOrderSummaryDto order : bookings) {
            if (order.slotStart().isAfter(asOf) || !asOf.isBefore(order.slotEnd())) continue;
            CourtStatus status = switch (order.status()) {
                case "COMPLETED" -> CourtStatus.RENTED;
                case "CONFIRMED" -> CourtStatus.AWAITING_CHECK_IN;
                case "HELD" -> CourtStatus.PAYMENT_HOLD;
                default -> null;
            };
            if (status == null) continue;
            currentBookings.merge(new CourtKey(order.groupId(), order.unitNumber()),
                    new CurrentBooking(order.reservationId(), status),
                    (first, next) -> first.status().compareTo(next.status()) <= 0 ? first : next);
        }

        List<Court> courts = venueOperationsRepository.findActiveCourtUnits(tenantId, asOf).stream()
                .map(unit -> {
                    CurrentBooking current = currentBookings.get(new CourtKey(unit.groupId(), unit.unitNumber()));
                    CourtStatus status = current == null
                            ? (unit.unavailable() ? CourtStatus.UNAVAILABLE : CourtStatus.AVAILABLE)
                            : current.status();
                    return new Court(unit.id(), unit.groupId(), unit.groupName(),
                            unit.unitNumber(), status, current == null ? null : current.reservationId());
                })
                .toList();

        var floorViews = masterFloors.loadInternal(tenantId);
        return new Snapshot(tenantId, asOf, today, courts, bookings, courtFloors.loadForVenue(tenantId),
                floorViews.draft(), floorViews.published());
    }

    public enum CourtStatus { RENTED, AWAITING_CHECK_IN, PAYMENT_HOLD, UNAVAILABLE, AVAILABLE }

    private record CourtKey(UUID groupId, String unitNumber) {}
    private record CurrentBooking(UUID reservationId, CourtStatus status) {}
    public record Court(UUID id, UUID groupId, String groupName, String unitNumber,
                        CourtStatus status, UUID reservationId) {}
    public record Snapshot(UUID tenantId, Instant updatedAt, LocalDate today,
                           List<Court> courts, List<LessorOrderSummaryDto> bookings, List<CourtFloorPlanService.Layout> layouts,
                           VenueMasterFloorService.Layout masterFloor, VenueMasterFloorService.Layout publishedMasterFloor) {}
}
