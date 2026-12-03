package com.yieldengine.service;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.sun.net.httpserver.HttpServer;
import com.yieldengine.config.GoogleOAuthProperties;
import com.yieldengine.config.GoogleOAuth2Config;
import com.yieldengine.security.oauth2.GoogleOAuth2Client;
import com.yieldengine.security.oauth2.GoogleOAuth2RedirectHandler;
import com.yieldengine.security.oauth2.GoogleOAuth2StateStore;
import com.yieldengine.security.oauth2.GoogleOidcUserService;
import com.yieldengine.constant.SystemConstant;
import com.yieldengine.entity.Role;
import com.yieldengine.entity.User;
import com.yieldengine.entity.UserRole;
import com.yieldengine.exception.BusinessConflictException;
import com.yieldengine.exception.UnauthorizedException;
import com.yieldengine.record.auth.AuthResponse;
import com.yieldengine.record.auth.GoogleOAuthRecords.*;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.RoleRepository;
import com.yieldengine.repository.TenantRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.repository.UserRoleRepository;
import com.yieldengine.security.SessionStorePort;
import com.yieldengine.utils.CryptoHashUtils;
import com.yieldengine.validate.AuthAndRbacValidator;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.Signature;
import java.security.interfaces.RSAPublicKey;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

class GoogleOAuthServiceTest {

    private HttpServer mockGoogleServer;
    private KeyPair rsaKeyPair;
    private final ObjectMapper objectMapper = new ObjectMapper();
    private final PasswordEncoder passwordEncoder = new BCryptPasswordEncoder(4);

    private UserRepository userRepository;
    private RoleRepository roleRepository;
    private UserRoleRepository userRoleRepository;
    private SessionStorePort sessionStore;
    private LoginAttemptService loginAttemptService;
    private AuditLogService auditLogService;
    private AuthService authService;
    private GoogleOAuthProperties properties;
    private GoogleOAuthService service;

    private final AtomicReference<String> nextIdToken = new AtomicReference<>("");
    private final AtomicReference<String> lastTokenForm = new AtomicReference<>("");

    @BeforeEach
    void setUp() throws Exception {
        KeyPairGenerator gen = KeyPairGenerator.getInstance("RSA");
        gen.initialize(2048);
        rsaKeyPair = gen.generateKeyPair();

        mockGoogleServer = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        mockGoogleServer.createContext("/certs", exchange -> {
            RSAPublicKey pub = (RSAPublicKey) rsaKeyPair.getPublic();
            String jwks = objectMapper.writeValueAsString(Map.of(
                    "keys", List.of(Map.of(
                            "kty", "RSA",
                            "alg", "RS256",
                            "use", "sig",
                            "kid", "test-key-1",
                            "n", CryptoHashUtils.base64UrlEncode(unsignedBytes(pub.getModulus().toByteArray())),
                            "e", CryptoHashUtils.base64UrlEncode(unsignedBytes(pub.getPublicExponent().toByteArray()))
                    ))
            ));
            byte[] bytes = jwks.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(bytes);
            }
        });
        mockGoogleServer.createContext("/token", exchange -> {
            lastTokenForm.set(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
            String resp = objectMapper.writeValueAsString(Map.of(
                    "access_token", "mock-google-access-token",
                    "id_token", nextIdToken.get(),
                    "token_type", "Bearer"
            ));
            byte[] bytes = resp.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(200, bytes.length);
            try (OutputStream os = exchange.getResponseBody()) {
                os.write(bytes);
            }
        });
        mockGoogleServer.start();

        int port = mockGoogleServer.getAddress().getPort();
        properties = new GoogleOAuthProperties();
        properties.setClientId("801601401097-test.apps.googleusercontent.com");
        properties.setClientSecret("test-client-secret");
        properties.setRedirectUri("http://localhost:5174/api/v1/auth/google/callback");
        properties.setTokenUri("http://127.0.0.1:" + port + "/token");
        properties.setJwksUri("http://127.0.0.1:" + port + "/certs");

        userRepository = mock(UserRepository.class);
        roleRepository = mock(RoleRepository.class);
        userRoleRepository = mock(UserRoleRepository.class);
        sessionStore = mock(SessionStorePort.class);
        loginAttemptService = mock(LoginAttemptService.class);
        auditLogService = mock(AuditLogService.class);
        TenantRepository tenantRepository = mock(TenantRepository.class);
        AuthAndRbacValidator validator = new AuthAndRbacValidator(userRepository, userRoleRepository, tenantRepository);

        authService = new AuthService(
                userRepository,
                roleRepository,
                userRoleRepository,
                passwordEncoder,
                sessionStore,
                loginAttemptService,
                auditLogService,
                validator
        );
        GoogleOAuth2Config config = new GoogleOAuth2Config();
        GoogleOidcUserService oidcUsers = new GoogleOidcUserService(config.googleIdTokenDecoderFactory());
        GoogleOAuth2Client client = new GoogleOAuth2Client(properties, config.googleTokenResponseClient(), oidcUsers);
        service = new GoogleOAuthService(properties, authService, client,
                new GoogleOAuth2StateStore(null, objectMapper), new GoogleOAuth2RedirectHandler(properties));
    }

