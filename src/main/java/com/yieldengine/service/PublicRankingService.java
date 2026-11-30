package com.yieldengine.service;

import com.yieldengine.repository.custom.PublicRankingRepositoryCustom;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.ZoneId;
import java.time.temporal.TemporalAdjusters;
import java.util.List;

@Service
@RequiredArgsConstructor
public class PublicRankingService {
    private static final ZoneId RANKING_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");

    private final PublicRankingRepositoryCustom repository;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Snapshot load(Period period) {
        Instant until = Instant.now();
        Instant since = periodStart(period, until);
        List<Player> players = repository.findTopPlayers(since, until).stream()
                .map(row -> new Player(row.name(), row.bookings(), row.checkIns(), row.minutes()))
                .toList();
        List<Venue> venues = repository.findTopVenues(since, until).stream()
                .map(row -> new Venue(row.venueId(), row.name(), row.bookings(), row.checkIns(), row.groupIds()))
                .toList();
        return new Snapshot(period, since, until, players, venues);
    }

    static Instant periodStart(Period period, Instant now) {
        var today = now.atZone(RANKING_ZONE).toLocalDate();
        return switch (period) {
            case WEEK -> today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).atStartOfDay(RANKING_ZONE).toInstant();
            case MONTH -> today.withDayOfMonth(1).atStartOfDay(RANKING_ZONE).toInstant();
            case ALL_TIME -> Instant.EPOCH;
        };
    }

    public enum Period { WEEK, MONTH, ALL_TIME }
    public record Player(String name, long bookings, long checkIns, long minutes) {}
    public record Venue(String venueId, String name, long bookings, long checkIns, List<String> groupIds) {}
    public record Snapshot(Period period, Instant since, Instant until, List<Player> players, List<Venue> venues) {}
}

