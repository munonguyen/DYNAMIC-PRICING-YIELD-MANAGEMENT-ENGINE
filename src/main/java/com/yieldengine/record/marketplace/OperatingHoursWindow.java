package com.yieldengine.record.marketplace;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/** One venue-local weekly opening interval. Day numbers use ISO-8601 (Monday=1 ... Sunday=7). */
public record OperatingHoursWindow(
        @Min(1) @Max(7) int dayOfWeek,
        @NotNull LocalTime opensAt,
        @NotNull LocalTime closesAt,
        boolean closesNextDay
) {
    private static final int WEEK_MINUTES = 7 * 24 * 60;

    public static List<OperatingHoursWindow> standardWeeklySchedule() {
        return standardWeeklySchedule(60);
    }

    /**
     * Returns the default 06:00 opening schedule with the latest closing boundary
     * at or before 23:00 that can be represented by the venue slot duration.
     */
    public static List<OperatingHoursWindow> standardWeeklySchedule(int slotMinutes) {
        int step = slotMinutes > 0 ? slotMinutes : 60;
        int openingMinute = 6 * 60;
        int closingMinute = openingMinute + ((23 * 60 - openingMinute) / step) * step;
        LocalTime closing = LocalTime.of(closingMinute / 60, closingMinute % 60);
        return java.util.stream.IntStream.rangeClosed(1, 7)
                .mapToObj(day -> new OperatingHoursWindow(day, LocalTime.of(6, 0), closing, false))
                .toList();
    }

    public boolean hasValidOrder() {
        if (opensAt == null || closesAt == null || dayOfWeek < 1 || dayOfWeek > 7) return false;
        return closesNextDay ? !closesAt.isAfter(opensAt) : closesAt.isAfter(opensAt);
    }

    public LocalDateTime startAt(LocalDate date) {
        return date.atTime(opensAt);
    }

    public LocalDateTime endAt(LocalDate date) {
        return (closesNextDay ? date.plusDays(1) : date).atTime(closesAt);
    }

    public boolean covers(LocalDate date, Instant from, Instant to, ZoneId zone) {
        if (!hasValidOrder() || date.getDayOfWeek().getValue() != dayOfWeek || from == null || to == null) return false;
        Instant windowStart = startAt(date).atZone(zone).toInstant();
        Instant windowEnd = endAt(date).atZone(zone).toInstant();
        return !from.isBefore(windowStart) && !to.isAfter(windowEnd) && to.isAfter(from);
    }

    public static boolean scheduleCovers(List<OperatingHoursWindow> schedule, Instant from, Instant to, ZoneId zone) {
        if (schedule == null || schedule.isEmpty() || from == null || to == null || !to.isAfter(from)) return false;
        LocalDate first = from.atZone(zone).toLocalDate().minusDays(1);
        LocalDate last = to.atZone(zone).toLocalDate();
        List<Instant[]> intervals = new ArrayList<>();
        for (LocalDate date = first; !date.isAfter(last); date = date.plusDays(1)) {
            for (OperatingHoursWindow window : schedule) {
                if (window == null || window.dayOfWeek() != date.getDayOfWeek().getValue() || !window.hasValidOrder()) {
                    continue;
                }
                intervals.add(new Instant[]{
                        window.startAt(date).atZone(zone).toInstant(),
                        window.endAt(date).atZone(zone).toInstant()
                });
            }
        }
        intervals.sort(java.util.Comparator.comparing(interval -> interval[0]));
        Instant cursor = from;
        for (Instant[] interval : intervals) {
            if (interval[1].compareTo(cursor) <= 0) continue;
            if (interval[0].isAfter(cursor)) break;
            if (interval[1].isAfter(cursor)) cursor = interval[1];
            if (!cursor.isBefore(to)) return true;
        }
        return false;
    }

    /** Validates boundaries, slot alignment, and overlap including Sunday-to-Monday overnight windows. */
    public static void validateSchedule(List<OperatingHoursWindow> schedule, int slotMinutes) {
        if (schedule == null || schedule.size() > 14) {
            throw new IllegalArgumentException("Operating hours must contain at most 14 windows.");
        }
        if (slotMinutes <= 0) throw new IllegalArgumentException("Slot duration must be positive.");

        List<int[]> intervals = new ArrayList<>();
        for (OperatingHoursWindow window : schedule) {
            if (window == null || !window.hasValidOrder()) {
                throw new IllegalArgumentException("Each operating-hours window must have a valid day and end time.");
            }
            if (window.opensAt().getSecond() != 0 || window.opensAt().getNano() != 0
                    || window.closesAt().getSecond() != 0 || window.closesAt().getNano() != 0) {
                throw new IllegalArgumentException("Operating hours must use whole-minute boundaries.");
            }
            int openMinute = window.opensAt().toSecondOfDay() / 60;
            int closeMinute = window.closesAt().toSecondOfDay() / 60;
            int grid = java.math.BigInteger.valueOf(slotMinutes).gcd(java.math.BigInteger.valueOf(60)).intValue();
            int duration = (window.closesNextDay() ? 24 * 60 : 0) + closeMinute - openMinute;
            if (openMinute % grid != 0 || closeMinute % grid != 0 || duration <= 0 || duration % slotMinutes != 0) {
                throw new IllegalArgumentException("Operating hours must align with the court slot duration.");
            }
            int start = (window.dayOfWeek() - 1) * 24 * 60 + openMinute;
            intervals.add(new int[]{start, start + duration});
        }

        intervals.sort(Comparator.comparingInt(interval -> interval[0]));
        for (int i = 0; i < intervals.size(); i++) {
            int[] left = intervals.get(i);
            for (int j = 0; j < intervals.size(); j++) {
                if (i == j) continue;
                int[] right = intervals.get(j);
                for (int shift : new int[]{-WEEK_MINUTES, 0, WEEK_MINUTES}) {
                    int shiftedStart = right[0] + shift;
                    int shiftedEnd = right[1] + shift;
                    if (left[0] < shiftedEnd && left[1] > shiftedStart) {
                        throw new IllegalArgumentException("Operating-hours windows cannot overlap.");
                    }
                }
            }
        }
    }
}
