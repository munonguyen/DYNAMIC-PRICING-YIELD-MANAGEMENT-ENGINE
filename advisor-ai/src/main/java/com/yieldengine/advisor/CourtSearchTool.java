package com.yieldengine.advisor;

import org.springframework.ai.tool.annotation.Tool;
import org.springframework.ai.tool.annotation.ToolParam;

import java.text.Normalizer;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;

import static com.yieldengine.advisor.AdvisorContract.*;

/** Immutable, request-scoped tool. It can only inspect the supplied public catalogue. */
public final class CourtSearchTool {
    private final List<Court> catalogue;

    public CourtSearchTool(List<Court> catalogue) {
        this.catalogue = List.copyOf(catalogue);
    }

    @Tool(description = "Find up to four courts in the supplied public catalogue, using exact sport code, venue area, supported player count and advertised minimum price per listed slot. No live availability or booking operation.")
    public List<Court> searchCourts(
            @ToolParam(required = false, description = "Sport code from the supplied catalogue, or null when unknown") String sportCode,
            @ToolParam(required = false, description = "Area or venue name requested by the user, or null") String area,
            @ToolParam(required = false, description = "Requested player count; null if unknown") Integer players,
            @ToolParam(required = false, description = "Maximum VND per listed slot; null if unknown, never invent a budget") Long maxPriceVnd) {
        String sport = fold(sportCode), location = fold(area);
        if (players != null && (players < 1 || players > 1000)) return List.of();
        if (maxPriceVnd != null && maxPriceVnd < 0) return List.of();
        return catalogue.stream()
                .filter(court -> sport.isEmpty() || fold(court.sportCode()).equals(sport))
                .filter(court -> location.isEmpty()
                        || fold(court.venueAddress() + " " + court.venueName()).contains(location))
                // Empty counts are unknown; unknown must not falsely satisfy a requested group size.
                .filter(court -> players == null || court.playerCounts().contains(players))
                .filter(court -> maxPriceVnd == null || court.minPrice() <= maxPriceVnd)
                .sorted(Comparator.comparing(Court::minPrice).thenComparing(Court::groupId))
                .limit(4).toList();
    }

    static String fold(String value) {
        return value == null ? "" : Normalizer.normalize(value.strip().toLowerCase(Locale.ROOT), Normalizer.Form.NFD)
                .replaceAll("\\p{M}+", "").replace('đ', 'd').replaceAll("\\s+", " ");
    }
}
