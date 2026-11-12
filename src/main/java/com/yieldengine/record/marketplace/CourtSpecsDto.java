package com.yieldengine.record.marketplace;

import jakarta.validation.constraints.Size;

import java.util.List;

/**
 * Structured technical specifications and amenities authored by the lessor for a court group listing.
 */
public record CourtSpecsDto(
        @Size(max = 500) String surface,
        @Size(max = 500) String lighting,
        @Size(max = 500) String dimensions,
        @Size(max = 300) String roofType,
        @Size(max = 30) List<@Size(max = 120) String> amenities,
        @Size(max = 12) List<@Size(max = 180) String> highlights,
        @Size(max = 1500) String venueRules
) {
    public CourtSpecsDto normalized() {
        List<String> cleanAmenities = amenities == null
                ? List.of()
                : amenities.stream()
                        .filter(item -> item != null && !item.isBlank())
                        .map(String::trim)
                        .distinct()
                        .toList();
        List<String> cleanHighlights = highlights == null
                ? List.of()
                : highlights.stream()
                        .filter(item -> item != null && !item.isBlank())
                        .map(String::trim)
                        .distinct()
                        .toList();
        return new CourtSpecsDto(
                trimOrNull(surface),
                trimOrNull(lighting),
                trimOrNull(dimensions),
                trimOrNull(roofType),
                cleanAmenities,
                cleanHighlights,
                trimOrNull(venueRules)
        );
    }

    private static String trimOrNull(String value) {
        if (value == null) return null;
        String trimmed = value.trim();
        return trimmed.isEmpty() ? null : trimmed;
    }
}

