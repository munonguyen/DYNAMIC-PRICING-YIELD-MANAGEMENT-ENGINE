package com.yieldengine.record.discovery;
import java.util.List;
public record CourtFormatOption(String code, String sportCode, String labelVi, String labelEn,
        int playersPerSide, int simultaneousPlayers, String sourceUrl, List<String> aliases) {}
