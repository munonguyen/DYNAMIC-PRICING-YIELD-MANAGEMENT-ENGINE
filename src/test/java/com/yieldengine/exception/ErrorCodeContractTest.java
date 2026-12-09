package com.yieldengine.exception;

import com.yieldengine.i18n.Messages;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.context.i18n.LocaleContextHolder;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.i18n.AcceptHeaderLocaleResolver;

import java.util.List;
import java.util.Locale;
import java.util.stream.Stream;
import java.util.Arrays;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

import static org.hamcrest.Matchers.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

class ErrorCodeContractTest {
    private final FailureController controller = new FailureController();
    private final MockMvc mvc = MockMvcBuilders.standaloneSetup(controller)
            .setControllerAdvice(new GlobalExceptionHandler())
            .setLocaleResolver(localeResolver())
            .build();

    @AfterEach
    void resetLocale() {
        LocaleContextHolder.resetLocaleContext();
    }

    @ParameterizedTest(name = "{0} keeps {1} / HTTP {2}")
    @MethodSource("existingContracts")
    void preservesNamedErrorHttpContracts(ErrorCode error, String existingCode, int existingStatus) throws Exception {
        controller.failure = new AppException(error, "context preserved");
        mvc.perform(get("/probe/failure"))
                .andExpect(status().is(existingStatus))
                .andExpect(jsonPath("$.status").value(existingStatus))
                .andExpect(jsonPath("$.code").value(existingCode))
                .andExpect(jsonPath("$.message").value("context preserved"))
                .andExpect(jsonPath("$.error").value(HttpStatus.valueOf(existingStatus).getReasonPhrase()))
                .andExpect(jsonPath("$.path").value("/probe/failure"))
                .andExpect(jsonPath("$.timestamp").isNotEmpty());
    }

    @Test
    void keepsMessageOnlyExceptionsNullCodesAndStatuses() throws Exception {
        List<AppException> failures = List.of(
                new ResourceNotFoundException("missing"), new UnauthorizedException("login"),
                new ForbiddenAccessException("access"), new BusinessConflictException("conflict"),
                new SlotUnavailableException("slot"), new TokenAlreadyConsumedException("consumed"),
                new TokenExpiredException("expired"), new InvalidTokenSignatureException("signature"),
                new IdempotencyConflictException("idempotency"));
        int[] statuses = {404, 401, 403, 409, 409, 409, 410, 400, 422};
        for (int i = 0; i < failures.size(); i++) {
            controller.failure = failures.get(i);
            mvc.perform(get("/probe/failure"))
                    .andExpect(status().is(statuses[i]))
                    .andExpect(jsonPath("$.code").value(nullValue()))
                    .andExpect(jsonPath("$.message").value(failures.get(i).getMessage()));
        }
    }

    @Test
    void resolvesDefaultMessagesAtThrowTimeInBothLocales() throws Exception {
        for (String language : List.of("vi", "en")) {
            mvc.perform(get("/probe/localized").header("Accept-Language", language))
                    .andExpect(status().isForbidden())
                    .andExpect(jsonPath("$.code").value("AUTH_EMAIL_VERIFICATION_REQUIRED"))
                    .andExpect(jsonPath("$.message").value(Messages.getForLocale(
                            Locale.forLanguageTag(language), "auth.email_verification_required")));
            LocaleContextHolder.setLocale(Locale.forLanguageTag(language));
            assertEquals(Messages.get("otp.delivery_failed"), new OtpDeliveryException().getMessage());
            assertFalse(ErrorCode.AUTH_TURNSTILE_INVALID.getMessage().contains("auth."));
        }
        LocaleContextHolder.setLocale(Locale.ENGLISH);
        String en = ErrorCode.AUTH_TURNSTILE_REQUIRED.getMessage();
        LocaleContextHolder.setLocale(Locale.forLanguageTag("vi"));
        assertNotEquals(en, ErrorCode.AUTH_TURNSTILE_REQUIRED.getMessage());
    }

