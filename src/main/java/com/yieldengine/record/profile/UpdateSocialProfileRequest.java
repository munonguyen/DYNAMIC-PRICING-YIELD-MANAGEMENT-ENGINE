package com.yieldengine.record.profile;
import jakarta.validation.constraints.*;
import java.time.LocalDate;
import java.util.List;
public record UpdateSocialProfileRequest(
        @NotBlank @Size(max=80) String firstName,
        @NotBlank @Size(max=80) String lastName,
        @Size(max=300) String bio,
        @Size(max=80) String city,
        @Size(max=80) String hometown,
        @Size(max=255) String website,
        @Size(max=8) List<@NotBlank @Pattern(regexp="[A-Z_]{2,30}") String> favoriteSports,
        @Past LocalDate dateOfBirth,
        @Pattern(regexp="MALE|FEMALE|OTHER|PREFER_NOT_TO_SAY") String gender
) { }
