package com.yieldengine.record.profile;

import com.fasterxml.jackson.annotation.JsonInclude;
import lombok.Builder;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Public allowlist: never expose email, phone, birthday, gender or authentication metadata. */
@Builder
public record PublicUserProfile(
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
        long publishedPostCount,
        @JsonInclude(JsonInclude.Include.NON_DEFAULT) boolean isFollowing
) { }
