package com.yieldengine.record.discovery;
import jakarta.validation.constraints.*;
import java.util.List;
public record CourtPlayProfileRequest(@NotNull @Size(max=8) List<@NotBlank @Size(max=40) String> formatCodes,
        @NotNull @Min(0) Long expectedVersion) {}
