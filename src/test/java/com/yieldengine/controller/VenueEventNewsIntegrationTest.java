package com.yieldengine.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.AuthContext;
import com.yieldengine.security.SessionStorePort;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.when;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Real PostgreSQL persistence + MockMvc acceptance tests for venue event news.
 * Every identity and venue is an isolated fixture. The caller must supply a disposable
 * database; neither a payment gateway nor the public deployment is used here.
 */
@SpringBootTest(properties = {
        "spring.config.import=optional:file:/tmp/arena-news-no-env.properties",
        "payos.enabled=false",
        "elasticsearch.enabled=false",
        "app.mongodb.enabled=false",
        "app.kafka.enabled=false",
        "management.health.mail.enabled=false"
})
@ActiveProfiles("test")
@AutoConfigureMockMvc
@Transactional
@DisplayName("Venue match and tournament news: persistence, authorship and tenant isolation")
class VenueEventNewsIntegrationTest {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate jdbc;
    @Autowired jakarta.persistence.EntityManager entityManager;
    @MockBean SessionStorePort sessions;
    @MockBean JavaMailSender mail;

    private final Map<String, SessionPrincipal> actors = new ConcurrentHashMap<>();
    private UUID venue, otherVenue, ownerId;
    private String owner, staff, peerStaff, outsider, player, admin, platformStaff;

    @BeforeEach
    void setup() {
        actors.clear();
        venue = venue("Home Ground", "18 Fixture Street");
        otherVenue = venue("Other Ground", "99 Other Street");
        ownerId = user();
        owner = actor(ownerId, new RoleGrant("MANAGER", "TENANT", venue));
        staff = actor(user(), new RoleGrant("STAFF", "TENANT", venue));
        peerStaff = actor(user(), new RoleGrant("STAFF", "TENANT", venue));
        outsider = actor(user(), new RoleGrant("MANAGER", "TENANT", otherVenue));
        player = actor(user(), new RoleGrant("USER", "PLATFORM", null));
        admin = actor(user(), new RoleGrant("ADMIN", "PLATFORM", null));
        platformStaff = actor(user(), new RoleGrant("STAFF", "PLATFORM", null));
        when(sessions.findSession(anyString()))
                .thenAnswer(call -> Optional.ofNullable(actors.get(call.getArgument(0))));
    }

    @AfterEach
    void clearContext() {
        AuthContext.clear();
    }

