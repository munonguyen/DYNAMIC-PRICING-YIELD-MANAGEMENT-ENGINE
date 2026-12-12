package com.yieldengine.advisor;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import com.yieldengine.exception.AppException;
import com.yieldengine.exception.ErrorCode;
import com.yieldengine.exception.GlobalExceptionHandler;
import com.yieldengine.record.discovery.CourtDiscoverySearchResponse;
import com.yieldengine.record.discovery.CourtPlayProfileResponse;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.AuthContext;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.security.SessionAuthenticationFilter;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.service.CourtDiscoveryService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** No provider, credential, production service or database is used: the model boundary is loopback HTTP. */
class CourtAdvisorServiceTest {
    private static final String INTERNAL_SECRET = "advisor-fixture-internal-token-32-characters";
    private static final String SESSION_TOKEN = "advisor-user-session-never-forward-this";
    private static final UUID USER = UUID.fromString("a1111111-1111-4111-8111-111111111111");
    private static final UUID GROUP_A = UUID.fromString("a2222222-2222-4222-8222-222222222222");
    private static final UUID GROUP_B = UUID.fromString("a3333333-3333-4333-8333-333333333333");
    private static final UUID TENANT = UUID.fromString("a4444444-4444-4444-8444-444444444444");

    private final ObjectMapper json = new ObjectMapper().findAndRegisterModules();
    private final BlockingQueue<Delivery> deliveries = new LinkedBlockingQueue<>();
    private final AtomicReference<Responder> responder = new AtomicReference<>();
    private HttpServer sidecar;
    private ExecutorService workers;
    private CourtDiscoveryService discovery;
    private CourtAdvisorService service;

    @BeforeEach
    void setup() throws Exception {
        workers = Executors.newCachedThreadPool(task -> {
            Thread thread = new Thread(task, "advisor-fixture");
            thread.setDaemon(true);
            return thread;
        });
        sidecar = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        sidecar.setExecutor(workers);
        sidecar.createContext("/internal/advise", exchange -> {
            try {
                String raw = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                deliveries.add(new Delivery(exchange.getRequestMethod(), exchange.getRequestURI().getPath(),
                        exchange.getRequestHeaders().getFirst("Authorization"), json.readTree(raw), raw));
                responder.get().respond(exchange);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
            } finally {
                exchange.close();
            }
        });
        sidecar.start();
        responder.set(exchange -> respond(exchange, 200, advice("Sân phù hợp với nhóm của bạn.", GROUP_A.toString())));
        discovery = mock(CourtDiscoveryService.class);
        when(discovery.search(eq(""), eq("ALL"), isNull(), isNull(), isNull(), isNull(), eq(100), eq(0)))
                .thenReturn(new CourtDiscoverySearchResponse("POSTGRESQL_DB", 1, 2, List.of(courtA(), courtB())));
        service = newService(true, 3);
        authenticate(USER, SESSION_TOKEN, "USER");
    }

    @AfterEach
    void teardown() {
        AuthContext.clear();
        if (sidecar != null) sidecar.stop(0);
        if (workers != null) workers.shutdownNow();
    }

    @Test
    void disabledAdvisorDoesNotReadCatalogueOrContactSidecar() {
        CourtAdvisorService disabled = newService(false, 3);
        assertFalse(disabled.enabled());
        assertError(ErrorCode.ADVISOR_UNAVAILABLE, () -> disabled.chat(request("Tư vấn sân")));
        verifyNoInteractions(discovery);
        assertTrue(deliveries.isEmpty());
    }

    @Test
    void requiresAuthenticatedPlatformUserAndActualSessionToken() {
        AuthContext.clear();
        assertError(ErrorCode.AUTH_SESSION_REQUIRED, () -> service.chat(request("Tư vấn sân")));
        for (String role : List.of("STAFF", "MANAGER", "ADMIN", "ACCOUNTANT", "MODERATOR")) {
            authenticate(USER, SESSION_TOKEN, role);
            assertError(ErrorCode.AUTH_FORBIDDEN_PLATFORM, () -> service.chat(request("Tư vấn sân")));
        }
        AuthContext.set(principal(USER, "USER"), null);
        assertError(ErrorCode.AUTH_SESSION_REQUIRED, () -> service.chat(request("Tư vấn sân")));
        verifyNoInteractions(discovery);
        assertTrue(deliveries.isEmpty());
    }

