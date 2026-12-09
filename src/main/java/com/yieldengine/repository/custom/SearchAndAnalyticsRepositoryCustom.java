package com.yieldengine.repository.custom;

import com.yieldengine.record.pagination.PageWindow;
import com.yieldengine.record.pagination.PageResponse;
import com.yieldengine.record.analytics.CourtSearchResultDto;
import com.yieldengine.record.analytics.IndexDoc;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

public interface SearchAndAnalyticsRepositoryCustom {

    List<AnalyticsReservationRow> findAnalyticsReservations(TimestampRange range, UUID tenantId);

    List<SlotCapacityRow> findSlotCapacities(TimestampRange range, UUID tenantId);

    Map<String, Long> findLedgerBalances(TimestampRange range, UUID tenantId);

    long findAvailableBalance(UUID tenantId);

    List<PaymentChannelRow> findPaymentChannels(TimestampRange range, UUID tenantId);

    List<CourtSearchResultDto> searchPublishedCourts(String query, String sportCode, UUID tenantId);

    List<IndexDoc> loadCourtDocuments();

    List<IndexDoc> loadBookingDocuments(ZoneId zoneId);

    List<ActiveCourtGroupRow> findActiveCourtGroups(UUID tenantId);

    List<VenueOrderRow> findRecentVenueOrders(UUID tenantId, int limit, long offset);

    PageResponse<VenueOrderRow> pageVenueOrders(
            UUID tenantId,
            String status,
            String q,
            UUID groupId,
            Instant from,
            Instant to,
            PageWindow window);

    List<VenueOrderRow> findDayVenueOrders(UUID tenantId, Instant dayStart, Instant dayEnd, Instant asOf);

    record TimestampRange(Instant from, Instant until) {}

    record PaymentChannelRow(String provider, long amount) {}

    record AnalyticsReservationRow(
            String status,
            long lockedPrice,
            long paidAmount,
            Instant slotStart,
            UUID groupId,
            String paymentProvider,
            String sportName
    ) {}

    record SlotCapacityRow(
            UUID groupId,
            LocalDate day,
            int hour,
            long capacity,
            long booked
    ) {}

    record ActiveCourtGroupRow(
            UUID groupId,
            String name,
            String sportCode,
            String sportName,
            long basePrice
    ) {}

    record VenueOrderRow(
            UUID reservationId,
            UUID groupId,
            String groupName,
            String venueName,
            String sportName,
            String unitNumber,
            Instant slotStart,
            Instant slotEnd,
            String status,
            Instant createdAt,
            long lockedPrice,
            String customerName,
            String customerPhone,
            String paymentProvider,
            long paidAmount,
            long counterAmount
    ) {}
}

