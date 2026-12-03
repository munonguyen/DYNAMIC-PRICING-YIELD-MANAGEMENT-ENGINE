package com.yieldengine.builder;

import com.yieldengine.i18n.Messages;
import com.yieldengine.record.analytics.*;
import com.yieldengine.repository.custom.SearchAndAnalyticsRepositoryCustom.ActiveCourtGroupRow;
import com.yieldengine.repository.custom.SearchAndAnalyticsRepositoryCustom.AnalyticsReservationRow;
import com.yieldengine.repository.custom.SearchAndAnalyticsRepositoryCustom.SlotCapacityRow;
import com.yieldengine.repository.custom.SearchAndAnalyticsRepositoryCustom.PaymentChannelRow;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * Stateful dashboard analytics aggregator building {@link AnalyticsDashboardResponse}.
 */
public final class AnalyticsDashboardAccumulator {

    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter SHORT_DATE = DateTimeFormatter.ofPattern("dd/MM");
    private static final DateTimeFormatter LABEL_DATE_VI = DateTimeFormatter.ofPattern("EEE dd/MM", Locale.forLanguageTag("vi-VN"));
    private static final DateTimeFormatter LABEL_DATE_EN = DateTimeFormatter.ofPattern("EEE dd/MM", Locale.ENGLISH);
    private static final String[] CHANNEL_PALETTE = {"#16422C", "#0E4F7E", "#84CC16", "#F59E0B", "#64748B"};

    private final LocalDate today;
    private final Map<LocalDate, long[]> dailyAgg = new LinkedHashMap<>();
    private final Map<Integer, List<Long>> hourlyPrices = new TreeMap<>();
    private final Map<String, Long> channelSums = new LinkedHashMap<>();
    private final Map<String, Long> sportSums = new LinkedHashMap<>();
    private final Map<UUID, Long> revByGroup = new HashMap<>();
    private final Map<UUID, Integer> countByGroup = new HashMap<>();
    private final Map<LocalDate, Capacity> capacityByDate = new HashMap<>();
    private final Map<Integer, Capacity> capacityByHour = new TreeMap<>();
    private final Map<UUID, Capacity> capacityByGroup = new HashMap<>();

    private long grossRevenue;
    private long escrowHeld;
    private int pendingCheckins;
    private int rowCount;

    public AnalyticsDashboardAccumulator(LocalDate today, int days) {
        this.today = today;
        for (int i = days - 1; i >= 0; i--) {
            dailyAgg.put(today.minusDays(i), new long[]{0L, 0L});
        }
    }

    public void acceptReservations(List<AnalyticsReservationRow> rows) {
        this.rowCount = rows.size();
        for (AnalyticsReservationRow row : rows) {
            long lockedPrice = row.lockedPrice();
            long paidAmt = row.paidAmount();

            grossRevenue += lockedPrice;
            if ("CONFIRMED".equals(row.status())) {
                escrowHeld += paidAmt;
                pendingCheckins++;
            }

            LocalDate date = row.slotStart().atZone(VN_ZONE).toLocalDate();
            if (dailyAgg.containsKey(date)) {
                dailyAgg.get(date)[0] += lockedPrice;
                dailyAgg.get(date)[1] += 1;
            }

            int hour = row.slotStart().atZone(VN_ZONE).getHour();
            hourlyPrices.computeIfAbsent(hour, k -> new ArrayList<>()).add(lockedPrice);

            sportSums.merge(row.sportName(), lockedPrice, Long::sum);
            revByGroup.merge(row.groupId(), lockedPrice, Long::sum);
            countByGroup.merge(row.groupId(), 1, Integer::sum);
        }
    }

    public void acceptCapacities(List<SlotCapacityRow> slots) {
        for (SlotCapacityRow slot : slots) {
            Capacity use = new Capacity(slot.booked(), slot.capacity());
            capacityByDate.merge(slot.day(), use, Capacity::add);
            capacityByHour.merge(slot.hour(), use, Capacity::add);
            capacityByGroup.merge(slot.groupId(), use, Capacity::add);
        }
    }

    public void acceptPaymentChannels(List<PaymentChannelRow> channels) {
        for (PaymentChannelRow channel : channels) {
            if (channel.amount() > 0) channelSums.merge(formatChannelName(channel.provider()), channel.amount(), Long::sum);
        }
    }

