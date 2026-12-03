package com.yieldengine.service;

import com.yieldengine.entity.ResourceGroup;
import com.yieldengine.i18n.Messages;
import com.yieldengine.entity.SlotId;
import com.yieldengine.entity.TimeSlot;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.SlotUnavailableException;
import com.yieldengine.repository.TimeSlotRepository;
import com.yieldengine.utils.TimeAndRangeUtils;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;

/**
 * Shared resolver & validator for contiguous multi-hour slot blocks and Lessor advance booking horizons.
 */
public final class TimeSlotSequenceHelper {

    private TimeSlotSequenceHelper() {
    }

    public static int validateDurationSlots(ResourceGroup group, Integer requestedDurationSlots) {
        int slots = requestedDurationSlots != null ? requestedDurationSlots : 1;
        int maxAllowed = group.resolvedMaxDurationHours();
        if (slots < 1 || slots > maxAllowed) {
            throw new BusinessConflictException(
                    "DURATION_OUT_OF_RANGE",
                    Messages.get("timeslot.duration_out_of_range", maxAllowed)
            );
        }
        return slots;
    }

    public static void validateAdvanceHorizon(ResourceGroup group, Instant slotStart, Instant now) {
        ZoneId zone = TimeAndRangeUtils.resolveZoneId(group.getTimezone());
        LocalDate today = (now != null ? now : Instant.now()).atZone(zone).toLocalDate();
        LocalDate targetDate = slotStart.atZone(zone).toLocalDate();
        long daysAhead = ChronoUnit.DAYS.between(today, targetDate);
        int maxDays = group.resolvedMaxAdvanceDays();
        if (daysAhead > maxDays) {
            throw new BusinessConflictException(
                    "BOOKING_HORIZON_EXCEEDED",
                    Boolean.TRUE.equals(group.getAllowNextMonthBooking())
                            ? Messages.get("timeslot.horizon_exceeded", maxDays)
                            : Messages.get("timeslot.horizon_next_month_locked", maxDays)
            );
        }
    }

    public static List<TimeSlot> resolveConsecutiveSlots(
            TimeSlotRepository repo,
            ResourceGroup group,
            Instant slotStart,
            int durationSlots,
            boolean requireOpen
    ) {
        int count = validateDurationSlots(group, durationSlots);
        if (count == 1) {
            TimeSlot slot = repo.findById(new SlotId(group.getId(), slotStart))
                    .orElseThrow(() -> new ResourceNotFoundException(
                            "TimeSlot not found for group: " + group.getId() + " at: " + slotStart));
            if (requireOpen && !"OPEN".equals(slot.getStatus())) {
                throw new SlotUnavailableException(Messages.get("timeslot.slot_closed"));
            }
            return List.of(slot);
        }

        int slotMinutes = group.getSlotMinutes() != null && group.getSlotMinutes() > 0 ? group.getSlotMinutes() : 60;
        Instant searchEnd = slotStart.plus(Duration.ofMinutes((long) slotMinutes * count + slotMinutes));
        List<TimeSlot> candidates = repo.findSlotsInRange(group.getId(), slotStart, searchEnd);
        if (candidates.isEmpty() || !candidates.get(0).getSlotStart().equals(slotStart)) {
            throw new ResourceNotFoundException(
                    "TimeSlot not found for group: " + group.getId() + " at: " + slotStart);
        }

        List<TimeSlot> block = new ArrayList<>(count);
        TimeSlot prev = candidates.get(0);
        if (requireOpen && !"OPEN".equals(prev.getStatus())) {
            throw new SlotUnavailableException(Messages.get("timeslot.start_slot_closed"));
        }
        block.add(prev);

        for (int i = 1; i < candidates.size() && block.size() < count; i++) {
            TimeSlot next = candidates.get(i);
            if (next.getSlotStart().equals(prev.getSlotEnd())) {
                if (requireOpen && !"OPEN".equals(next.getStatus())) {
                    throw new SlotUnavailableException(
                            Messages.get("timeslot.sequence_contains_closed", count));
                }
                block.add(next);
                prev = next;
            } else if (next.getSlotStart().isAfter(prev.getSlotEnd())) {
                break;
            }
        }

        if (block.size() < count) {
            throw new SlotUnavailableException(
                    Messages.get("timeslot.insufficient_consecutive_slots", count));
        }
        return block;
    }

    public static Instant effectiveSlotEnd(Instant slotStart, Instant storedSlotEnd, int slotMinutes, int durationSlots) {
        if (storedSlotEnd != null && storedSlotEnd.isAfter(slotStart)) {
            return storedSlotEnd;
        }
        long mins = (long) Math.max(15, slotMinutes) * Math.max(1, durationSlots);
        return slotStart.plus(Duration.ofMinutes(mins));
    }
}

