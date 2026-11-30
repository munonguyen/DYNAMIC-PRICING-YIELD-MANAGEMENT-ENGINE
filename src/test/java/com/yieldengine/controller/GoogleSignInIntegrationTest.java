package com.yieldengine.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.record.auth.RegisterRequest;
import com.yieldengine.service.AuthService;
import com.yieldengine.service.GoogleOidcClient;
import com.yieldengine.record.auth.LoginRequest;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@SpringBootTest(properties = {"elasticsearch.enabled=false", "spring.config.import=optional:file:/tmp/arena-google-test-no-env"})
@AutoConfigureMockMvc
class GoogleSignInIntegrationTest {
    private static final String PATH = "/api/v1/auth/google";
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired AuthService auth;
    @MockBean GoogleOidcClient google;

    private record Attempt(String proof, String state) {}

    @BeforeEach
    void provider() {
        when(google.enabled()).thenReturn(true);
        when(google.callbackPage()).thenReturn(URI.create("https://arena.example.test/login"));
        when(google.authorizationUrl(anyString(), anyString(), anyString())).thenAnswer(call ->
                "https://google.example.test/?state=" + call.getArgument(0) + "&nonce=" + call.getArgument(1)
                        + "&challenge=" + call.getArgument(2));
    }

    @Test
    void registrationIssuesOnlyCustomerRoleAndTicketIsOneUse() throws Exception {
        String suffix = UUID.randomUUID().toString();
        var attempt = start("WEB", null, "google-" + suffix, suffix + "@gmail.com");
        String ticket = callback(attempt);
        var incorrect = exchange(ticket, "A".repeat(43), null);
        assertEquals(401, incorrect.getStatus());
        var accepted = exchange(ticket, attempt.proof(), null);
        assertEquals(200, accepted.getStatus(), accepted.getContentAsString());
        JsonNode session = json.readTree(accepted.getContentAsByteArray());
        assertEquals(1, session.path("roles").size());
        assertEquals("USER", session.path("roles").get(0).path("roleCode").asText());
        assertEquals(401, exchange(ticket, attempt.proof(), null).getStatus());
        assertEquals(401, mvc.perform(get(PATH + "/callback").param("code", attempt.state())
                .param("state", attempt.state())).andReturn().getResponse().getStatus());
    }

    @Test
    void matchingEmailRequiresExplicitLinkWithSameAuthenticatedOwner() throws Exception {
        String suffix = UUID.randomUUID().toString();
        String email = suffix + "@gmail.com";
        var owner = auth.register(new RegisterRequest("link-" + suffix, email, "FixtureOnlyPass123!", "Test", "User", null));
        String token = auth.login(new LoginRequest(owner.username(), "FixtureOnlyPass123!")).accessToken();
        var auto = start("WEB", null, "link-" + suffix, email);
        var rejected = exchange(callback(auto), auto.proof(), null);
        assertEquals(409, rejected.getStatus());
        assertEquals("GOOGLE_LINK_REQUIRED", json.readTree(rejected.getContentAsByteArray()).path("code").asText());

        var explicit = start("WEB", token, "link-" + suffix, email);
        String ticket = callback(explicit);
        assertEquals(401, exchange(ticket, explicit.proof(), null).getStatus());
        var linked = exchange(ticket, explicit.proof(), token);
        assertEquals(200, linked.getStatus(), linked.getContentAsString());
        assertEquals(owner.id().toString(), json.readTree(linked.getContentAsByteArray()).path("userId").asText());

        var again = start("MOBILE", null, "link-" + suffix, email);
        var returned = mvc.perform(get(PATH + "/callback").param("code", again.state()).param("state", again.state()))
                .andReturn().getResponse();
        assertEquals(200, returned.getStatus());
        var matcher = java.util.regex.Pattern.compile("arenapulse://oauth/google\\?googleTicket=([A-Za-z0-9_-]{43})")
                .matcher(returned.getContentAsString());
        assertTrue(matcher.find());
        assertEquals(200, exchange(matcher.group(1), again.proof(), null).getStatus());
    }

