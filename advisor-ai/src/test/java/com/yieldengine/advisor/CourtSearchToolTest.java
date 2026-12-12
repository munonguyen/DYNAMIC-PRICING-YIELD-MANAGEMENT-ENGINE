package com.yieldengine.advisor;

import org.junit.jupiter.api.Test;
import org.springframework.ai.support.ToolCallbacks;

import java.util.ArrayList;
import java.util.List;

import static com.yieldengine.advisor.AdvisorContract.*;
import static com.yieldengine.advisor.AdvisorServiceTest.*;
import static org.assertj.core.api.Assertions.*;

class CourtSearchToolTest {
    final CourtSearchTool tool = new CourtSearchTool(request().catalogue());

    @Test void foldsVietnameseAccentsAndCaseForAreaAndSport() {
        assertThat(tool.searchCourts("football", "THỦ ĐỨC", 10, 250000L)).extracting(Court::groupId).containsExactly(FIRST);
        assertThat(tool.searchCourts("FOOTBALL", "đại học", null, null)).hasSize(2);
    }
    @Test void enforcesSportPlayerBudgetAndUnknownCannotMatch() {
        assertThat(tool.searchCourts("FOOTBALL", null, 2, null)).isEmpty();
        assertThat(tool.searchCourts("TENNIS", null, null, null)).isEmpty();
        assertThat(tool.searchCourts(null, null, null, 0L)).isEmpty();
        assertThat(tool.searchCourts(null, null, -1, null)).isEmpty();
        assertThat(tool.searchCourts(null, null, null, -1L)).isEmpty();
        CourtSearchTool unknown = new CourtSearchTool(List.of(court(FIRST, "FOOTBALL", 100000, List.of())));
        assertThat(unknown.searchCourts(null, null, 10, null)).isEmpty();
    }
    @Test void annotatedCallbackProducesSameReadOnlyCatalogueResults() {
        var callback = ToolCallbacks.from(tool)[0];
        assertThat(callback.getToolDefinition().name()).isEqualTo("searchCourts");
        assertThat(callback.getToolDefinition().inputSchema()).contains("sportCode", "players", "maxPriceVnd");
        String result = callback.call("{\"sportCode\":\"FOOTBALL\",\"area\":\"thu duc\",\"players\":10,\"maxPriceVnd\":200000}");
        assertThat(result).contains(FIRST).doesNotContain(SECOND, THIRD);
    }
    @Test void catalogueSnapshotIsImmutableAndResultsAreCappedAtFour() {
        List<Court> source = new ArrayList<>(request().catalogue());
        for (int i = 4; i < 10; i++) source.add(court("a0000000-0000-0000-0000-00000000000" + i, "FOOTBALL", 150000, List.of(10)));
        CourtSearchTool snapshot = new CourtSearchTool(source);
        source.clear();
        assertThat(snapshot.searchCourts(null, null, null, null)).hasSize(4);
    }
}