    @Test
    void guestsCanReadNewsButCannotAccessPublishingOrSubmit() throws Exception {
        mvc.perform(get("/api/v1/news"))
                .andExpect(status().isOk())
                .andExpect(header().string("Cache-Control", "no-store"));
        mvc.perform(get("/api/v1/news/publishing-context")).andExpect(status().isUnauthorized());
        mvc.perform(get("/api/v1/news/mine")).andExpect(status().isUnauthorized());
        mvc.perform(post("/api/v1/news").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(match())))
                .andExpect(status().isUnauthorized());
    }

    @Test
    void publishingContextExposesOnlyTheActorsActiveVenuesAndNoClientRoleFlags() throws Exception {
        JsonNode context = getJson("/api/v1/news/publishing-context", owner);
        assertFalse(context.path("canPublishEditorial").asBoolean());
        assertEquals(1, context.path("venues").size());
        assertEquals(venue.toString(), context.path("venues").get(0).path("tenantId").asText());
        assertEquals("Home Ground", context.path("venues").get(0).path("name").asText());
        assertEquals("18 Fixture Street", context.path("venues").get(0).path("address").asText());

        JsonNode userContext = getJson("/api/v1/news/publishing-context", player);
        assertFalse(userContext.path("canPublishEditorial").asBoolean());
        assertEquals(0, userContext.path("venues").size());
        JsonNode platformStaffContext = getJson("/api/v1/news/publishing-context", platformStaff);
        assertEquals(0, platformStaffContext.path("venues").size());

        JsonNode adminContext = getJson("/api/v1/news/publishing-context", admin);
        assertTrue(adminContext.path("canPublishEditorial").asBoolean());
        assertTrue(containsVenue(adminContext.path("venues"), venue));
        assertTrue(containsVenue(adminContext.path("venues"), otherVenue));
    }

    @Test
    void inactiveVenuesDisappearFromContextAndCannotPublish() throws Exception {
        jdbc.update("UPDATE tenants SET status='SUSPENDED' WHERE id=?", venue);
        assertEquals(0, getJson("/api/v1/news/publishing-context", owner).path("venues").size());
        mvc.perform(post("/api/v1/news").header("Authorization", owner)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(match())))
                .andExpect(status().is4xxClientError());
        assertEquals(0, articleCount(ownerId));
    }

    @Test
    void managerPublishesFixtureWithServerIdentityAndDurableShareLink() throws Exception {
        ObjectNode input = match();
        input.put("authorName", "Forged author");
        input.put("authorRole", "Platform administrator");
        ObjectNode details = (ObjectNode) input.path("event");
        details.put("venueName", "Forged venue");
        details.put("venueAddress", "Forged address");
        details.put("organizerName", "Forged organizer");

        JsonNode result = publish(owner, input);
        assertEquals("MATCH", result.path("category").asText());
        assertEquals("MATCHDAY", result.path("layout").asText());
        assertEquals("News Publisher", result.path("authorName").asText());
        assertNotEquals("Platform administrator", result.path("authorRole").asText());
        assertEquals("Home Ground", result.path("event").path("venueName").asText());
        assertEquals("18 Fixture Street", result.path("event").path("venueAddress").asText());
        assertEquals("Home Ground", result.path("event").path("organizerName").asText());
        assertEquals("SCHEDULED", result.path("event").path("status").asText());
        assertEquals(venue.toString(), result.path("event").path("tenantId").asText());

        String slug = result.path("slug").asText();
        JsonNode persisted = getJson("/api/v1/news/" + slug, null);
        assertEquals(result, persisted);
        assertEquals(ownerId, jdbc.queryForObject(
                "SELECT author_user_id FROM editorial_articles WHERE slug=?", UUID.class, slug));
        assertEquals(venue, jdbc.queryForObject(
                "SELECT tenant_id FROM editorial_articles WHERE slug=?", UUID.class, slug));
        assertTrue(containsSlug(getJson("/api/v1/news/mine", owner), slug));
        assertFalse(containsSlug(getJson("/api/v1/news/mine", staff), slug));
    }

    @Test
    void assignedStaffCanPublishTournamentWithKnownFeeAndPrizeWithoutCollectingMoney() throws Exception {
        ObjectNode input = tournament();
        ObjectNode event = (ObjectNode) input.path("event");
        event.put("capacity", 32);
        event.put("participationFeeVnd", 150000);
        event.put("prizePoolVnd", 5000000);
        event.put("registrationUrl", "https://organizer.example.test/tournament");
        event.put("contactPhone", "+84901234567");

        Long paymentsBefore = jdbc.queryForObject("SELECT count(*) FROM payments", Long.class);
        Long reservationsBefore = jdbc.queryForObject("SELECT count(*) FROM reservations", Long.class);
        JsonNode result = publish(staff, input);
        assertEquals("TOURNAMENT", result.path("layout").asText());
        assertEquals("Knockout", result.path("event").path("format").asText());
        assertEquals(150000, result.path("event").path("participationFeeVnd").asInt());
        assertEquals(5000000, result.path("event").path("prizePoolVnd").asInt());
        assertEquals(32, result.path("event").path("capacity").asInt());
        assertEquals(paymentsBefore, jdbc.queryForObject("SELECT count(*) FROM payments", Long.class));
        assertEquals(reservationsBefore, jdbc.queryForObject("SELECT count(*) FROM reservations", Long.class));
    }

    @Test
    void regularUserUnscopedStaffAndWrongTenantCannotPublishEvent() throws Exception {
        for (String token : List.of(player, platformStaff, outsider)) {
            mvc.perform(post("/api/v1/news").header("Authorization", token)
                    .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(match())))
                    .andExpect(status().isForbidden());
        }
        assertEquals(0, articleCount(ownerId));
    }

    @Test
    void onlyPlatformAdminCanPublishEditorialAndOldArticlesRemainReadable() throws Exception {
        ObjectNode input = editorial();
        for (String token : List.of(owner, staff, player)) {
            mvc.perform(post("/api/v1/news").header("Authorization", token)
                    .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(input)))
                    .andExpect(status().isForbidden());
        }
        JsonNode result = publish(admin, input);
        assertEquals("EDITORIAL", result.path("layout").asText());
        assertTrue(result.path("event").isNull() || result.path("event").isMissingNode());
        String legacySlug = jdbc.queryForObject(
                "SELECT slug FROM editorial_articles WHERE id='news-1'", String.class);
        assertNotNull(legacySlug);
        JsonNode legacy = getJson("/api/v1/news/" + legacySlug, null);
        assertEquals("YIELD_TECH", legacy.path("category").asText());
        assertFalse(legacy.path("sections").isEmpty());
    }

    @Test
    void authorCanCorrectAndCancelEventWhileIdentityAndShareLinkStayStable() throws Exception {
        ObjectNode input = match();
        JsonNode created = publish(owner, input);
        String slug = created.path("slug").asText();
        input.put("title", "Fixture match moved to the evening");
        input.put("layout", "SPOTLIGHT");
        JsonNode updated = update(owner, slug, input);
        assertEquals("Fixture match moved to the evening", updated.path("title").asText());
        assertEquals("SPOTLIGHT", updated.path("layout").asText());
        for (String immutable : List.of("id", "slug", "authorName", "authorRole", "publishedDate")) {
            assertEquals(created.path(immutable), updated.path(immutable), immutable + " must remain stable");
        }
        ((ObjectNode) input.path("event")).put("status", "CANCELLED");
        JsonNode cancelled = update(owner, slug, input);
        assertEquals("CANCELLED", cancelled.path("event").path("status").asText());
        assertEquals("CANCELLED", getJson("/api/v1/news/" + slug, null)
                .path("event").path("status").asText());
        assertTrue(containsSlug(getJson("/api/v1/news", null), slug),
                "Cancelled events stay publicly visible so readers see the correction");
        assertEquals(1, articleCount(ownerId));
    }

    @Test
    void anotherStaffMemberCannotOverwriteAuthorsEventButAdminCanCorrectIt() throws Exception {
        ObjectNode input = match();
        JsonNode created = publish(staff, input);
        String slug = created.path("slug").asText();
        input.put("title", "Unauthorized replacement");
        for (String token : List.of(peerStaff, outsider, player)) {
            mvc.perform(put("/api/v1/news/" + slug).header("Authorization", token)
                    .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(input)))
                    .andExpect(status().isForbidden());
        }
        assertEquals(created.path("title"), getJson("/api/v1/news/" + slug, null).path("title"));
        input.put("title", "Administrator correction");
        JsonNode corrected = update(admin, slug, input);
        assertEquals("Administrator correction", corrected.path("title").asText());
        assertEquals(created.path("authorName"), corrected.path("authorName"));
    }

    @Test
    void authorLosingVenueMembershipCannotEditAndEventCannotMoveToAnotherTenant() throws Exception {
        ObjectNode input = match();
        JsonNode created = publish(owner, input);
        String slug = created.path("slug").asText();
        ((ObjectNode) input.path("event")).put("tenantId", otherVenue.toString());
        mvc.perform(put("/api/v1/news/" + slug).header("Authorization", admin)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(input)))
                .andExpect(status().isBadRequest());

        ((ObjectNode) input.path("event")).put("tenantId", venue.toString());
        SessionPrincipal previous = actors.get(owner.substring("Bearer ".length()));
        actors.put(owner.substring("Bearer ".length()), new SessionPrincipal(
                previous.userId(), previous.username(), List.of(new RoleGrant("USER", "PLATFORM", null)),
                previous.issuedAt(), previous.expiresAt()));
        mvc.perform(put("/api/v1/news/" + slug).header("Authorization", owner)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(input)))
                .andExpect(status().isForbidden());
        assertEquals(created.path("event").path("tenantId"),
                getJson("/api/v1/news/" + slug, null).path("event").path("tenantId"));
    }

    @Test
    void alreadyStartedEventCanBeCorrectedAndCancellationDoesNotNeedFutureStart() throws Exception {
        ObjectNode input = match();
        JsonNode created = publish(owner, input);
        ObjectNode event = (ObjectNode) input.path("event");
        event.put("startsAt", Instant.now().minusSeconds(3600).toString());
        event.put("endsAt", Instant.now().minusSeconds(600).toString());
        event.remove("registrationDeadline");
        event.put("status", "CANCELLED");
        JsonNode corrected = update(owner, created.path("slug").asText(), input);
        assertEquals("CANCELLED", corrected.path("event").path("status").asText());
        assertTrue(Instant.parse(corrected.path("event").path("startsAt").asText()).isBefore(Instant.now()));
    }

    @Test
    void cancellationUsesLatestStoredEventAndRepeatedRequestsAreIdempotent() throws Exception {
        ObjectNode staleDraft = match();
        JsonNode created = publish(owner, staleDraft);
        String slug = created.path("slug").asText();

        // Another tab corrects the title and schedule after the first tab loaded its snapshot.
        ObjectNode correction = staleDraft.deepCopy();
        correction.put("title", "Corrected schedule from another tab");
        ObjectNode correctedEvent = (ObjectNode) correction.path("event");
        correctedEvent.put("startsAt", Instant.now().plusSeconds(172800).toString());
        correctedEvent.put("endsAt", Instant.now().plusSeconds(180000).toString());
        JsonNode latest = update(owner, slug, correction);
        assertNotEquals(created.path("title"), latest.path("title"));
        assertNotEquals(created.path("event").path("startsAt"), latest.path("event").path("startsAt"));

        // The stale tab sends only the cancellation command, never its stale content.
        JsonNode cancelled = cancel(owner, slug);
        ObjectNode expected = ((ObjectNode) latest).deepCopy();
        ((ObjectNode) expected.path("event")).put("status", "CANCELLED");
        assertEquals(expected, cancelled, "Cancellation must change only the latest event status");
        assertEquals(cancelled, cancel(owner, slug), "Repeated cancellation must be idempotent");
        assertEquals(cancelled, getJson("/api/v1/news/" + slug, null));
        assertEquals(1, articleCount(ownerId));
    }

    @Test
    void cancellationRequiresOriginalAuthorCurrentTenantGrantOrAdminAndRejectsEditorial() throws Exception {
        JsonNode created = publish(owner, match());
        String slug = created.path("slug").asText();
        mvc.perform(post("/api/v1/news/" + slug + "/cancel"))
                .andExpect(status().isUnauthorized());
        for (String token : List.of(staff, peerStaff, outsider, player, platformStaff)) {
            mvc.perform(post("/api/v1/news/" + slug + "/cancel").header("Authorization", token))
                    .andExpect(status().isForbidden());
        }

        SessionPrincipal previous = actors.get(owner.substring("Bearer ".length()));
        actors.put(owner.substring("Bearer ".length()), new SessionPrincipal(
                previous.userId(), previous.username(), List.of(new RoleGrant("USER", "PLATFORM", null)),
                previous.issuedAt(), previous.expiresAt()));
        mvc.perform(post("/api/v1/news/" + slug + "/cancel").header("Authorization", owner))
                .andExpect(status().isForbidden());
        assertEquals("SCHEDULED", getJson("/api/v1/news/" + slug, null).path("event").path("status").asText());

        assertEquals("CANCELLED", cancel(admin, slug).path("event").path("status").asText());
        JsonNode ordinaryArticle = publish(admin, editorial());
        mvc.perform(post("/api/v1/news/" + ordinaryArticle.path("slug").asText() + "/cancel")
                .header("Authorization", admin))
                .andExpect(status().isBadRequest());
    }

    @Test
    void legitimateCreatorCanCancelEventEvenAfterVenueBecomesInactive() throws Exception {
        JsonNode created = publish(staff, tournament());
        String slug = created.path("slug").asText();
        jdbc.update("UPDATE tenants SET status='SUSPENDED' WHERE id=?", venue);
        entityManager.clear(); // Separate real HTTP requests do not share the test's persistence context.
        assertEquals(0, getJson("/api/v1/news/publishing-context", staff).path("venues").size());

        JsonNode cancelled = cancel(staff, slug);
        assertEquals("CANCELLED", cancelled.path("event").path("status").asText());
        assertEquals(created.path("title"), cancelled.path("title"));
        assertEquals(created.path("event").path("tenantId"), cancelled.path("event").path("tenantId"));
        assertEquals("CANCELLED", getJson("/api/v1/news/" + slug, null).path("event").path("status").asText());
    }

    private ObjectNode completedMatch() {
        ObjectNode input = match();
        ObjectNode event = (ObjectNode) input.path("event");
        event.remove("registrationDeadline");
        event.put("startsAt", Instant.now().minusSeconds(7200).toString());
        event.put("endsAt", Instant.now().minusSeconds(60).toString());
        event.put("teamAScore", 0).put("teamBScore", 0);
        return input;
    }

    @Test
    void staffPublishesDrawAndCorrectsScoreWithoutChangingSharedLink() throws Exception {
        ObjectNode input = completedMatch();
        String slug = publish(staff, input).path("slug").asText();
        var event = getJson("/api/v1/news/" + slug, null).path("event");
        assertEquals(0, event.path("teamAScore").asInt(-1));
        assertEquals(0, event.path("teamBScore").asInt(-1));
        ((ObjectNode) input.path("event")).put("teamAScore", 2);
        assertEquals(2, update(staff, slug, input).path("event").path("teamAScore").asInt());
        assertTrue(cancel(staff, slug).path("event").path("teamAScore").isNull());
    }

    @Test
    void ownerAddsFinalScoreToExistingFixture() throws Exception {
        String slug = publish(owner, match()).path("slug").asText();
        var updated = update(owner, slug, completedMatch());
        assertEquals(slug, updated.path("slug").asText());
        assertEquals(0, updated.path("event").path("teamBScore").asInt(-1));
    }

    @ParameterizedTest
    @ValueSource(strings = {"partial", "negative", "too-large", "fraction", "ongoing", "tournament", "cancelled"})
    void rejectsInvalidResults(String kind) throws Exception {
        ObjectNode input = completedMatch();
        ObjectNode event = (ObjectNode) input.path("event");
        switch (kind) {
            case "partial" -> event.remove("teamBScore");
            case "negative" -> event.put("teamAScore", -1);
            case "too-large" -> event.put("teamBScore", 1000);
            case "fraction" -> event.put("teamBScore", 1.8);
            case "ongoing" -> event.put("endsAt", Instant.now().plusSeconds(3600).toString());
            case "tournament" -> { input = tournament(); ((ObjectNode) input.path("event")).put("teamAScore", 2).put("teamBScore", 1); }
            case "cancelled" -> event.put("status", "CANCELLED");
        }
        mvc.perform(post("/api/v1/news").header("Authorization", owner)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(input)))
                .andExpect(status().isBadRequest());
        assertEquals(0, articleCount(ownerId));
    }

    @ParameterizedTest(name = "Reject malformed event: {0}")
    @ValueSource(strings = {
            "missing-event", "missing-tenant", "missing-sport", "missing-start", "missing-end",
            "end-before-start", "past-start", "late-deadline", "missing-team-a", "missing-team-b",
            "same-teams", "zero-capacity", "negative-fee", "fractional-fee", "negative-prize",
            "unsafe-registration", "unsafe-cover", "protocol-relative-cover", "too-long-title",
            "editorial-layout", "create-cancelled", "tournament-without-format", "editorial-with-event"
    })
    void malformedEventsFailWithoutPersisting(String scenario) throws Exception {
        ObjectNode input = match();
        ObjectNode event = (ObjectNode) input.path("event");
        switch (scenario) {
            case "missing-event" -> input.remove("event");
            case "missing-tenant" -> event.remove("tenantId");
            case "missing-sport" -> event.put("sportName", "   ");
            case "missing-start" -> event.remove("startsAt");
            case "missing-end" -> event.remove("endsAt");
            case "end-before-start" -> event.put("endsAt", Instant.now().plusSeconds(60).toString());
            case "past-start" -> event.put("startsAt", Instant.now().minusSeconds(3600).toString());
            case "late-deadline" -> event.put("registrationDeadline", Instant.now().plusSeconds(172800).toString());
            case "missing-team-a" -> event.remove("teamA");
            case "missing-team-b" -> event.remove("teamB");
            case "same-teams" -> event.put("teamB", event.path("teamA").asText());
            case "zero-capacity" -> event.put("capacity", 0);
            case "negative-fee" -> event.put("participationFeeVnd", -1);
            case "fractional-fee" -> event.put("participationFeeVnd", 123.5);
            case "negative-prize" -> event.put("prizePoolVnd", -1);
            case "unsafe-registration" -> event.put("registrationUrl", "javascript:alert(1)");
            case "unsafe-cover" -> input.put("coverImageUrl", "javascript:alert(1)");
            case "protocol-relative-cover" -> input.put("coverImageUrl", "//untrusted.example.test/cover.jpg");
            case "too-long-title" -> input.put("title", "x".repeat(201));
            case "editorial-layout" -> input.put("layout", "EDITORIAL");
            case "create-cancelled" -> event.put("status", "CANCELLED");
            case "tournament-without-format" -> { input.put("category", "TOURNAMENT"); input.remove("layout"); }
            case "editorial-with-event" -> { input.put("category", "COMMUNITY"); input.put("layout", "EDITORIAL"); }
            default -> throw new AssertionError(scenario);
        }
        mvc.perform(post("/api/v1/news").header("Authorization", "editorial-with-event".equals(scenario) ? admin : owner)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(input)))
                .andExpect(status().isBadRequest());
        assertEquals(0, articleCount(ownerId));
    }

    @Autowired com.yieldengine.service.VenueNewsDelivery delivery;

    private ObjectNode form(String mode, int size, int capacity) {
        ObjectNode input = tournament();
        var ev = (ObjectNode) input.path("event");
        ev.put("capacity",capacity).put("courtName","A3").putObject("registration")
                .put("mode",mode).put("minPlayers",size).put("maxPlayers",size).put("question","Club?");
        return input;
    }

    private ObjectNode entry(int size) {
        ObjectNode data = json.createObjectNode().put("phone","0900000000").put("email","captain@example.test")
                .put("answer","Club 1").put("consent",true);
        var members = data.putArray("players");
        for (int i=0; i<size; i++) members.addObject().put("name","Player " + i).put("position","Wing");
        if (size > 2) data.put("teamName","Stars");
        return data;
    }

    private int submit(String token, String slug, ObjectNode body) throws Exception {
        return mvc.perform(post("/api/v1/news/" + slug + "/entry").header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(body)))
                .andReturn().getResponse().getStatus();
    }

    @Test
    void sameVenueCanReviewTeamWithoutContactDataInPublicFeed() throws Exception {
        var input = form("TEAM",5,2);
        String slug = publish(staff,input).get("slug").asText();
        String path = "/api/v1/news/" + slug;
        assertTrue(containsSlug(getJson("/api/v1/news/tournaments/managed",owner),slug));
        assertFalse(containsSlug(getJson("/api/v1/news/tournaments/managed",outsider),slug));
        assertEquals(400,submit(player,slug,entry(4)));
        assertEquals(400,submit(player,slug,entry(5).put("consent",false)));
        assertEquals(400,submit(player,slug,entry(5).put("answer","")));
        assertEquals(200,submit(player,slug,entry(5)));
        assertEquals(409,submit(player,slug,entry(5).put("teamName","Other")));
        assertEquals(409,submit(outsider,slug,entry(5).put("teamName"," stars ")));
        assertTrue(getJson(path+"/entry", outsider).path("mine").isNull());
        for (String token : List.of(owner,staff,peerStaff)) {
            var roster = getJson(path+"/entries",token);
            assertEquals(1,roster.get("total").asInt());
            assertEquals(entry(5),roster.at("/entries/0/entry"));
            assertEquals("venue-tournament-entry-v1",roster.at("/entries/0/consentVersion").asText());
            assertTrue(Instant.parse(roster.at("/entries/0/consentedAt").asText()).isBefore(Instant.now().plusSeconds(1)));
        }
        for (String token : List.of(outsider,player,platformStaff)) {
            mvc.perform(get(path+"/entries").header("Authorization",token)).andExpect(status().isForbidden());
        }
        mvc.perform(get(path+"/entries")).andExpect(status().isUnauthorized());
        assertEquals(1,getJson(path,null).at("/event/registered").asInt());
        assertFalse(getJson("/api/v1/news",null).toString().contains("captain@example.test"));
        mvc.perform(put(path).header("Authorization",staff).contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(form("PAIR",2,2)))).andExpect(status().isConflict());
        jdbc.update("UPDATE tenants SET status='SUSPENDED' WHERE id=?",venue);
        mvc.perform(get(path+"/entries").header("Authorization",owner)).andExpect(status().isForbidden());
        assertEquals(409,submit(outsider,slug,entry(5).put("teamName","Next")));
    }

    @Test
    void pairWithdrawRejoinDeadlineAndCancellation() throws Exception {
        var input = form("PAIR",2,1);
        String slug = publish(owner,input).get("slug").asText();
        String path = "/api/v1/news/" + slug + "/entry";
        assertEquals(400,submit(player,slug,entry(1)));
        assertEquals(200,submit(player,slug,entry(2)));
        assertEquals(409,submit(outsider,slug,entry(2)));
        mvc.perform(delete(path).header("Authorization",player)).andExpect(status().isOk()).andExpect(jsonPath("$.registered").value(0));
        assertEquals(200,submit(outsider,slug,entry(2)));
        ((ObjectNode)input.path("event")).put("capacity",2).put("registrationDeadline",Instant.now().minusSeconds(1).toString());
        update(owner,slug,input);
        assertEquals(409,submit(player,slug,entry(2)));
        cancel(owner,slug);
        assertEquals(409,submit(player,slug,entry(2)));
        assertTrue(getJson(path,outsider).path("mine").isObject());
    }

    @Test
    void followersOptInAndUnfollowWithoutDuplicateInboxDelivery() throws Exception {
        var uri = "/api/v1/news/venues/" + venue + "/follow?enabled=";
        for (String token : List.of(player,outsider,peerStaff)) {
            mvc.perform(put(uri+"true").header("Authorization",token)).andExpect(status().isOk());
        }
        var muted = actors.get(peerStaff.substring(7)).userId();
        jdbc.update("UPDATE users SET in_app_notifications_enabled=false WHERE id=?",muted);
        var notice = match().put("category","NOTICE");
        publish(owner,notice);
        assertEquals(0,jdbc.queryForObject("SELECT count(*) FROM venue_news_delivery WHERE tenant_id=?",Integer.class,venue));
        var post = publish(staff,notice.put("notifyFollowers",true));
        mvc.perform(put(uri+"false").header("Authorization",outsider)).andExpect(status().isOk());
        assertEquals(2,jdbc.queryForObject("SELECT count(*) FROM venue_news_delivery WHERE tenant_id=?",Integer.class,venue));
        delivery.deliver();
        delivery.deliver();
        entityManager.flush();
        assertEquals(List.of(actors.get(player.substring(7)).userId()),jdbc.queryForList(
                "SELECT user_id FROM user_notifications WHERE category='VENUE_NEWS' AND entity_id=?", UUID.class, post.get("id").asText()));
    }

    @Test
    @Transactional(propagation=org.springframework.transaction.annotation.Propagation.NOT_SUPPORTED)
    void twoConcurrentSinglesForOnePlace() throws Exception {
        String slug = publish(owner,form("SINGLE",1,1)).get("slug").asText();
        var pool = java.util.concurrent.Executors.newFixedThreadPool(2);
        var gate = new java.util.concurrent.CyclicBarrier(2);
        try {
            var first = pool.submit(() -> { gate.await(); return submit(player,slug,entry(1)); });
            var second = pool.submit(() -> { gate.await(); return submit(outsider,slug,entry(1)); });
            assertEquals(java.util.Set.of(200,409), java.util.Set.of(first.get(),second.get()));
            assertEquals(1,getJson("/api/v1/news/"+slug,null).at("/event/registered").asInt());
        } finally {
            pool.shutdownNow();
            jdbc.update("DELETE FROM editorial_articles WHERE slug=?",slug);
            jdbc.update("DELETE FROM tenants WHERE id IN (?,?)",venue,otherVenue);
            actors.values().forEach(a -> jdbc.update("DELETE FROM users WHERE id=?",a.userId()));
        }
    }

    @Test
    void venueManagerManagesStaffPostsWhileOtherTenantsCannotSeeThem() throws Exception {
        var input = match();
        var created = publish(staff, input);
        String slug = created.path("slug").asText();
        assertTrue(containsSlug(getJson("/api/v1/news/managed", owner), slug));
        assertFalse(containsSlug(getJson("/api/v1/news/managed", outsider), slug));
        mvc.perform(get("/api/v1/news/managed")).andExpect(status().isUnauthorized());
        input.put("title", "Manager corrects the staff fixture");
        var updated = update(owner, slug, input);
        assertEquals(created.path("authorName"), updated.path("authorName"));
        assertEquals("Manager corrects the staff fixture", updated.path("title").asText());
        assertEquals("CANCELLED", cancel(owner, slug).at("/event/status").asText());
    }

    @Test
    void externalTournamentNeedsARegistrationChannel() throws Exception {
        var input = tournament();
        ((ObjectNode) input.path("event")).remove(List.of("contactPhone", "registrationUrl"));
        mvc.perform(post("/api/v1/news").header("Authorization", owner)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(input)))
                .andExpect(status().isBadRequest());
    }

    @Test
    void tournamentChangesNotifyEntrantsOnceEvenWithoutFollowingTheVenue() throws Exception {
        var input = form("SINGLE", 1, 4);
        var created = publish(staff, input);
        String slug = created.path("slug").asText();
        assertEquals(200, submit(player, slug, entry(1)));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM venue_news_followers WHERE tenant_id=?", Integer.class, venue));
        var event = (ObjectNode) input.path("event");
        event.put("courtName", "Court 2");
        update(owner, slug, input);
        update(owner, slug, input);
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM venue_event_updates WHERE article_id=?", Integer.class, created.path("id").asText()));
        delivery.deliver();
        delivery.deliver();
        entityManager.flush();
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM user_notifications WHERE category='VENUE_EVENT_UPDATE' AND entity_id=?", Integer.class, created.path("id").asText()));
        cancel(owner, slug);
        cancel(owner, slug);
        assertEquals(1, jdbc.queryForObject("SELECT count(*) FROM venue_event_updates WHERE article_id=? AND change_kind='CANCELLED'", Integer.class, created.path("id").asText()));
        delivery.deliver();
        entityManager.flush();
        assertEquals(2, jdbc.queryForObject("SELECT count(*) FROM user_notifications WHERE category='VENUE_EVENT_UPDATE' AND entity_id=?", Integer.class, created.path("id").asText()));
        assertEquals(0, jdbc.queryForObject("SELECT count(*) FROM venue_event_updates WHERE article_id=?", Integer.class, created.path("id").asText()));
    }

    private ObjectNode editorial() {
        ObjectNode input = json.createObjectNode();
        input.put("category", "COMMUNITY");
        input.put("title", "Tin tức cộng đồng tại cơ sở");
        input.put("sapo", "Thông tin được ban biên tập cung cấp.");
        input.put("heading", "Thông tin sự kiện");
        input.put("body", "Nội dung mô tả sự kiện do đơn vị tổ chức công bố.\nLiên hệ ban tổ chức để biết thêm chi tiết.");
        input.put("quote", "Cùng nhau xây dựng cộng đồng thể thao.");
        return input;
    }

    private ObjectNode match() {
        ObjectNode input = editorial();
        input.put("category", "MATCH");
        input.put("title", "Trận giao hữu cuối tuần");
        ObjectNode event = input.putObject("event");
        event.put("tenantId", venue.toString());
        event.put("sportName", "Football");
        event.put("startsAt", Instant.now().plusSeconds(86400).toString());
        event.put("endsAt", Instant.now().plusSeconds(93600).toString());
        event.put("registrationDeadline", Instant.now().plusSeconds(43200).toString());
        event.put("teamA", "Home XI");
        event.put("teamB", "Visiting XI");
        return input;
    }

    private ObjectNode tournament() {
        ObjectNode input = match();
        input.put("category", "TOURNAMENT");
        input.put("title", "Giải thể thao giao lưu cộng đồng");
        ObjectNode event = (ObjectNode) input.path("event");
        event.remove(List.of("teamA", "teamB"));
        event.put("sportName", "Pickleball");
        event.put("format", "Knockout");
        event.put("skillLevel", "Intermediate");
        event.put("contactPhone", "+84901234567");
        return input;
    }

    private JsonNode publish(String token, ObjectNode input) throws Exception {
        byte[] response = mvc.perform(post("/api/v1/news").header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(input)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsByteArray();
        return json.readTree(response);
    }

    private JsonNode update(String token, String slug, ObjectNode input) throws Exception {
        byte[] response = mvc.perform(put("/api/v1/news/" + slug).header("Authorization", token)
                .contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsBytes(input)))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        return json.readTree(response);
    }

    private JsonNode cancel(String token, String slug) throws Exception {
        byte[] response = mvc.perform(post("/api/v1/news/" + slug + "/cancel")
                .header("Authorization", token))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsByteArray();
        return json.readTree(response);
    }

    private JsonNode getJson(String path, String token) throws Exception {
        var request = get(path);
        if (token != null) request.header("Authorization", token);
        return json.readTree(mvc.perform(request).andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray());
    }

    private int articleCount(UUID author) {
        return jdbc.queryForObject("SELECT count(*) FROM editorial_articles WHERE author_user_id=?", Integer.class, author);
    }

    private UUID venue(String name, String address) {
        UUID id = UUID.randomUUID();
        jdbc.update("INSERT INTO tenants(id,code,name,address,status) VALUES(?,?,?,?,'ACTIVE')",
                id, "news_" + id, name, address);
        return id;
    }

    private UUID user() {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO users(id,username,email,password_hash,first_name,last_name,status)
                VALUES(?,?,?,'fixture-only','News','Publisher','ACTIVE')
                """, id, "news_" + id, id + "@example.test");
        return id;
    }

    private String actor(UUID userId, RoleGrant... roles) {
        String token = "news-fixture-" + UUID.randomUUID();
        actors.put(token, new SessionPrincipal(userId, "news-publisher", List.of(roles),
                Instant.now(), Instant.now().plusSeconds(3600)));
        return "Bearer " + token;
    }

    private boolean containsSlug(JsonNode articles, String slug) {
        for (JsonNode article : articles) if (slug.equals(article.path("slug").asText())) return true;
        return false;
    }

    private boolean containsVenue(JsonNode venues, UUID tenantId) {
        for (JsonNode item : venues) if (tenantId.toString().equals(item.path("tenantId").asText())) return true;
        return false;
    }
}
