package com.yieldengine.repository.custom;

import java.time.Instant;
import java.util.List;

public interface PublicRankingRepositoryCustom {

    List<PlayerRow> findTopPlayers(Instant start, Instant end);

    List<VenueRow> findTopVenues(Instant start, Instant end);

    record PlayerRow(String name, long bookings, long checkIns, long minutes) {}

    record VenueRow(String venueId, String name, long bookings, long checkIns, List<String> groupIds) {}
}

