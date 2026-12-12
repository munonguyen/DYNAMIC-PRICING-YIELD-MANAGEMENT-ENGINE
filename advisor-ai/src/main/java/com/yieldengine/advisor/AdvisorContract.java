package com.yieldengine.advisor;

import jakarta.validation.Valid;
import jakarta.validation.constraints.*;

import java.util.List;

public final class AdvisorContract {
    private AdvisorContract() {}

    public record Request(
            @NotBlank @Size(max = 2000) String message,
            @NotNull @Pattern(regexp = "vi|en") String language,
            @NotNull @Size(max = 12) List<@NotNull @Valid Turn> history,
            @NotNull @Size(max = 100) List<@NotNull @Valid Court> catalogue) {}

    public record Turn(@NotNull @Pattern(regexp = "user|assistant") String role,
                       @NotBlank @Size(max = 2000) String content) {}

    public record Court(
            @NotNull @Pattern(regexp = UUID_PATTERN) String groupId,
            @NotBlank @Size(max = 160) String groupName,
            @NotNull @Pattern(regexp = UUID_PATTERN) String tenantId,
            @NotBlank @Size(max = 160) String venueName,
            @NotNull @Size(max = 500) String venueAddress,
            @NotBlank @Size(max = 60) String sportCode,
            @NotBlank @Size(max = 100) String sportName,
            @NotNull @Min(0) @Max(1000000000000L) Long basePrice,
            @NotNull @Min(0) @Max(1000000000000L) Long minPrice,
            @NotNull @Min(0) @Max(1000000000000L) Long maxPrice,
            @NotNull @Min(1) @Max(1440) Integer slotMinutes,
            @NotNull @Pattern(regexp = "FIXED_SLOT|METERED") String rentalMode,
            @NotNull @Size(max = 50) List<@NotNull @Min(1) @Max(1000) Integer> playerCounts) {}

    public record SearchCriteria(String sportCode, String area, Integer players, Long maxPriceVnd) {}
    public record Advice(String answer, List<String> followUpQuestions, List<String> recommendedGroupIds) {}

    private static final String UUID_PATTERN = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";
}
