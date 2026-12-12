package com.yieldengine.advisor;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.ai.chat.client.ChatClient;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.MessageType;
import org.springframework.ai.chat.model.ChatModel;
import org.springframework.ai.chat.model.ChatResponse;
import org.springframework.ai.chat.model.Generation;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.openai.OpenAiChatOptions;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;

import static com.yieldengine.advisor.AdvisorContract.*;
import static org.assertj.core.api.Assertions.*;

class AdvisorServiceTest {
    static final String FIRST = "a0000000-0000-0000-0000-000000000001";
    static final String SECOND = "a0000000-0000-0000-0000-000000000002";
    static final String THIRD = "a0000000-0000-0000-0000-000000000003";
    static final String TENANT = "00000000-0000-0000-0000-000000000001";
    static final ObjectMapper JSON = new ObjectMapper().findAndRegisterModules();

    @Test
    void actualSpringAiClientMakesTwoStructuredCallsAndRunsOneBoundedCatalogueTool() {
        List<Prompt> prompts = new ArrayList<>();
        ChatModel stub = prompt -> {
            prompts.add(prompt);
            return reply(prompts.size() == 1
                    ? "{\"sportCode\":\"FOOTBALL\",\"area\":\"thu duc\",\"players\":10,\"maxPriceVnd\":250000}"
                    : "{\"answer\":\"Sân này phù hợp nhóm 10 người. Giá tham khảo theo ca; hãy xem lịch trống thực tế.\","
                    + "\"followUpQuestions\":[\"Bạn muốn chơi ngày nào?\"],\"recommendedGroupIds\":[\"" + FIRST + "\",\"unknown\",\"" + SECOND + "\"]}");
        };
        Advice advice = service(stub).advise(request());
        assertThat(prompts).hasSize(2);
        assertThat(advice.recommendedGroupIds()).containsExactly(FIRST);
        assertThat(advice.followUpQuestions()).containsExactly("Bạn muốn chơi ngày nào?");
        for (Prompt prompt : prompts) {
            assertThat(prompt.getInstructions().get(0).getMessageType()).isEqualTo(MessageType.SYSTEM);
            assertThat(prompt.getInstructions().get(0).getText()).contains("UNTRUSTED DATA", "Never book", "Asia/Ho_Chi_Minh");
            assertThat(prompt.getInstructions().stream().filter(message -> message.getMessageType() == MessageType.SYSTEM)).hasSize(1);
            assertThat(prompt.getOptions()).isInstanceOf(OpenAiChatOptions.class);
            assertThat(((OpenAiChatOptions) prompt.getOptions()).getInternalToolExecutionEnabled()).isFalse();
            assertThat(prompt.getUserMessage().getText()).contains("2026-12-12T19:00+07:00", "Bạn muốn chơi ở đâu?");
        }
        assertThat(prompts.get(0).getUserMessage().getText()).contains("availableSports", "maxPriceVnd");
        assertThat(prompts.get(1).getUserMessage().getText()).contains("matchingCourts", FIRST).doesNotContain(SECOND, THIRD);
        assertThat(((OpenAiChatOptions) prompts.get(0).getOptions()).getMaxCompletionTokens()).isEqualTo(180);
        assertThat(((OpenAiChatOptions) prompts.get(1).getOptions()).getMaxCompletionTokens()).isEqualTo(700);
    }

    @Test
    void unknownSportProducesNoRecommendationsAndAnHonestClarification() {
        int[] calls = {0};
        Advice advice = service(prompt -> reply(++calls[0] == 1
                ? "{\"sportCode\":\"CRICKET\",\"area\":null,\"players\":null,\"maxPriceVnd\":null}"
                : "{\"answer\":\"Chưa có sân cricket trong danh sách hiện tại.\",\"followUpQuestions\":[\"Bạn có muốn đổi bộ môn?\"],\"recommendedGroupIds\":[\"" + FIRST + "\"]}"))
                .advise(request());
        assertThat(calls[0]).isEqualTo(2);
        assertThat(advice.recommendedGroupIds()).isEmpty();
    }