    @Test
    void userEntitlementRemainsValidWhenAccountAlsoHasTenantStaffRole() {
        Instant now = Instant.now();
        AuthContext.set(new SessionPrincipal(USER, "advisor-fixture", List.of(
                new RoleGrant("USER", "PLATFORM", null), new RoleGrant("STAFF", "TENANT", TENANT)),
                now, now.plusSeconds(3600)), SESSION_TOKEN);
        assertNotNull(service.chat(request("Tôi muốn chơi cùng bạn bè")).conversationId());
    }

    @Test
    void recommendedCourtsAreDeduplicatedAllowlistedAndMappedFromCurrentPublicCatalogue() throws Exception {
        responder.set(exchange -> respond(exchange, 200, advice("Gợi ý đã đối chiếu danh mục.",
                GROUP_B.toString(), UUID.randomUUID().toString(), GROUP_A.toString(), GROUP_B.toString())));
        CourtAdvisorService.Reply reply = service.chat(request("Nhóm bốn người muốn chơi dưới 250000 đồng"));
        assertNotNull(reply.conversationId());
        assertNotNull(reply.generatedAt());
        assertFalse(reply.availabilityChecked());
        assertEquals(List.of(GROUP_B, GROUP_A), reply.courts().stream().map(CourtAdvisorService.Court::groupId).toList());
        CourtAdvisorService.Court first = reply.courts().get(0);
        assertEquals("Badminton Hall", first.groupName());
        assertEquals("Public Fixture Venue", first.venueName());
        assertEquals("12 Public Street", first.venueAddress());
        assertEquals("BADMINTON", first.sportCode());
        assertEquals(180000, first.basePrice());
        assertEquals(150000, first.minPrice());
        assertEquals(240000, first.maxPrice());
        assertEquals(60, first.slotMinutes());
        assertEquals("FIXED_SLOT", first.rentalMode());
        assertEquals(List.of(2, 4), first.playerCounts());
        assertEquals(List.of(), reply.courts().get(1).playerCounts(), "Unknown profile must stay unknown");
        assertEquals(2, takeDelivery().body().path("catalogue").size());
    }

    @Test
    void sidecarReceivesOnlyCurrentMessageBoundedHistoryAndPublicCatalogue() throws Exception {
        service.chat(request("  Tôi cần sân cầu lông  "));
        Delivery delivery = takeDelivery();
        assertEquals("POST", delivery.method());
        assertEquals("/internal/advise", delivery.path());
        assertEquals("Bearer " + INTERNAL_SECRET, delivery.authorization());
        assertEquals("Tôi cần sân cầu lông", delivery.body().path("message").asText());
        assertEquals("vi", delivery.body().path("language").asText());
        assertTrue(delivery.body().path("history").isEmpty());
        assertEquals(java.util.Set.of("message", "language", "history", "catalogue"),
                json.convertValue(delivery.body(), java.util.Map.class).keySet());
        assertFalse(delivery.rawBody().contains(SESSION_TOKEN));
        assertFalse(delivery.rawBody().contains(USER.toString()));
        assertFalse(delivery.rawBody().contains("password"));
        assertFalse(delivery.rawBody().contains("staffMessages"));
    }

    @Test
    void contextHintIsTrustedOnlyWhenPresentInCurrentPublicCatalogue() throws Exception {
        CourtAdvisorService.Reply first = service.chat(new CourtAdvisorService.Request("Cho tôi gợi ý", null, "vi", GROUP_A));
        assertEquals("Cho tôi gợi ý\n[Current public court context: " + GROUP_A + "]", takeDelivery().body().path("message").asText());
        service.chat(new CourtAdvisorService.Request("Gợi ý tiếp", first.conversationId(), "vi", UUID.randomUUID()));
        assertEquals("Gợi ý tiếp", takeDelivery().body().path("message").asText());
    }

