package com.yieldengine.record.discovery;
import java.util.List;
import java.util.UUID;
public record CourtPlayProfileResponse(UUID groupId, String sportCode, long version, boolean configured,
        List<String> formatCodes, List<CourtFormatOption> formats, List<Integer> simultaneousPlayerCounts) {}