    @Test
    void internalRoleCannotLinkGoogleEvenWithMatchingEmail() throws Exception {
        String suffix = UUID.randomUUID().toString();
        String email = suffix + "@gmail.com";
        var internal = auth.register(new RegisterRequest("staff-" + suffix, email,
                "FixtureOnlyPass123!", "Test", "Internal", null));
        jdbc.update("""
                INSERT INTO user_roles (id, user_id, role_id, role_scope)
                SELECT ?, ?, id, 'PLATFORM' FROM roles WHERE code='ACCOUNTANT'
                """, UUID.randomUUID(), internal.id());
        String token = auth.login(new LoginRequest(internal.username(), "FixtureOnlyPass123!")).accessToken();

        var attempt = start("WEB", token, "internal-" + suffix, email);
        var exchange = exchange(callback(attempt), attempt.proof(), token);
        assertEquals(401, exchange.getStatus());
        assertEquals("GOOGLE_CUSTOMER_ONLY", json.readTree(exchange.getContentAsByteArray()).path("code").asText());
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM google_account_links WHERE user_id=?",
                Integer.class, internal.id()));
    }

    @Test
    void androidCallbackUsesAnHttpsLinkAndKeepsTicketInFragment() throws Exception {
        String suffix = UUID.randomUUID().toString();
        var attempt = start("ANDROID", null, "android-" + suffix, suffix + "@gmail.com");
        var response = mvc.perform(get(PATH + "/callback").param("code", attempt.state())
                .param("state", attempt.state())).andReturn().getResponse();
        assertEquals(200, response.getStatus());
        var matcher = java.util.regex.Pattern.compile("https://arena.example.test/auth/google/mobile.html#googleTicket=([A-Za-z0-9_-]{43})")
                .matcher(response.getContentAsString());
        assertTrue(matcher.find());
        assertEquals(200, exchange(matcher.group(1), attempt.proof(), null).getStatus());
    }

    @Test
    void accountDeletionRequestRequiresSessionAndCannotSeeAdministratorQueue() throws Exception {
        String path = "/api/v1/account/privacy/deletion-request";
        assertEquals(401, mvc.perform(post(path)).andReturn().getResponse().getStatus());
        String suffix = UUID.randomUUID().toString();
        var owner = auth.register(new RegisterRequest("delete-" + suffix, suffix + "@gmail.com",
                "FixtureOnlyPass123!", "Test", "Customer", null));
        String token = "Bearer " + auth.login(new LoginRequest(owner.username(), "FixtureOnlyPass123!")).accessToken();
        var first = mvc.perform(post(path).header("Authorization", token)).andReturn().getResponse();
        var retry = mvc.perform(post(path).header("Authorization", token)).andReturn().getResponse();
        assertEquals(202, first.getStatus());
        assertEquals(202, retry.getStatus());
        assertEquals(json.readTree(first.getContentAsByteArray()), json.readTree(retry.getContentAsByteArray()));
        assertEquals(403, mvc.perform(get("/api/v1/admin/privacy/deletion-requests").header("Authorization", token))
                .andReturn().getResponse().getStatus());
    }

    @Test
    void expiredStateCannotCreateATicketAndMissingConfigurationDisablesGoogle() throws Exception {
        var attempt = start("WEB", null, "expired", "expired@example.test");
        jdbc.update("UPDATE google_login_flows SET expires_at=now()-interval '1 second' WHERE state_hash=?",
                java.util.HexFormat.of().formatHex(sha256(attempt.state())));
        assertEquals(401, mvc.perform(get(PATH + "/callback").param("code", attempt.state())
                .param("state", attempt.state())).andReturn().getResponse().getStatus());
        when(google.enabled()).thenReturn(false);
        assertEquals(503, mvc.perform(post(PATH + "/start").contentType(MediaType.APPLICATION_JSON)
                .content("{\"platform\":\"WEB\"}")).andReturn().getResponse().getStatus());
    }

    private Attempt start(String platform, String token, String subject, String email) throws Exception {
        var request = post(PATH + "/start").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("platform", platform, "link", token != null)));
        if (token != null) request.header("Authorization", "Bearer " + token);
        var response = mvc.perform(request).andReturn().getResponse();
        assertEquals(200, response.getStatus(), response.getContentAsString());
        JsonNode body = json.readTree(response.getContentAsByteArray());
        var params = UriComponentsBuilder.fromUriString(body.path("authorizationUrl").asText()).build().getQueryParams();
        String state = params.getFirst("state");
        when(google.authenticate(org.mockito.ArgumentMatchers.eq(state), anyString(), anyString())).thenAnswer(call -> {
            assertEquals(params.getFirst("nonce"), call.getArgument(2));
            assertEquals(params.getFirst("challenge"), Base64.getUrlEncoder().withoutPadding()
                    .encodeToString(sha256(call.getArgument(1))));
            return new GoogleOidcClient.Identity(subject, email, "Test", "Customer");
        });
        return new Attempt(body.path("proof").asText(), state);
    }

    private String callback(Attempt flow) throws Exception {
        var response = mvc.perform(get(PATH + "/callback").param("code", flow.state()).param("state", flow.state()))
                .andReturn().getResponse();
        assertEquals(303, response.getStatus(), response.getContentAsString());
        return URI.create(response.getHeader("Location")).getFragment().split("=", 2)[1];
    }

    private org.springframework.mock.web.MockHttpServletResponse exchange(String ticket, String proof, String token) throws Exception {
        var request = post(PATH + "/exchange").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("ticket", ticket, "proof", proof)));
        if (token != null) request.header("Authorization", "Bearer " + token);
        return mvc.perform(request).andReturn().getResponse();
    }

    private byte[] sha256(String value) throws Exception {
        return MessageDigest.getInstance("SHA-256").digest(value.getBytes(StandardCharsets.US_ASCII));
    }
}