    @AfterEach
    void tearDown() {
        if (mockGoogleServer != null) {
            mockGoogleServer.stop(0);
        }
    }

    @Test
    void disabledWhenCredentialsAreMissing() {
        properties.setClientSecret("");
        assertFalse(service.status().enabled());
        assertThrows(BusinessConflictException.class,
                () -> service.start(new GoogleSignInStartRequest("WEB", false), new MockHttpServletRequest()));
        assertThrows(BusinessConflictException.class,
                () -> service.exchange(new GoogleSignInExchangeRequest("ticket", "proof")));
    }

    @Test
    void webFlowCreatesNewVerifiedUserAndRejectsTicketReplayOrWrongProof() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.addHeader("Origin", "http://localhost:5174");

        GoogleSignInStartResponse started = service.start(new GoogleSignInStartRequest("WEB", false), req);
        assertEquals(43, started.proof().length());
        assertTrue(started.authorizationUrl().contains("code_challenge_method=S256"));
        assertEquals("http://localhost:5174/api/v1/auth/google/callback",
                extractQueryParam(started.authorizationUrl(), "redirect_uri"));

        String state = extractQueryParam(started.authorizationUrl(), "state");
        String nonce = extractQueryParam(started.authorizationUrl(), "nonce");
        nextIdToken.set(signIdToken(Map.of(
                "iss", "https://accounts.google.com",
                "aud", properties.getClientId(),
                "exp", Instant.now().plusSeconds(300).getEpochSecond(),
                "nonce", nonce,
                "email", "player.google@gmail.com",
                "email_verified", true,
                "given_name", "Minh",
                "family_name", "Nguyen",
                "name", "Minh Nguyen"
        ), "test-key-1"));

        String redirect = service.handleCallback("auth-code-123", state, null);
        assertTrue(redirect.startsWith("http://localhost:5174/login#googleTicket="), redirect);
        String ticket = redirect.substring("http://localhost:5174/login#googleTicket=".length());
        assertTrue(ticket.matches("^[A-Za-z0-9_-]{43}$"));
        assertTrue(lastTokenForm.get().contains("code_verifier="));

        // Reusing the same state fails closed
        assertEquals("http://localhost:5174/login#googleError=1", service.handleCallback("auth-code-123", state, null));