    public AnalyticsDashboardResponse build(
            String scope,
            UUID tenantId,
            List<ActiveCourtGroupRow> activeGroups,
            List<LessorOrderSummaryDto> recentOrders,
            Map<String, Long> bookedLedger,
            long startMs
    ) {
        DateTimeFormatter labelDate = Messages.isEnglish() ? LABEL_DATE_EN : LABEL_DATE_VI;
        String todayLabel = Messages.get("analytics.today");
        List<DailyRevenuePointDto> dailyList = new ArrayList<>();
        for (Map.Entry<LocalDate, long[]> e : dailyAgg.entrySet()) {
            LocalDate d = e.getKey();
            long rev = e.getValue()[0];
            int cnt = (int) e.getValue()[1];
            int occ = capacityByDate.getOrDefault(d, Capacity.EMPTY).percentage();
            String label = d.equals(today) ? todayLabel : d.format(SHORT_DATE);
            dailyList.add(new DailyRevenuePointDto(
                    d.toString(), label, d.format(labelDate), rev, 0L, cnt, occ));
        }

        List<HourlyOccupancyPointDto> hourlyList = new ArrayList<>();
        for (var entry : capacityByHour.entrySet()) {
            int hr = entry.getKey();
            long avgP = Math.round(hourlyPrices.getOrDefault(hr, List.of()).stream()
                    .mapToLong(Long::longValue).average().orElse(0));
            String tier = hr >= 17 && hr <= 21 ? "PEAK" : hr < 12 ? "OFF_PEAK" : "STANDARD";
            hourlyList.add(new HourlyOccupancyPointDto(
                    String.format("%02dh", hr), entry.getValue().percentage(), avgP, tier));
        }

        boolean isPlatform = "PLATFORM".equalsIgnoreCase(scope);
        List<ChannelBreakdownDto> breakdown = toBreakdownDtos(isPlatform ? sportSums : channelSums);
        List<CourtPerformanceDto> courtPerf = activeGroups.stream()
                .map(row -> new CourtPerformanceDto(
                        row.groupId(),
                        row.name(),
                        row.sportCode(),
                        row.sportName(),
                        row.basePrice(),
                        countByGroup.getOrDefault(row.groupId(), 0),
                        capacityByGroup.getOrDefault(row.groupId(), Capacity.EMPTY).percentage(),
                        revByGroup.getOrDefault(row.groupId(), 0L)))
                .toList();

        long commission = bookedLedger.getOrDefault("PLATFORM_COMMISSION_REVENUE", 0L);
        int avgOcc = capacityByHour.values().stream().reduce(Capacity.EMPTY, Capacity::add).percentage();

        return AnalyticsDashboardResponse.builder()
                .scope(scope)
                .tenantId(tenantId)
                .dataSource("POSTGRESQL_DB")
                .queryLatencyMs(Math.max(1, System.currentTimeMillis() - startMs))
                .indexedDocuments(rowCount)
                .grossRevenue(grossRevenue)
                .escrowHeld(escrowHeld)
                .commissionAmount(commission)
                .withdrawableBalance(Math.max(0, bookedLedger.getOrDefault("WITHDRAWABLE_AVAILABLE", 0L)))
                .totalBookings(rowCount)
                .pendingCheckins(pendingCheckins)
                .avgOccupancyPct(avgOcc)
                .dailyRevenue(dailyList)
                .hourlyOccupancy(hourlyList)
                .channelBreakdown(breakdown)
                .courtPerformance(courtPerf)
                .recentOrders(recentOrders)
                .build();
    }

    public static String formatChannelName(String code) {
        return switch (code) {
            case "PAYOS" -> "payOS";
            case "VNPAY_ESCROW", "VNPAY" -> Messages.get("analytics.channel.vnpay");
            case "MOMO_WALLET", "MOMO" -> Messages.get("analytics.channel.momo");
            case "INTL_CARD" -> Messages.get("analytics.channel.intl_card");
            case "VIETQR_NAPAS", "VIETQR" -> Messages.get("analytics.channel.vietqr");
            default -> Messages.get("analytics.channel.unpaid");
        };
    }

    private static List<ChannelBreakdownDto> toBreakdownDtos(Map<String, Long> totals) {
        long grand = totals.values().stream().mapToLong(Long::longValue).sum();
        if (grand <= 0) grand = 1;

        List<ChannelBreakdownDto> result = new ArrayList<>();
        int idx = 0;
        for (Map.Entry<String, Long> e : totals.entrySet()) {
            int pct = (int) Math.round((e.getValue() * 100.0) / grand);
            result.add(new ChannelBreakdownDto(
                    e.getKey(), Math.max(1, pct), e.getValue(), CHANNEL_PALETTE[idx % CHANNEL_PALETTE.length]));
            idx++;
        }
        return result;
    }

    private record Capacity(long booked, long total) {
        private static final Capacity EMPTY = new Capacity(0, 0);

        Capacity add(Capacity other) {
            return new Capacity(booked + other.booked, total + other.total);
        }

        int percentage() {
            return total == 0 ? 0 : Math.min(100, (int) Math.round(100.0 * booked / total));
        }
    }
}