    @Test
    void emptyPublicCatalogueNeverReturnsModelInventedCourts() {
        when(discovery.search(eq(""), eq("ALL"), isNull(), isNull(), isNull(), isNull(), eq(100), eq(0)))
                .thenReturn(new CourtDiscoverySearchResponse("POSTGRESQL_DB", 1, 0, List.of()));
        assertTrue(service.chat(request("Có sân nào không?")).courts().isEmpty());
    }

    @Test
    void conversationHistoryBelongsToExactUserAndSessionAndIsBoundedToTwelveTurns() throws Exception {
        CourtAdvisorService.Reply first = service.chat(request("Tôi cần sân cho bốn người"));
        takeDelivery();
        CourtAdvisorService.Reply second = service.chat(new CourtAdvisorService.Request("Ngân sách 200000 đồng", first.conversationId(), "vi", null));
        assertEquals(first.conversationId(), second.conversationId());
        JsonNode history = takeDelivery().body().path("history");
        assertEquals(2, history.size());
        assertEquals("user", history.get(0).path("role").asText());
        assertEquals("Tôi cần sân cho bốn người", history.get(0).path("content").asText());
        assertEquals("assistant", history.get(1).path("role").asText());
        for (int i = 3; i <= 8; i++) {
            service.chat(new CourtAdvisorService.Request("Lượt " + i, first.conversationId(), "vi", null));
            history = takeDelivery().body().path("history");
        }
        assertEquals(12, history.size());
        assertEquals("Ngân sách 200000 đồng", history.get(0).path("content").asText());

        authenticate(USER, "different-session-same-user", "USER");
        assertError(ErrorCode.RESOURCE_NOT_FOUND, () -> service.chat(new CourtAdvisorService.Request("Tiếp tục", first.conversationId(), "vi", null)));
        authenticate(UUID.randomUUID(), SESSION_TOKEN, "USER");
        assertError(ErrorCode.RESOURCE_NOT_FOUND, () -> service.chat(new CourtAdvisorService.Request("Tiếp tục", first.conversationId(), "vi", null)));
        authenticate(USER, SESSION_TOKEN, "USER");
        assertError(ErrorCode.RESOURCE_NOT_FOUND, () -> service.chat(new CourtAdvisorService.Request("Tiếp tục", UUID.randomUUID(), "vi", null)));
        assertTrue(deliveries.isEmpty());
        verify(discovery, times(8)).search(eq(""), eq("ALL"), isNull(), isNull(), isNull(), isNull(), eq(100), eq(0));
    }

    @Test
    void nullConversationStartsFreshHistoryWithoutResettingRateBudget() throws Exception {
        UUID previous = null;
        for (int i = 1; i <= 20; i++) {
            CourtAdvisorService.Reply reply = service.chat(request("Cuộc tư vấn mới " + i));
            assertNotNull(reply.conversationId());
            assertNotEquals(previous, reply.conversationId());
            assertTrue(takeDelivery().body().path("history").isEmpty());
            previous = reply.conversationId();
        }
        assertError(ErrorCode.ADVISOR_RATE_LIMITED, () -> service.chat(request("Lượt thứ 21")));
        assertTrue(deliveries.isEmpty());
        verify(discovery, times(20)).search(eq(""), eq("ALL"), isNull(), isNull(), isNull(), isNull(), eq(100), eq(0));
    }

