package com.yieldengine.advisor;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.exception.*;
import com.yieldengine.record.discovery.CourtDiscoverySearchResponse.Hit;
import com.yieldengine.security.AuthContext;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.service.CourtDiscoveryService;
import com.yieldengine.utils.CryptoHashUtils;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import org.springframework.stereotype.Service;

import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.Semaphore;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Flow;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.nio.ByteBuffer;
import java.io.ByteArrayOutputStream;

/** Optional AI gateway: public catalogue only, isolated session history, no booking/payment tools. */
@Service
public class CourtAdvisorService {
    private static final int MAX_SESSIONS = 2000;
    private final AdvisorProperties properties;
    private final CourtDiscoveryService discovery;
    private final RbacGuard guard;
    private final ObjectMapper json;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NEVER).build();
    private final Map<String, SessionState> sessions = new HashMap<>();
    private final Semaphore global = new Semaphore(4);

    public CourtAdvisorService(AdvisorProperties properties, CourtDiscoveryService discovery, RbacGuard guard, ObjectMapper json) {
        this.properties = properties; this.discovery = discovery; this.guard = guard; this.json = json;
    }

    public boolean enabled() { return properties.enabled(); }

    public Reply chat(Request request) {
        var actor = guard.requirePlatformRole("USER");
        if (!enabled()) throw unavailable();
        if (request == null || request.message() == null || request.message().isBlank()
                || request.message().length() > 2000 || !Set.of("vi", "en").contains(Objects.toString(request.language(), ""))) {
            throw new AppException(ErrorCode.INVALID_ARGUMENT);
        }
        String token = AuthContext.currentToken().orElseThrow(() -> new UnauthorizedException(ErrorCode.AUTH_SESSION_REQUIRED));
        String ownerKey = actor.userId() + ":" + CryptoHashUtils.sha256Hex(token);
        SessionState state;
        long now = System.currentTimeMillis();
        synchronized (sessions) {
            sessions.entrySet().removeIf(e -> !e.getValue().busy && now - e.getValue().lastAccess > 3600000);
            state = sessions.get(ownerKey);
            if (request.conversationId() != null && (state == null || !request.conversationId().equals(state.id))) {
                throw new ResourceNotFoundException("Không tìm thấy hội thoại tư vấn / Advice conversation not found.");
            }
            if (state == null) {
                if (sessions.size() >= MAX_SESSIONS) throw unavailable();
                state = new SessionState(); sessions.put(ownerKey, state);
            }
            if (state.busy) throw limited();
            if (now - state.windowStart >= 600000) { state.windowStart = now; state.requests = 0; }
            if (state.requests >= 20 || !global.tryAcquire()) throw limited();
            state.requests++;
            state.busy = true;
            state.lastAccess = now;
            if (request.conversationId() == null) { state.id = UUID.randomUUID(); state.history.clear(); }
        }
        try {
            List<Court> catalogue = discovery.search("", "ALL", null, null, null, null, 100, 0)
                    .hits().stream().map(Court::from).toList();
            // A client-supplied context is a hint only if it exists in the current public catalogue.
            var context = catalogue.stream().filter(c -> c.groupId().equals(request.contextGroupId())).findFirst();
            String message = request.message().strip();
            String modelMessage = context.map(c -> message + "\n[Current public court context: " + c.groupId() + "]").orElse(message);
            var payload = new SidecarRequest(modelMessage, request.language(), List.copyOf(state.history), catalogue);
            SidecarReply advice = exchange(payload);
            if (advice.answer() == null || advice.answer().isBlank() || advice.answer().length() > 2000
                    || advice.followUpQuestions() == null || advice.followUpQuestions().size() > 3
                    || advice.followUpQuestions().stream().anyMatch(q -> q == null || q.isBlank() || q.length() > 300)
                    || advice.recommendedGroupIds() == null || advice.recommendedGroupIds().size() > 10) throw unavailable();
            Map<String, Court> byId = new LinkedHashMap<>();
            catalogue.forEach(c -> byId.put(c.groupId().toString(), c));
            var courts = advice.recommendedGroupIds().stream().filter(Objects::nonNull).distinct()
                    .map(byId::get).filter(Objects::nonNull).limit(4).toList();
            state.history.add(new Turn("user", message));
            state.history.add(new Turn("assistant", advice.answer()));
            if (state.history.size() > 12) state.history.subList(0, state.history.size() - 12).clear();
            return new Reply(state.id, advice.answer(), advice.followUpQuestions(), courts, false, Instant.now());
        } finally {
            synchronized (sessions) { state.busy = false; state.lastAccess = System.currentTimeMillis(); }
            global.release();
        }
    }

    private SidecarReply exchange(SidecarRequest payload) {
        try {
            HttpRequest request = HttpRequest.newBuilder(URI.create(properties.baseUrl().replaceAll("/+$", "") + "/internal/advise"))
                    .timeout(Duration.ofSeconds(properties.timeoutSeconds()))
                    .header("Content-Type", "application/json")
                    .header("Authorization", "Bearer " + properties.internalToken())
                    .POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(payload))).build();
            var pending = http.sendAsync(request, info -> new BoundedBodySubscriber());
            HttpResponse<byte[]> response;
            try {
                // HttpRequest.timeout does not reliably bound a custom body subscriber after headers arrive.
                // Bound the full exchange, including the body, and cancel the request when it stalls.
                response = pending.get(properties.timeoutSeconds(), TimeUnit.SECONDS);
            } catch (TimeoutException ex) {
                pending.cancel(true);
                throw unavailable();
            }
            if (response.statusCode() != 200) throw unavailable();
            return json.readValue(response.body(), SidecarReply.class);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt(); throw unavailable();
        } catch (IOException | IllegalArgumentException | ExecutionException ex) { throw unavailable(); }
    }

    private static AppException unavailable() { return new AppException(ErrorCode.ADVISOR_UNAVAILABLE); }
    private static AppException limited() { return new AppException(ErrorCode.ADVISOR_RATE_LIMITED); }
    private static final class BoundedBodySubscriber implements HttpResponse.BodySubscriber<byte[]> {
        private final CompletableFuture<byte[]> result = new CompletableFuture<>();
        private final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        private Flow.Subscription subscription;
        @Override public CompletionStage<byte[]> getBody() { return result; }
        @Override public void onSubscribe(Flow.Subscription subscription) { this.subscription = subscription; subscription.request(1); }
        @Override public void onNext(List<ByteBuffer> buffers) {
            for (ByteBuffer buffer : buffers) {
                if (bytes.size() + buffer.remaining() > 16384) {
                    subscription.cancel(); result.completeExceptionally(new IOException("Advisor response exceeds bound")); return;
                }
                byte[] chunk = new byte[buffer.remaining()]; buffer.get(chunk); bytes.writeBytes(chunk);
            }
            subscription.request(1);
        }
        @Override public void onError(Throwable error) { result.completeExceptionally(error); }
        @Override public void onComplete() { result.complete(bytes.toByteArray()); }
    }
    private static class SessionState {
        UUID id = UUID.randomUUID();
        final List<Turn> history = new ArrayList<>();
        long lastAccess = System.currentTimeMillis(), windowStart = lastAccess;
        int requests;
        boolean busy;
    }
    public record Request(@NotBlank @Size(max=2000) String message, UUID conversationId,
                          @NotBlank @Pattern(regexp="vi|en") String language, UUID contextGroupId) {}
    public record Turn(String role, String content) {}
    public record SidecarRequest(String message, String language, List<Turn> history, List<Court> catalogue) {}
    public record SidecarReply(String answer, List<String> followUpQuestions, List<String> recommendedGroupIds) {}
    public record Reply(UUID conversationId, String answer, List<String> followUpQuestions,
                        List<Court> courts, boolean availabilityChecked, Instant generatedAt) {}
    public record Court(UUID groupId, String groupName, UUID tenantId, String venueName, String venueAddress,
                        String sportCode, String sportName, long basePrice, long minPrice, long maxPrice,
                        int slotMinutes, String rentalMode, List<Integer> playerCounts) {
        static Court from(Hit h) { return new Court(h.groupId(), h.groupName(), h.tenantId(), h.venueName(), h.venueAddress(),
                h.sportCode(), h.sportName(), h.basePrice(), h.minPrice(), h.maxPrice(), h.slotMinutes(), h.rentalMode(),
                h.playProfile() == null ? List.of() : h.playProfile().simultaneousPlayerCounts()); }
    }
}