        Role userRole = new Role();
        userRole.setCode(SystemConstant.ROLE_USER);
        userRole.setScope(SystemConstant.SCOPE_PLATFORM);
        when(userRepository.findByEmail("player.google@gmail.com")).thenReturn(Optional.empty());
        when(userRepository.existsByUsername(anyString())).thenReturn(false);
        when(roleRepository.findByCode(SystemConstant.ROLE_USER)).thenReturn(Optional.of(userRole));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> {
            User u = inv.getArgument(0);
            if (u.getId() == null) u.setId(UUID.randomUUID());
            return u;
        });
        when(userRoleRepository.findActiveByUserId(any(UUID.class))).thenAnswer(inv -> List.of(
                UserRole.builder().role(userRole).roleScope(SystemConstant.SCOPE_PLATFORM).build()
        ));
        when(sessionStore.createSession(any(SessionPrincipal.class), any(Duration.class))).thenReturn("session-token-1");

        // Wrong proof consumes ticket and fails
        GoogleSignInStartResponse secondStart = service.start(new GoogleSignInStartRequest("WEB", false), req);
        String secondState = extractQueryParam(secondStart.authorizationUrl(), "state");
        String secondNonce = extractQueryParam(secondStart.authorizationUrl(), "nonce");
        nextIdToken.set(signIdToken(Map.of(
                "iss", "https://accounts.google.com",
                "aud", properties.getClientId(),
                "exp", Instant.now().plusSeconds(300).getEpochSecond(),
                "nonce", secondNonce,
                "email", "player.google@gmail.com",
                "email_verified", true
        ), "test-key-1"));
        String secondRedirect = service.handleCallback("auth-code-456", secondState, null);
        String secondTicket = secondRedirect.substring("http://localhost:5174/login#googleTicket=".length());
        assertThrows(UnauthorizedException.class,
                () -> service.exchange(new GoogleSignInExchangeRequest(secondTicket, "wrong-proof")));
        // Ticket cannot be replayed even with right proof after failed attempt
        assertThrows(UnauthorizedException.class,
                () -> service.exchange(new GoogleSignInExchangeRequest(secondTicket, secondStart.proof())));

        AuthResponse auth = service.exchange(new GoogleSignInExchangeRequest(ticket, started.proof()));
        assertEquals("session-token-1", auth.accessToken());
        assertEquals("player.google@gmail.com", auth.email());
        assertEquals("Minh Nguyen", auth.fullName());
        assertEquals(1, auth.roles().size());
        assertEquals(SystemConstant.ROLE_USER, auth.roles().get(0).roleCode());

        // Replay of used ticket fails
        assertThrows(UnauthorizedException.class,
                () -> service.exchange(new GoogleSignInExchangeRequest(ticket, started.proof())));
    }

    @Test
    void androidAndMobileRedirectsMatchMobileAppContracts() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest();

        GoogleSignInStartResponse androidStart = service.start(new GoogleSignInStartRequest("ANDROID", false), req);
        String androidState = extractQueryParam(androidStart.authorizationUrl(), "state");
        String androidNonce = extractQueryParam(androidStart.authorizationUrl(), "nonce");
        nextIdToken.set(signIdToken(Map.of(
                "iss", "https://accounts.google.com",
                "aud", properties.getClientId(),
                "exp", Instant.now().plusSeconds(300).getEpochSecond(),
                "nonce", androidNonce,
                "email", "android@gmail.com",
                "email_verified", true
        ), "test-key-1"));
        String androidRedirect = service.handleCallback("code-a", androidState, null);
        assertTrue(androidRedirect.matches("^https://arenapulse\\.online/auth/google/mobile\\.html#googleTicket=[A-Za-z0-9_-]{43}$"));

        GoogleSignInStartResponse iosStart = service.start(new GoogleSignInStartRequest("MOBILE", false), req);
        String iosState = extractQueryParam(iosStart.authorizationUrl(), "state");
        String iosNonce = extractQueryParam(iosStart.authorizationUrl(), "nonce");
        nextIdToken.set(signIdToken(Map.of(
                "iss", "https://accounts.google.com",
                "aud", properties.getClientId(),
                "exp", Instant.now().plusSeconds(300).getEpochSecond(),
                "nonce", iosNonce,
                "email", "ios@gmail.com",
                "email_verified", true
        ), "test-key-1"));
        String iosRedirect = service.handleCallback("code-i", iosState, null);
        assertTrue(iosRedirect.matches("^arenapulse://oauth/google\\?googleTicket=[A-Za-z0-9_-]{43}$"));
    }

    @Test
    void rejectsTamperedOrUnverifiedTokenAndBlocksUnverifiedLocalAccountPreHijack() throws Exception {
        MockHttpServletRequest req = new MockHttpServletRequest();
        req.addHeader("Origin", "http://localhost:5174");

        // Wrong nonce
        GoogleSignInStartResponse badNonceStart = service.start(new GoogleSignInStartRequest("WEB", false), req);
        nextIdToken.set(signIdToken(Map.of(
                "iss", "https://accounts.google.com",
                "aud", properties.getClientId(),
                "exp", Instant.now().plusSeconds(300).getEpochSecond(),
                "nonce", "wrong-nonce",
                "email", "user@gmail.com",
                "email_verified", true
        ), "test-key-1"));
        assertEquals("http://localhost:5174/login#googleError=1",
                service.handleCallback("code", extractQueryParam(badNonceStart.authorizationUrl(), "state"), null));

        // Unverified email claim
        GoogleSignInStartResponse unverifiedClaimStart = service.start(new GoogleSignInStartRequest("WEB", false), req);
        nextIdToken.set(signIdToken(Map.of(
                "iss", "https://accounts.google.com",
                "aud", properties.getClientId(),
                "exp", Instant.now().plusSeconds(300).getEpochSecond(),
                "nonce", extractQueryParam(unverifiedClaimStart.authorizationUrl(), "nonce"),
                "email", "user@gmail.com",
                "email_verified", false
        ), "test-key-1"));
        assertEquals("http://localhost:5174/login#googleError=1",
                service.handleCallback("code", extractQueryParam(unverifiedClaimStart.authorizationUrl(), "state"), null));

        // Existing unverified local account blocked from silent merge
        GoogleSignInStartResponse validStart = service.start(new GoogleSignInStartRequest("WEB", false), req);
        nextIdToken.set(signIdToken(Map.of(
                "iss", "https://accounts.google.com",
                "aud", properties.getClientId(),
                "exp", Instant.now().plusSeconds(300).getEpochSecond(),
                "nonce", extractQueryParam(validStart.authorizationUrl(), "nonce"),
                "email", "local.unverified@gmail.com",
                "email_verified", true
        ), "test-key-1"));
        String redirect = service.handleCallback("code", extractQueryParam(validStart.authorizationUrl(), "state"), null);
        String ticket = redirect.substring("http://localhost:5174/login#googleTicket=".length());

        User unverifiedLocal = User.builder()
                .username("localuser")
                .email("local.unverified@gmail.com")
                .passwordHash("hash")
                .firstName("Local")
                .lastName("User")
                .status("ACTIVE")
                .emailVerifiedAt(null)
                .build();
        unverifiedLocal.setId(UUID.randomUUID());
        when(userRepository.findByEmail("local.unverified@gmail.com")).thenReturn(Optional.of(unverifiedLocal));

        assertThrows(BusinessConflictException.class,
                () -> service.exchange(new GoogleSignInExchangeRequest(ticket, validStart.proof())));
    }

    @ParameterizedTest
    @ValueSource(strings = {"signature", "issuer", "audience", "expired", "future-issued-at",
            "missing-subject", "missing-issued-at", "missing-expiry", "missing-nonce", "unverified-email",
            "missing-authorized-party", "wrong-authorized-party"})
    void rejectsInvalidOidcAssertions(String invalidClaim) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Origin", "http://localhost:5174");
        GoogleSignInStartResponse started = service.start(new GoogleSignInStartRequest("WEB", false), request);
        Map<String, Object> claims = new java.util.HashMap<>(Map.of(
                "iss", "https://accounts.google.com", "sub", "google-subject", "aud", properties.getClientId(),
                "iat", Instant.now().getEpochSecond(), "exp", Instant.now().plusSeconds(300).getEpochSecond(),
                "nonce", extractQueryParam(started.authorizationUrl(), "nonce"),
                "email", "security.fixture@gmail.com", "email_verified", true));
        switch (invalidClaim) {
            case "issuer" -> claims.put("iss", "https://attacker.example");
            case "audience" -> claims.put("aud", "another-client.apps.googleusercontent.com");
            case "expired" -> claims.put("exp", Instant.now().minusSeconds(120).getEpochSecond());
            case "future-issued-at" -> claims.put("iat", Instant.now().plusSeconds(120).getEpochSecond());
            case "missing-subject" -> claims.remove("sub");
            case "missing-issued-at" -> claims.remove("iat");
            case "missing-expiry" -> claims.remove("exp");
            case "missing-nonce" -> claims.remove("nonce");
            case "unverified-email" -> claims.put("email_verified", false);
            case "missing-authorized-party" -> claims.put("aud", List.of(properties.getClientId(), "other-client"));
            case "wrong-authorized-party" -> claims.put("azp", "other-client");
            default -> { }
        }
        String token = signRawIdToken(claims, "test-key-1");
        if ("signature".equals(invalidClaim)) {
            int index = token.lastIndexOf('.') + 1;
            token = token.substring(0, index) + (token.charAt(index) == 'A' ? 'B' : 'A') + token.substring(index + 1);
        }
        nextIdToken.set(token);
        assertEquals("http://localhost:5174/login#googleError=1", service.handleCallback(
                "fixture-code", extractQueryParam(started.authorizationUrl(), "state"), null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"https://accounts.google.com", "accounts.google.com"})
    void supportsBothDocumentedGoogleIssuerSpellings(String issuer) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Origin", "http://localhost:5174");
        var started = service.start(new GoogleSignInStartRequest("WEB", false), request);
        nextIdToken.set(signIdToken(Map.of(
                "iss", issuer, "aud", properties.getClientId(),
                "exp", Instant.now().plusSeconds(300).getEpochSecond(),
                "nonce", extractQueryParam(started.authorizationUrl(), "nonce"),
                "email", "issuer.fixture@gmail.com", "email_verified", true), "test-key-1"));
        assertTrue(service.handleCallback("fixture-code", extractQueryParam(started.authorizationUrl(), "state"), null)
                .startsWith("http://localhost:5174/login#googleTicket="));
    }

    @Test
    void cancelledLoginConsumesStateWithoutCallingGoogle() {
        var started = service.start(new GoogleSignInStartRequest("WEB", false), new MockHttpServletRequest());
        String state = extractQueryParam(started.authorizationUrl(), "state");
        assertEquals("http://localhost:5174/login#googleError=1", service.handleCallback(null, state, "access_denied"));
        assertEquals("http://localhost:5174/login#googleError=1", service.handleCallback("fixture-code", state, null));
        assertEquals("", lastTokenForm.get());
    }

    @Test
    void ignoresUntrustedOriginsForCallbackAndReturnUrl() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Origin", "https://attacker.example");
        request.addHeader("X-Forwarded-Host", "attacker.example");
        var started = service.start(new GoogleSignInStartRequest("WEB", false), request);
        assertEquals("http://localhost:5174/api/v1/auth/google/callback",
                extractQueryParam(started.authorizationUrl(), "redirect_uri"));
        assertEquals("http://localhost:5174/login#googleError=1", service.handleCallback(
                null, extractQueryParam(started.authorizationUrl(), "state"), "access_denied"));
    }

    private String signIdToken(Map<String, Object> claims, String kid) throws Exception {
        Map<String, Object> oidcClaims = new java.util.HashMap<>(claims);
        oidcClaims.putIfAbsent("sub", "google-test-subject");
        oidcClaims.putIfAbsent("iat", Instant.now().getEpochSecond());
        return signRawIdToken(oidcClaims, kid);
    }

    private String signRawIdToken(Map<String, Object> claims, String kid) throws Exception {
        String headerJson = objectMapper.writeValueAsString(Map.of("alg", "RS256", "typ", "JWT", "kid", kid));
        String payloadJson = objectMapper.writeValueAsString(claims);
        String signingInput = CryptoHashUtils.base64UrlEncodeUtf8(headerJson)
                + "." + CryptoHashUtils.base64UrlEncodeUtf8(payloadJson);
        Signature signature = Signature.getInstance("SHA256withRSA");
        signature.initSign(rsaKeyPair.getPrivate());
        signature.update(signingInput.getBytes(StandardCharsets.UTF_8));
        return signingInput + "." + CryptoHashUtils.base64UrlEncode(signature.sign());
    }

    private static byte[] unsignedBytes(byte[] signed) {
        if (signed.length > 1 && signed[0] == 0) {
            byte[] out = new byte[signed.length - 1];
            System.arraycopy(signed, 1, out, 0, out.length);
            return out;
        }
        return signed;
    }

    private static String extractQueryParam(String url, String key) {
        String query = url.substring(url.indexOf('?') + 1);
        for (String pair : query.split("&")) {
            String[] kv = pair.split("=", 2);
            if (kv.length == 2 && kv[0].equals(key)) {
                return URLDecoder.decode(kv[1], StandardCharsets.UTF_8);
            }
        }
        fail("Missing query parameter: " + key);
        return "";
    }

}