    @ParameterizedTest(name = "Rejected request: {0}")
    @ValueSource(strings = {"null-request", "null-message", "blank", "too-long", "null-language", "unsupported-language"})
    void invalidRequestsNeverReadCatalogueOrContactSidecar(String scenario) {
        CourtAdvisorService.Request request = switch (scenario) {
            case "null-request" -> null;
            case "null-message" -> request(null);
            case "blank" -> request(" \n\t ");
            case "too-long" -> request("x".repeat(2001));
            case "null-language" -> new CourtAdvisorService.Request("Hello", null, null, null);
            default -> new CourtAdvisorService.Request("Hello", null, "fr", null);
        };
        assertError(ErrorCode.INVALID_ARGUMENT, () -> service.chat(request));
        verifyNoInteractions(discovery);
        assertTrue(deliveries.isEmpty());
    }

    @ParameterizedTest(name = "Rejected model reply: {0}")
    @ValueSource(strings = {"malformed", "blank-answer", "missing-answer", "long-answer", "missing-followups",
            "too-many-followups", "blank-followup", "long-followup", "missing-court-ids", "too-many-court-ids", "oversized-body"})
    void invalidModelReplyDoesNotAppendFailedTurnAndReleasesTheUser(String scenario) throws Exception {
        CourtAdvisorService.Reply established = service.chat(request("Lượt thành công trước lỗi"));
        takeDelivery();
        responder.set(exchange -> respond(exchange, 200, malformedAdvice(scenario)));
        assertError(ErrorCode.ADVISOR_UNAVAILABLE, () -> service.chat(new CourtAdvisorService.Request(
                "Lượt lỗi không được ghi nhớ", established.conversationId(), "vi", null)));
        takeDelivery();
        responder.set(exchange -> respond(exchange, 200, advice("Đã phục hồi", GROUP_A.toString())));
        service.chat(new CourtAdvisorService.Request("Thử lại sau lỗi", established.conversationId(), "vi", null));
        JsonNode history = takeDelivery().body().path("history");
        assertEquals(2, history.size());
        assertEquals("Lượt thành công trước lỗi", history.get(0).path("content").asText());
        assertFalse(history.toString().contains("Lượt lỗi không được ghi nhớ"));
    }

    @Test
    void rejectedSidecarHttpStatusLeavesHistoryUntouchedAndPermitUsable() throws Exception {
        CourtAdvisorService.Reply established = service.chat(request("Thành công đầu tiên"));
        takeDelivery();
        responder.set(exchange -> respond(exchange, 503, "unavailable"));
        assertError(ErrorCode.ADVISOR_UNAVAILABLE, () -> service.chat(new CourtAdvisorService.Request(
                "Không lưu yêu cầu này", established.conversationId(), "en", null)));
        takeDelivery();
        responder.set(exchange -> respond(exchange, 200, advice("Recovered", GROUP_B.toString())));
        service.chat(new CourtAdvisorService.Request("Try again", established.conversationId(), "en", null));
        Delivery recovered = takeDelivery();
        assertEquals("en", recovered.body().path("language").asText());
        assertEquals(2, recovered.body().path("history").size());
        assertFalse(recovered.rawBody().contains("Không lưu yêu cầu này"));
    }

    @Test
    void timeoutBeforeHeadersDoesNotAppendAndSubsequentCallCanResume() throws Exception {
        service = newService(true, 1);
        CourtAdvisorService.Reply established = service.chat(request("Giữ lịch sử thành công"));
        takeDelivery();
        CountDownLatch release = new CountDownLatch(1);
        responder.set(exchange -> { release.await(5, TimeUnit.SECONDS); respond(exchange, 200, advice("Late", GROUP_A.toString())); });
        try {
            assertError(ErrorCode.ADVISOR_UNAVAILABLE, () -> service.chat(new CourtAdvisorService.Request(
                    "Yêu cầu bị timeout", established.conversationId(), "vi", null)));
            takeDelivery();
        } finally {
            release.countDown();
        }
        responder.set(exchange -> respond(exchange, 200, advice("Recovered", GROUP_A.toString())));
        service.chat(new CourtAdvisorService.Request("Phục hồi", established.conversationId(), "vi", null));
        assertEquals(2, takeDelivery().body().path("history").size());
    }

