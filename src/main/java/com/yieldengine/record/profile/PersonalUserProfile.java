package com.yieldengine.record.profile;

import lombok.Builder;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/** Only returned to the authenticated account owner. */
@Builder
public record PersonalUserProfile(
        UUID id,
        String username,
        String fullName,
        String avatarUrl,
        String coverUrl,
        String bio,
        String city,
        String hometown,
        String website,
        List<String> favoriteSports,
        Instant joinedAt,
        Instant profileUpdatedAt,
        long publishedPostCount,
        String firstName,
        String lastName,
        LocalDate dateOfBirth,
        String gender
) { }
