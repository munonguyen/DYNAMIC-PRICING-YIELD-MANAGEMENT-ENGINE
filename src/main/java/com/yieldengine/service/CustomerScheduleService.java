package com.yieldengine.service;

import com.yieldengine.record.ops.CustomerScheduleResponse;
import com.yieldengine.repository.ReservationRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CustomerScheduleService {
    private static final ZoneId VENUE_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final ReservationRepository reservationRepository;

    @Transactional(readOnly = true)
    public CustomerScheduleResponse load(UUID customerId, LocalDate referenceDate) {
        LocalDate date = referenceDate == null ? LocalDate.now(VENUE_ZONE) : referenceDate;
        LocalDate monday = date.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY));
        var bookings = reservationRepository.findCustomerWeekSchedule(
                customerId,
                startOfDay(monday),
                startOfDay(monday.plusWeeks(1))
        );
        return new CustomerScheduleResponse(monday, bookings);
    }

    private static Instant startOfDay(LocalDate date) {
        return date.atStartOfDay(VENUE_ZONE).toInstant();
    }
}