    @Test
    void bodyStallAfterSuccessfulHeadersStillHonoursTotalTimeout() throws Exception {
        service = newService(true, 1);
        CountDownLatch headersSent = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        responder.set(exchange -> {
            exchange.sendResponseHeaders(200, 0);
            exchange.getResponseBody().flush();
            headersSent.countDown();
            release.await(5, TimeUnit.SECONDS);
            exchange.getResponseBody().write(advice("Late body", GROUP_A.toString()).getBytes(StandardCharsets.UTF_8));
        });
        Future<CourtAdvisorService.Reply> pending = workers.submit(() -> {
            authenticate(USER, SESSION_TOKEN, "USER");
            try { return service.chat(request("Body timeout")); } finally { AuthContext.clear(); }
        });
        try {
            assertTrue(headersSent.await(2, TimeUnit.SECONDS));
            ExecutionException error = assertThrows(ExecutionException.class, () -> pending.get(3, TimeUnit.SECONDS));
            assertInstanceOf(AppException.class, error.getCause());
            assertEquals(ErrorCode.ADVISOR_UNAVAILABLE, ((AppException) error.getCause()).getError());
        } finally {
            release.countDown();
            pending.cancel(true);
        }
    }

    @Test
    void onlyOneRequestPerUserSessionCanRunAtOnceAndPermitIsReleasedAfterCompletion() throws Exception {
        service = newService(true, 10);
        CountDownLatch entered = new CountDownLatch(1), release = new CountDownLatch(1);
        responder.set(exchange -> {
            entered.countDown();
            release.await(5, TimeUnit.SECONDS);
            respond(exchange, 200, advice("First complete", GROUP_A.toString()));
        });
        Future<CourtAdvisorService.Reply> pending = workers.submit(() -> {
            authenticate(USER, SESSION_TOKEN, "USER");
            try { return service.chat(request("First concurrent call")); } finally { AuthContext.clear(); }
        });
        try {
            assertTrue(entered.await(2, TimeUnit.SECONDS));
            assertError(ErrorCode.ADVISOR_RATE_LIMITED, () -> service.chat(request("Second concurrent call")));
        } finally {
            release.countDown();
        }
        CourtAdvisorService.Reply first = pending.get(3, TimeUnit.SECONDS);
        takeDelivery();
        responder.set(exchange -> respond(exchange, 200, advice("Next complete", GROUP_A.toString())));
        assertEquals(first.conversationId(), service.chat(new CourtAdvisorService.Request(
                "Follow-up after completion", first.conversationId(), "vi", null)).conversationId());
        assertEquals(2, takeDelivery().body().path("history").size());
    }

    @Test
    void atMostFourUsersCallSidecarAtOnceAndCompletionRestoresGlobalCapacity() throws Exception {
        service = newService(true, 10);
        CountDownLatch entered = new CountDownLatch(4), release = new CountDownLatch(1);
        responder.set(exchange -> {
            entered.countDown();
            release.await(5, TimeUnit.SECONDS);
            respond(exchange, 200, advice("Complete", GROUP_A.toString()));
        });
        List<Future<CourtAdvisorService.Reply>> pending = new ArrayList<>();
        try {
            for (int i = 0; i < 4; i++) {
                UUID actorId = UUID.randomUUID();
                pending.add(workers.submit(() -> {
                    authenticate(actorId, "session-" + actorId, "USER");
                    try { return service.chat(request("Concurrent user")); } finally { AuthContext.clear(); }
                }));
            }
            assertTrue(entered.await(3, TimeUnit.SECONDS), "Four admitted requests must reach the sidecar");
            authenticate(USER, SESSION_TOKEN, "USER");
            assertError(ErrorCode.ADVISOR_RATE_LIMITED, () -> service.chat(request("Fifth concurrent user")));
        } finally {
            release.countDown();
        }
        for (Future<CourtAdvisorService.Reply> result : pending) assertNotNull(result.get(3, TimeUnit.SECONDS));
        for (int i = 0; i < 4; i++) takeDelivery();
        responder.set(exchange -> respond(exchange, 200, advice("Capacity restored", GROUP_A.toString())));
        assertNotNull(service.chat(request("Fifth user after completion")));
        takeDelivery();
    }