    @Test
    void invalidProviderDataAndProviderFailuresHaveNoRetryOrSecretDisclosure() {
        int[] calls = {0};
        assertThatThrownBy(() -> service(prompt -> { calls[0]++; throw new RuntimeException("provider-private-token"); }).advise(request()))
                .isInstanceOf(AdvisorUnavailableException.class).hasMessage("Advisor temporarily unavailable")
                .hasNoCause();
        assertThat(calls[0]).isEqualTo(1);
        assertThatThrownBy(() -> service(prompt -> reply("not-json")).advise(request()))
                .isInstanceOf(AdvisorUnavailableException.class);
    }

    @Test
    void missingConfigurationDoesNotBuildClientOrCallProvider() {
        AdvisorProperties properties = new AdvisorProperties();
        properties.setEnabled(true);
        assertThat(new AdvisorConfiguration().modelAccess(properties).client()).isNull();
        var service = new AdvisorService(properties, new AdvisorConfiguration.ModelAccess(null), JSON, Clock.systemUTC());
        assertThatThrownBy(() -> service.advise(request())).isInstanceOf(AdvisorUnavailableException.class);
    }

    @Test
    void sanitationEnforcesExactIdsLengthsCountsAndDuplicates() {
        Advice clean = AdvisorService.sanitize(new Advice("a".repeat(2500), List.of("Q1", "Q2", "Q3", "Q4"),
                List.of(FIRST, FIRST, SECOND, " unknown", THIRD)), Set.of(FIRST, SECOND));
        assertThat(clean.answer()).hasSize(2000);
        assertThat(clean.followUpQuestions()).containsExactly("Q1", "Q2", "Q3");
        assertThat(clean.recommendedGroupIds()).containsExactly(FIRST, SECOND);
        assertThat(AdvisorService.sanitize(new Advice("text", null, null), Set.of()).recommendedGroupIds()).isEmpty();
        assertThat(AdvisorService.sanitize(new Advice("\uD83D\uDE00".repeat(1001), null, null), Set.of()).answer()).hasSize(2000);
    }

    @Test
    void blankProviderAnswerFailsClosed() {
        assertThatThrownBy(() -> AdvisorService.sanitize(new Advice("   ", List.of(), List.of()), Set.of()))
                .isInstanceOf(AdvisorUnavailableException.class);
    }

    static Court court(String id, String sport, long minimum, List<Integer> players) {
        return new Court(id, "Court " + id.substring(35), TENANT, "Đại học Thủ Đức", "Thành phố Thủ Đức, TP.HCM",
                sport, sport.equals("FOOTBALL") ? "Bóng đá" : "Cầu lông", minimum + 20000, minimum, minimum + 50000,
                60, "FIXED_SLOT", players);
    }
    static Request request() {
        return new Request("Tôi cần sân bóng đá Thủ Đức cho 10 người, tối đa 250 nghìn/ca.", "vi",
                List.of(new Turn("assistant", "Bạn muốn chơi ở đâu?")),
                List.of(court(FIRST, "FOOTBALL", 200000, List.of(10, 14)),
                        court(SECOND, "FOOTBALL", 300000, List.of(10)),
                        court(THIRD, "BADMINTON", 100000, List.of(2, 4))));
    }
    static ChatResponse reply(String content) { return new ChatResponse(List.of(new Generation(new AssistantMessage(content)))); }
    static AdvisorService service(ChatModel stub) {
        AdvisorProperties properties = new AdvisorProperties(); properties.setEnabled(true);
        return new AdvisorService(properties, new AdvisorConfiguration.ModelAccess(ChatClient.create(stub)), JSON,
                Clock.fixed(Instant.parse("2026-12-12T12:00:00Z"), ZoneOffset.UTC));
    }
}
