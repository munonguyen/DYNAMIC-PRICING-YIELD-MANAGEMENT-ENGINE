package com.yieldengine.repository.custom;

import com.yieldengine.record.ops.CustomerScheduleResponse;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * Custom PostgreSQL queries for reservations, locks, schedules, and customer tickets.
 */
public interface ReservationRepositoryCustom {

    void acquireIdempotencyAdvisoryLock(UUID tenantId, String idempotencyKey);

    List<CustomerScheduleResponse.Booking> findCustomerWeekSchedule(UUID customerId, Instant weekStart, Instant weekEnd);

    List<CustomerTicketRow> findCustomerTicketRows(
            UUID userId,
            UUID reservationId,
            boolean historyOnly,
            long offset,
            int size
    );

    record CustomerTicketRow(
            UUID id,
            UUID tenantId,
            UUID qrJti,
            Instant slotStart,
            Instant storedSlotEnd,
            int durationSlots,
            int slotMinutes,
            int noshowGraceMinutes,
            long lockedPrice,
            long depositAmount,
            long paidAmount,
            long escrowAmount,
            String status,
            String checkinMode,
            Instant pinConsumedAt,
            String venueName,
            String venueAddress,
            String groupName,
            String unitNumber,
            String contactEmail,
            String paymentProvider,
            String providerRef,
            Instant paidAt,
            boolean needVatInvoice,
            String vatInvoiceNumber
    ) {}
}