    @Test
    void controllerConfigIsPublicMinimalAndDisabledPostKeepsTyped503Contract() throws Exception {
        CourtAdvisorService disabled = newService(false, 1);
        MockMvc mvc = controller(disabled);
        mvc.perform(get("/api/v1/advisor/config"))
                .andExpect(status().isOk()).andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(content().json("{\"enabled\":false}", true));
        mvc.perform(post("/api/v1/advisor/chat").header("Authorization", "Bearer " + SESSION_TOKEN)
                .contentType(MediaType.APPLICATION_JSON).content("{\"message\":\"Advice\",\"language\":\"en\"}"))
                .andExpect(status().isServiceUnavailable()).andExpect(jsonPath("$.code").value("ADVISOR_UNAVAILABLE"));
        verifyNoInteractions(discovery);
        assertTrue(deliveries.isEmpty());
    }

    @Test
    void controllerRejectsMalformedUuidsAndOversizedOrInvalidRequestsBeforeSidecar() throws Exception {
        MockMvc mvc = controller(service);
        for (String payload : List.of(
                "{\"message\":\"Hello\",\"language\":\"en\",\"conversationId\":\"not-a-uuid\"}",
                "{\"message\":\"Hello\",\"language\":\"en\",\"contextGroupId\":\"not-a-uuid\"}",
                "{\"message\":\"\",\"language\":\"en\"}",
                "{\"message\":\"Hello\",\"language\":\"de\"}",
                json.writeValueAsString(java.util.Map.of("message", "x".repeat(2001), "language", "en")))) {
            mvc.perform(post("/api/v1/advisor/chat").header("Authorization", "Bearer " + SESSION_TOKEN)
                    .contentType(MediaType.APPLICATION_JSON).content(payload)).andExpect(status().isBadRequest());
        }
        mvc.perform(post("/api/v1/advisor/chat").contentType(MediaType.APPLICATION_JSON)
                .content("{\"message\":\"Advice\",\"language\":\"en\"}"))
                .andExpect(status().isUnauthorized());
        verifyNoInteractions(discovery);
        assertTrue(deliveries.isEmpty());
    }

    @Test
    void propertiesDefaultToDisabledAndNeverExposeInternalSecretInToString() {
        AdvisorProperties defaults = new AdvisorProperties(false, null, null, null);
        assertFalse(defaults.enabled());
        assertEquals("http://127.0.0.1:8091", defaults.baseUrl());
        assertEquals(25, defaults.timeoutSeconds());
        assertThrows(IllegalArgumentException.class, () -> new AdvisorProperties(true, "http://127.0.0.1:8091", "short", 1));
        assertThrows(IllegalArgumentException.class, () -> new AdvisorProperties(true, "http://untrusted.example.test", INTERNAL_SECRET, 1));
        assertThrows(IllegalArgumentException.class, () -> new AdvisorProperties(true, "https://user:pass@example.test", INTERNAL_SECRET, 1));
        assertFalse(new AdvisorProperties(true, baseUrl(), INTERNAL_SECRET, 1).toString().contains(INTERNAL_SECRET));
    }

    private MockMvc controller(CourtAdvisorService target) {
        SessionStorePort sessions = mock(SessionStorePort.class);
        when(sessions.findSession(anyString())).thenAnswer(call -> SESSION_TOKEN.equals(call.getArgument(0))
                ? Optional.of(principal(USER, "USER")) : Optional.empty());
        AuthContext.clear();
        return MockMvcBuilders.standaloneSetup(new AdvisorController(target))
                .setControllerAdvice(new GlobalExceptionHandler())
                .addFilters(new SessionAuthenticationFilter(sessions)).build();
    }

    private CourtAdvisorService newService(boolean enabled, int timeoutSeconds) {
        return new CourtAdvisorService(new AdvisorProperties(enabled, baseUrl(), INTERNAL_SECRET, timeoutSeconds),
                discovery, new RbacGuard(), json);
    }