    @Test
    void keepsFrameworkErrorStatusesAndValidationStructure() throws Exception {
        mvc.perform(post("/probe/body").contentType(MediaType.APPLICATION_JSON).content("{bad"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("BAD_REQUEST"));
        mvc.perform(post("/probe/body").contentType(MediaType.APPLICATION_JSON).content("{\"name\":\"\"}"))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.code").value("VALIDATION_FAILED"))
                .andExpect(jsonPath("$.validationErrors.name").isNotEmpty());
        mvc.perform(post("/probe/body").contentType(MediaType.TEXT_PLAIN).content("plain"))
                .andExpect(status().isUnsupportedMediaType())
                .andExpect(jsonPath("$.code").value("UNSUPPORTED_MEDIA"));
        mvc.perform(put("/probe/body"))
                .andExpect(status().isMethodNotAllowed())
                .andExpect(header().string("Allow", containsString("POST")))
                .andExpect(jsonPath("$.code").value("METHOD_NOT_ALLOWED"));
        controller.failure = new DataAccessResourceFailureException("internal connection details");
        mvc.perform(get("/probe/failure")).andExpect(status().isServiceUnavailable())
                .andExpect(jsonPath("$.code").value("DB_UNAVAILABLE"))
                .andExpect(jsonPath("$.message", not(containsString("internal connection details"))));
        controller.failure = new RuntimeException("sensitive stack details");
        mvc.perform(get("/probe/failure")).andExpect(status().isInternalServerError())
                .andExpect(jsonPath("$.code").value("INTERNAL_ERROR"))
                .andExpect(jsonPath("$.message", not(containsString("sensitive stack details"))));
    }

    @Test
    void missingMultipartEvidenceStillReturnsBadRequest() throws Exception {
        mvc.perform(multipart("/probe/upload"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.status").value(400))
                .andExpect(jsonPath("$.code").value("BAD_REQUEST"));
    }

    @ParameterizedTest(name = "{2} remains HTTP {1}")
    @MethodSource("frameworkContracts")
    void preservesFrameworkMappings(Exception failure, int expectedStatus, String expectedCode) throws Exception {
        controller.failure = failure;
        mvc.perform(get("/probe/failure"))
                .andExpect(status().is(expectedStatus))
                .andExpect(jsonPath("$.status").value(expectedStatus))
                .andExpect(jsonPath("$.code").value(expectedCode))
                .andExpect(jsonPath("$.message").isNotEmpty());
    }

    @Test
    @SuppressWarnings("deprecation")
    void compatibilityAdapterOnlyAcceptsRegisteredCodeAndStatusPairs() {
        AppException compatible = new AppException("OTP_CHANNEL_UNAVAILABLE", "delivery unavailable", HttpStatus.SERVICE_UNAVAILABLE);
        assertEquals(ErrorCode.OTP_CHANNEL_UNAVAILABLE, compatible.getError());
        assertEquals("OTP_CHANNEL_UNAVAILABLE", compatible.getErrorCode());
        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, compatible.getStatus());
        assertThrows(IllegalArgumentException.class,
                () -> new AppException("OTP_CHANNEL_UNAVAILABLE", "wrong status", HttpStatus.OK));
        assertThrows(IllegalArgumentException.class,
                () -> new BusinessConflictException("UNREGISTERED_CODE", "unknown"));
        assertThrows(NullPointerException.class, () -> new AppException((ErrorCode) null));
        assertEquals(403, new AppException(ErrorCode.AUTH_EMAIL_VERIFICATION_REQUIRED).getStatus().value());
        assertEquals(401, new UnauthorizedException(ErrorCode.AUTH_EMAIL_VERIFICATION_REQUIRED_FOR_ACTIVATION).getStatus().value());
    }

    @Test
    void catalogHasOnlyTheDocumentedWireAliasAndRejectsMismatchedSubclasses() {
        Map<String, List<ErrorCode>> byCode = Arrays.stream(ErrorCode.values())
                .filter(error -> error.getCode() != null)
                .collect(Collectors.groupingBy(ErrorCode::getCode));
        Set<String> aliases = byCode.entrySet().stream().filter(entry -> entry.getValue().size() > 1)
                .map(Map.Entry::getKey).collect(Collectors.toSet());
        assertEquals(Set.of("AUTH_EMAIL_VERIFICATION_REQUIRED"), aliases);
        for (ErrorCode error : ErrorCode.values()) {
            assertTrue(error.getStatusCode().isError(), error.name());
            for (Locale locale : List.of(Locale.ENGLISH, Locale.forLanguageTag("vi"))) {
                LocaleContextHolder.setLocale(locale);
                assertFalse(error.getMessage().isBlank(), error.name());
                assertFalse(error.getMessage().matches("[a-z][a-z0-9_]*([.][a-z0-9_]+)+"), error.name());
            }
        }
        assertThrows(IllegalArgumentException.class,
                () -> new BusinessConflictException(ErrorCode.AUTH_TURNSTILE_INVALID));
        assertThrows(IllegalArgumentException.class,
                () -> new UnauthorizedException(ErrorCode.AUTH_EMAIL_VERIFICATION_REQUIRED));
        assertThrows(IllegalArgumentException.class,
                () -> new ForbiddenAccessException(ErrorCode.AUTH_USERNAME_TAKEN));
        assertThrows(IllegalArgumentException.class,
                () -> new ResourceNotFoundException(ErrorCode.AUTH_SESSION_REQUIRED));
    }

    @Test
    void missingErrorTranslationsHaveLocalizedParameterizedFallbacks() {
        assertTrue(Messages.vi("community.comment_not_found").contains("bình luận"));
        assertEquals("Comment not found.", Messages.en("community.comment_not_found"));
        for (Locale locale : List.of(Locale.ENGLISH, Locale.forLanguageTag("vi"))) {
            String balance = Messages.getForLocale(locale, "checkin.balance_online_required", 123000);
            assertTrue(balance.contains("123"));
            assertFalse(balance.contains("{0}"));
            assertFalse(balance.contains("checkin.balance_online_required"));
        }
        assertEquals("fixture.missing.key", Messages.get("fixture.missing.key"));
        assertEquals("explicit default", Messages.getOrDefault("fixture.missing.key", "explicit default"));
    }

    private static AcceptHeaderLocaleResolver localeResolver() {
        AcceptHeaderLocaleResolver resolver = new AcceptHeaderLocaleResolver();
        resolver.setDefaultLocale(Locale.forLanguageTag("vi"));
        resolver.setSupportedLocales(List.of(Locale.ENGLISH, Locale.forLanguageTag("vi")));
        return resolver;
    }

    @RestController
    static class FailureController {
        Exception failure;

        @GetMapping("/probe/failure")
        public void fail() throws Exception { throw failure; }

        @GetMapping("/probe/localized")
        public void localized() { throw new AppException(ErrorCode.AUTH_EMAIL_VERIFICATION_REQUIRED); }

        @PostMapping("/probe/body")
        public void body(@Valid @RequestBody Payload payload) { }

        @PostMapping("/probe/upload")
        public void upload(@RequestPart("evidence") org.springframework.web.multipart.MultipartFile evidence) { }
    }

    record Payload(@NotBlank String name) { }

    static Stream<Arguments> frameworkContracts() {
        return Stream.of(
                Arguments.of(new IllegalArgumentException("context preserved"), 400, "INVALID_ARGUMENT"),
                Arguments.of(new IllegalStateException("context preserved"), 409, "ILLEGAL_STATE"),
                Arguments.of(new org.springframework.dao.DataIntegrityViolationException("private fixture"), 409, "DATA_CONFLICT"),
                Arguments.of(new org.springframework.dao.OptimisticLockingFailureException("private fixture"), 409, "OPTIMISTIC_LOCK"),
                Arguments.of(new org.springframework.dao.PessimisticLockingFailureException("private fixture"), 409, "LOCK_CONTENTION"),
                Arguments.of(new org.springframework.web.servlet.resource.NoResourceFoundException(
                        org.springframework.http.HttpMethod.GET, "missing"), 404, "NOT_FOUND"),
                Arguments.of(new RuntimeException("Redis private fixture"), 500, "REDIS_UNAVAILABLE"));
    }

    static Stream<Arguments> existingContracts() {
        // Expected code/status pairs captured from callers before this refactor.
        return Stream.of(
                Arguments.of(ErrorCode.EMAIL_VERIFICATION_REQUIRED, "EMAIL_VERIFICATION_REQUIRED", 409),
                Arguments.of(ErrorCode.AUTH_ACCOUNT_INACTIVE, "AUTH_ACCOUNT_INACTIVE", 401),
                Arguments.of(ErrorCode.AUTH_ACCOUNT_LOCKED, "AUTH_ACCOUNT_LOCKED", 401),
                Arguments.of(ErrorCode.AUTH_EMAIL_ALREADY_VERIFIED, "AUTH_EMAIL_ALREADY_VERIFIED", 409),
                Arguments.of(ErrorCode.AUTH_EMAIL_TAKEN, "AUTH_EMAIL_TAKEN", 409),
                Arguments.of(ErrorCode.AUTH_EMAIL_VERIFICATION_REQUIRED, "AUTH_EMAIL_VERIFICATION_REQUIRED", 403),
                Arguments.of(ErrorCode.AUTH_EMAIL_VERIFICATION_REQUIRED_FOR_ACTIVATION, "AUTH_EMAIL_VERIFICATION_REQUIRED", 401),
                Arguments.of(ErrorCode.AUTH_FORBIDDEN_NO_TENANT, "AUTH_FORBIDDEN_NO_TENANT", 403),
                Arguments.of(ErrorCode.AUTH_FORBIDDEN_PLATFORM, "AUTH_FORBIDDEN_PLATFORM", 403),
                Arguments.of(ErrorCode.AUTH_FORBIDDEN_POST, "AUTH_FORBIDDEN_POST", 403),
                Arguments.of(ErrorCode.AUTH_FORBIDDEN_REVIEW, "AUTH_FORBIDDEN_REVIEW", 403),
                Arguments.of(ErrorCode.AUTH_FORBIDDEN_ROLE, "AUTH_FORBIDDEN_ROLE", 403),
                Arguments.of(ErrorCode.AUTH_FORBIDDEN_TENANT, "AUTH_FORBIDDEN_TENANT", 403),
                Arguments.of(ErrorCode.AUTH_FORBIDDEN_TENANT_ACCESS, "AUTH_FORBIDDEN_TENANT_ACCESS", 403),
                Arguments.of(ErrorCode.AUTH_GOOGLE_DISABLED, "AUTH_GOOGLE_DISABLED", 409),
                Arguments.of(ErrorCode.AUTH_GOOGLE_EXCHANGE_FAILED, "AUTH_GOOGLE_EXCHANGE_FAILED", 401),
                Arguments.of(ErrorCode.AUTH_GOOGLE_UNVERIFIED_LOCAL_EMAIL, "AUTH_GOOGLE_UNVERIFIED_LOCAL_EMAIL", 409),
                Arguments.of(ErrorCode.AUTH_INVALID_CREDENTIALS, "AUTH_INVALID_CREDENTIALS", 401),
                Arguments.of(ErrorCode.AUTH_INVALID_CREDENTIALS_ATTEMPTS_LEFT, "AUTH_INVALID_CREDENTIALS_ATTEMPTS_LEFT", 401),
                Arguments.of(ErrorCode.AUTH_LAST_ADMIN, "AUTH_LAST_ADMIN", 409),
                Arguments.of(ErrorCode.AUTH_ROLE_ASSIGNED, "AUTH_ROLE_ASSIGNED", 409),
                Arguments.of(ErrorCode.AUTH_SESSION_REQUIRED, "AUTH_SESSION_REQUIRED", 401),
                Arguments.of(ErrorCode.AUTH_TURNSTILE_INVALID, "AUTH_TURNSTILE_INVALID", 403),
                Arguments.of(ErrorCode.AUTH_TURNSTILE_REQUIRED, "AUTH_TURNSTILE_REQUIRED", 403),
                Arguments.of(ErrorCode.AUTH_TURNSTILE_UNAVAILABLE, "AUTH_TURNSTILE_UNAVAILABLE", 503),
                Arguments.of(ErrorCode.AUTH_USERNAME_TAKEN, "AUTH_USERNAME_TAKEN", 409),
                Arguments.of(ErrorCode.AUTH_VENUE_NOT_FOUND, "AUTH_VENUE_NOT_FOUND", 404),
                Arguments.of(ErrorCode.BALANCE_ONLINE_REQUIRED, "BALANCE_ONLINE_REQUIRED", 409),
                Arguments.of(ErrorCode.BANK_KYC_ALREADY_PENDING, "BANK_KYC_ALREADY_PENDING", 409),
                Arguments.of(ErrorCode.BOOKING_ALREADY_CHECKED_IN, "BOOKING_ALREADY_CHECKED_IN", 409),
                Arguments.of(ErrorCode.BOOKING_CANCEL_FORBIDDEN, "BOOKING_CANCEL_FORBIDDEN", 403),
                Arguments.of(ErrorCode.BOOKING_HORIZON_EXCEEDED, "BOOKING_HORIZON_EXCEEDED", 409),
                Arguments.of(ErrorCode.BOOKING_MANUAL_CHECKIN_FORBIDDEN, "BOOKING_MANUAL_CHECKIN_FORBIDDEN", 403),
                Arguments.of(ErrorCode.BOOKING_NOSHOW_TOO_EARLY, "BOOKING_NOSHOW_TOO_EARLY", 409),
                Arguments.of(ErrorCode.BOOKING_QR_ALREADY_USED, "BOOKING_QR_ALREADY_USED", 409),
                Arguments.of(ErrorCode.BOOKING_QR_FORBIDDEN, "BOOKING_QR_FORBIDDEN", 403),
                Arguments.of(ErrorCode.BOOKING_QR_NOT_CONFIRMED, "BOOKING_QR_NOT_CONFIRMED", 409),
                Arguments.of(ErrorCode.BOOKING_QR_REVOKED_OR_MISMATCHED, "BOOKING_QR_REVOKED_OR_MISMATCHED", 409),
                Arguments.of(ErrorCode.BOOKING_QR_TENANT_MISMATCH, "BOOKING_QR_TENANT_MISMATCH", 403),
                Arguments.of(ErrorCode.BOOKING_VENUE_FORBIDDEN, "BOOKING_VENUE_FORBIDDEN", 403),
                Arguments.of(ErrorCode.CHAT_FORBIDDEN, "CHAT_FORBIDDEN", 403),
                Arguments.of(ErrorCode.CHAT_LIST_FORBIDDEN, "CHAT_LIST_FORBIDDEN", 403),
                Arguments.of(ErrorCode.CHAT_STAFF_DISABLED, "CHAT_STAFF_DISABLED", 403),
                Arguments.of(ErrorCode.CHECKOUT_PHONE_REQUIRED, "CHECKOUT_PHONE_REQUIRED", 409),
                Arguments.of(ErrorCode.COMMUNITY_COMMENT_NOT_FOUND, "COMMUNITY_COMMENT_NOT_FOUND", 404),
                Arguments.of(ErrorCode.COMMUNITY_POST_NOT_FOUND, "COMMUNITY_POST_NOT_FOUND", 404),
                Arguments.of(ErrorCode.COMMUNITY_POST_NOT_PUBLISHED, "COMMUNITY_POST_NOT_PUBLISHED", 409),
                Arguments.of(ErrorCode.COMMUNITY_RATE_LIMITED, "COMMUNITY_RATE_LIMITED", 409),
                Arguments.of(ErrorCode.COMMUNITY_USER_MUTED, "COMMUNITY_USER_MUTED", 409),
                Arguments.of(ErrorCode.CONTENT_TOXIC_BLOCKED, "CONTENT_TOXIC_BLOCKED", 409),
                Arguments.of(ErrorCode.COURT_PROFILE_VERSION_CONFLICT, "COURT_PROFILE_VERSION_CONFLICT", 409),
                Arguments.of(ErrorCode.DIRECT_TRANSFER_DISABLED_ESCROW_ONLY, "DIRECT_TRANSFER_DISABLED_ESCROW_ONLY", 409),
                Arguments.of(ErrorCode.DURATION_OUT_OF_RANGE, "DURATION_OUT_OF_RANGE", 409),
                Arguments.of(ErrorCode.FLOORPLAN_VERSION_CONFLICT, "FLOORPLAN_VERSION_CONFLICT", 409),
                Arguments.of(ErrorCode.KEYWORD_RULE_NOT_FOUND, "KEYWORD_RULE_NOT_FOUND", 404),
                Arguments.of(ErrorCode.LEGACY_PAYMENT_REVIEW_REQUIRED, "LEGACY_PAYMENT_REVIEW_REQUIRED", 409),
                Arguments.of(ErrorCode.METERED_IDEMPOTENCY_KEY_MISMATCH, "METERED_IDEMPOTENCY_KEY_MISMATCH", 409),
                Arguments.of(ErrorCode.METERED_IDEMPOTENCY_KEY_REQUIRED, "METERED_IDEMPOTENCY_KEY_REQUIRED", 409),
                Arguments.of(ErrorCode.METERED_MINIMUM_EXCEEDS_REMAINING_WINDOW, "METERED_MINIMUM_EXCEEDS_REMAINING_WINDOW", 409),
                Arguments.of(ErrorCode.METERED_MODE_REQUIRED, "METERED_MODE_REQUIRED", 409),
                Arguments.of(ErrorCode.METERED_POLICY_INVALID, "METERED_POLICY_INVALID", 409),
                Arguments.of(ErrorCode.METERED_POLICY_SNAPSHOT_INVALID, "METERED_POLICY_SNAPSHOT_INVALID", 409),
                Arguments.of(ErrorCode.METERED_PREPAYMENT_REQUIRED, "METERED_PREPAYMENT_REQUIRED", 409),
                Arguments.of(ErrorCode.METERED_REQUIRES_START_STOP, "METERED_REQUIRES_START_STOP", 409),
                Arguments.of(ErrorCode.METERED_RESERVATION_NOT_CONFIRMED, "METERED_RESERVATION_NOT_CONFIRMED", 409),
                Arguments.of(ErrorCode.METERED_SESSION_FORBIDDEN, "METERED_SESSION_FORBIDDEN", 403),
                Arguments.of(ErrorCode.METERED_SESSION_NOT_ACTIVE, "METERED_SESSION_NOT_ACTIVE", 409),
                Arguments.of(ErrorCode.METERED_SESSION_NOT_STARTABLE, "METERED_SESSION_NOT_STARTABLE", 409),
                Arguments.of(ErrorCode.METERED_SESSION_NOT_STARTED, "METERED_SESSION_NOT_STARTED", 409),
                Arguments.of(ErrorCode.METERED_START_OUTSIDE_WINDOW, "METERED_START_OUTSIDE_WINDOW", 409),
                Arguments.of(ErrorCode.OTP_CHANNEL_UNAVAILABLE, "OTP_CHANNEL_UNAVAILABLE", 503),
                Arguments.of(ErrorCode.OTP_DELIVERY_FAILED, "OTP_DELIVERY_FAILED", 502),
                Arguments.of(ErrorCode.PAYMENT_PROVIDER_NOT_ENABLED, "PAYMENT_PROVIDER_NOT_ENABLED", 409),
                Arguments.of(ErrorCode.PAYOS_BALANCE_NOT_PAYABLE, "PAYOS_BALANCE_NOT_PAYABLE", 409),
                Arguments.of(ErrorCode.PAYOS_BALANCE_PENDING, "PAYOS_BALANCE_PENDING", 409),
                Arguments.of(ErrorCode.PAYOS_INVALID_SIGNATURE, "PAYOS_INVALID_SIGNATURE", 400),
                Arguments.of(ErrorCode.PAYOS_NOT_CONFIGURED, "PAYOS_NOT_CONFIGURED", 503),
                Arguments.of(ErrorCode.PAYOS_PAYMENT_CONFLICT, "PAYOS_PAYMENT_CONFLICT", 409),
                Arguments.of(ErrorCode.PAYOS_REQUEST_REJECTED, "PAYOS_REQUEST_REJECTED", 502),
                Arguments.of(ErrorCode.PAYOS_RESULT_PENDING, "PAYOS_RESULT_PENDING", 503),
                Arguments.of(ErrorCode.PHONE_VERIFICATION_REQUIRED, "PHONE_VERIFICATION_REQUIRED", 409),
                Arguments.of(ErrorCode.PROFILE_EMAIL_VERIFICATION_REQUIRED, "PROFILE_EMAIL_VERIFICATION_REQUIRED", 409),
                Arguments.of(ErrorCode.PROFILE_REAUTHENTICATION_REQUIRED, "PROFILE_REAUTHENTICATION_REQUIRED", 401),
                Arguments.of(ErrorCode.PUBLISH_NEEDS_ACTIVE_UNITS, "PUBLISH_NEEDS_ACTIVE_UNITS", 409),
                Arguments.of(ErrorCode.PUBLISH_NEEDS_YIELD_RULE, "PUBLISH_NEEDS_YIELD_RULE", 409),
                Arguments.of(ErrorCode.REPORT_NOT_FOUND, "REPORT_NOT_FOUND", 404),
                Arguments.of(ErrorCode.REPORT_TARGET_NOT_FOUND, "REPORT_TARGET_NOT_FOUND", 404),
                Arguments.of(ErrorCode.REVIEW_ALREADY_EXISTS, "REVIEW_ALREADY_EXISTS", 409),
                Arguments.of(ErrorCode.REVIEW_BOOKING_NOT_ELIGIBLE, "REVIEW_BOOKING_NOT_ELIGIBLE", 409),
                Arguments.of(ErrorCode.REVIEW_BOOKING_NOT_FOUND, "REVIEW_BOOKING_NOT_FOUND", 404),
                Arguments.of(ErrorCode.REVIEW_EDIT_LIMIT, "REVIEW_EDIT_LIMIT", 409),
                Arguments.of(ErrorCode.REVIEW_NOT_FOUND, "REVIEW_NOT_FOUND", 404),
                Arguments.of(ErrorCode.SLOT_ALREADY_EXISTS, "SLOT_ALREADY_EXISTS", 409),
                Arguments.of(ErrorCode.SPORT_CODE_EXISTS, "SPORT_CODE_EXISTS", 409),
                Arguments.of(ErrorCode.TAX_TREATMENT_NOT_CONFIGURED, "TAX_TREATMENT_NOT_CONFIGURED", 409),
                Arguments.of(ErrorCode.UNIT_CODE_EXISTS, "UNIT_CODE_EXISTS", 409),
                Arguments.of(ErrorCode.UNIT_HAS_ACTIVE_ORDERS, "UNIT_HAS_ACTIVE_ORDERS", 409),
                Arguments.of(ErrorCode.UNIT_HAS_UNTRANSFERABLE_ORDERS, "UNIT_HAS_UNTRANSFERABLE_ORDERS", 409),
                Arguments.of(ErrorCode.UNIT_LAST_ACTIVE, "UNIT_LAST_ACTIVE", 409),
                Arguments.of(ErrorCode.VENUE_CLOSED, "VENUE_CLOSED", 409),
                Arguments.of(ErrorCode.VENUE_FLOOR_VERSION_CONFLICT, "VENUE_FLOOR_VERSION_CONFLICT", 409));
    }
}