    private String baseUrl() { return "http://127.0.0.1:" + sidecar.getAddress().getPort(); }

    private CourtAdvisorService.Request request(String message) {
        return new CourtAdvisorService.Request(message, null, "vi", null);
    }

    private SessionPrincipal principal(UUID id, String role) {
        Instant now = Instant.now();
        return new SessionPrincipal(id, "advisor-fixture", List.of(new RoleGrant(role, "PLATFORM", null)), now, now.plusSeconds(3600));
    }

    private void authenticate(UUID userId, String token, String role) {
        AuthContext.set(principal(userId, role), token);
    }

    private Delivery takeDelivery() throws InterruptedException {
        Delivery delivery = deliveries.poll(3, TimeUnit.SECONDS);
        assertNotNull(delivery, "Expected loopback sidecar request");
        return delivery;
    }

    private void assertError(ErrorCode code, org.junit.jupiter.api.function.Executable action) {
        assertEquals(code, assertThrows(AppException.class, action).getError());
    }

    private CourtDiscoverySearchResponse.Hit courtA() {
        return new CourtDiscoverySearchResponse.Hit(GROUP_A, "PA", "Pickleball Court", TENANT,
                "Public Fixture Venue", "12 Public Street", "PICKLEBALL", "Pickleball", 220000,
                180000, 300000, (short) 30, 60, 1.0, "FIXED_SLOT", null);
    }

    private CourtDiscoverySearchResponse.Hit courtB() {
        CourtPlayProfileResponse profile = new CourtPlayProfileResponse(GROUP_B, "BADMINTON", 1,
                true, List.of("BADMINTON_SINGLES", "BADMINTON_DOUBLES"), List.of(), List.of(2, 4));
        return new CourtDiscoverySearchResponse.Hit(GROUP_B, "BA", "Badminton Hall", TENANT,
                "Public Fixture Venue", "12 Public Street", "BADMINTON", "Badminton", 180000,
                150000, 240000, (short) 30, 60, 1.0, "FIXED_SLOT", profile);
    }

    private String advice(String answer, String... ids) throws IOException {
        return json.writeValueAsString(new CourtAdvisorService.SidecarReply(answer, List.of("Bạn muốn chơi khi nào?"), List.of(ids)));
    }

    private String malformedAdvice(String scenario) throws IOException {
        if ("malformed".equals(scenario)) return "{not-json";
        if ("oversized-body".equals(scenario)) return "x".repeat(20000);
        ObjectNode reply = (ObjectNode) json.readTree(advice("Advice", GROUP_A.toString()));
        switch (scenario) {
            case "blank-answer" -> reply.put("answer", "   ");
            case "missing-answer" -> reply.remove("answer");
            case "long-answer" -> reply.put("answer", "x".repeat(2001));
            case "missing-followups" -> reply.remove("followUpQuestions");
            case "too-many-followups" -> { var values = reply.putArray("followUpQuestions"); for (int i = 0; i < 4; i++) values.add("Question " + i); }
            case "blank-followup" -> reply.putArray("followUpQuestions").add("   ");
            case "long-followup" -> reply.putArray("followUpQuestions").add("x".repeat(301));
            case "missing-court-ids" -> reply.remove("recommendedGroupIds");
            case "too-many-court-ids" -> { var values = reply.putArray("recommendedGroupIds"); for (int i = 0; i < 11; i++) values.add(GROUP_A.toString()); }
            default -> throw new AssertionError(scenario);
        }
        return json.writeValueAsString(reply);
    }

    private static void respond(HttpExchange exchange, int status, String body) throws IOException {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        exchange.getResponseBody().write(bytes);
    }

    private record Delivery(String method, String path, String authorization, JsonNode body, String rawBody) {}
    @FunctionalInterface private interface Responder { void respond(HttpExchange exchange) throws IOException, InterruptedException; }
}
