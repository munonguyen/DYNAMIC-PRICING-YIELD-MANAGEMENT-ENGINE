package com.yieldengine.communitychat;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.controller.publicapi.PublicUserProfileController;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.record.security.RoleGrant;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.security.AuthContext;
import com.yieldengine.service.CommunityChatService;
import com.yieldengine.utils.CommunityRateLimiter;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

@SpringBootTest(properties = {
        "spring.config.import=optional:file:/tmp/arena-community-chat-no-env.properties",
        "app.mongodb.enabled=false",
        "elasticsearch.enabled=false",
        "management.health.mail.enabled=false",
        "arenapulse.chat-socket.url="
})
@ActiveProfiles("test")
@Transactional
class CommunityChatPostgresIntegrationTest {
    // The test profile provisions PostgreSQL via jdbc:tc, or the QA runner supplies a disposable DB.
    @Autowired JdbcTemplate jdbc;
    @Autowired CommunityChatService chat;
    @Autowired PublicUserProfileController profiles;
    @Autowired ObjectMapper mapper;
    @MockBean CommunityRateLimiter rateLimiter;

    private UUID sender;
    private UUID followedOne;
    private UUID followedTwo;
    private UUID outsider;

    @BeforeEach
    void createUsersAndSetActor() {
        sender = createUser("sender");
        followedOne = createUser("followed_one");
        followedTwo = createUser("followed_two");
        outsider = createUser("outsider");
        setActor(sender);
    }

    @AfterEach
    void clearActor() {
        AuthContext.clear();
    }

    @Test
    void followStatusIsViewerSpecificAndKeepsTheFlatPublicProfile() {
        chat.follow(followedOne);
        var response = profiles.profile(followedOne);
        var profile = mapper.valueToTree(response.getBody());
        assertEquals(followedOne.toString(), profile.path("id").asText());
        assertTrue(profile.path("isFollowing").asBoolean());
        assertEquals("no-store", response.getHeaders().getCacheControl());
        setActor(outsider);
        assertTrue(mapper.valueToTree(profiles.profile(followedOne).getBody()).path("isFollowing").isMissingNode());
    }

    @Test
    void v68SupportsFollowGatedDirectAndUnreadGroupMessaging() {
        chat.follow(followedOne);
        chat.follow(followedTwo);
        assertTrue(chat.isFollowing(sender, followedOne));

        var direct = chat.openDirect(followedOne);
        assertEquals("DIRECT", direct.type());
        assertEquals("followed_one Player", direct.name());
        assertEquals(2, direct.members().size());
        chat.sendMessage(direct.id(), "Meet at 7?");
        setActor(followedOne);
        assertEquals("Meet at 7?", chat.listMessages(direct.id(), 50).get(0).body());
        chat.sendMessage(direct.id(), "Yes");
        chat.follow(sender);
        assertEquals(direct.id(), chat.openDirect(sender).id());
        setActor(sender);
        assertEquals("Yes", chat.listMessages(direct.id(), 50).get(1).body());

        var group = chat.createGroup("Evening crew", List.of(followedOne, followedTwo));
        assertEquals("GROUP", group.type());
        assertEquals("Evening crew", group.name());
        assertEquals(3, group.members().size());

        chat.sendMessage(group.id(), "Court is booked for 7pm");
        setActor(followedOne);
        var unread = chat.listConversations().stream()
                .filter(item -> item.id().equals(group.id())).findFirst().orElseThrow();
        assertEquals(1, unread.unreadCount());
        var messages = chat.listMessages(group.id(), 50);
        assertEquals(1, messages.size());
        assertEquals("Court is booked for 7pm", messages.get(0).body());
        var read = chat.listConversations().stream()
                .filter(item -> item.id().equals(group.id())).findFirst().orElseThrow();
        assertEquals(0, read.unreadCount());
        chat.leaveConversation(group.id());
        assertThrows(ForbiddenAccessException.class, () -> chat.checkConversationAccess(group.id()));
    }

    @Test
    void unfollowedPeopleCannotStartDirectChatsOrJoinGroups() {
        assertThrows(ForbiddenAccessException.class, () -> chat.openDirect(outsider));
        chat.follow(followedOne);
        assertThrows(ForbiddenAccessException.class,
                () -> chat.createGroup("Invalid invite", List.of(followedOne, outsider)));
    }

    @Test
    void onlyActiveConversationMembersMayReadOrJoinSocketRoom() {
        chat.follow(followedOne);
        var direct = chat.openDirect(followedOne);
        setActor(outsider);
        assertThrows(ForbiddenAccessException.class, () -> chat.checkConversationAccess(direct.id()));
        assertThrows(ForbiddenAccessException.class, () -> chat.listMessages(direct.id(), 50));
    }

    private UUID createUser(String username) {
        UUID id = UUID.randomUUID();
        jdbc.update("""
                INSERT INTO users (id, username, email, password_hash, first_name, last_name, status)
                VALUES (?, ?, ?, 'test-only-hash', ?, 'Player', 'ACTIVE')
                """, id, "community_" + username + "_" + id, id + "@example.test", username);
        return id;
    }

    private void setActor(UUID userId) {
        AuthContext.set(new SessionPrincipal(userId, "community-test", List.of(
                new RoleGrant("USER", "PLATFORM", null)), Instant.now(), Instant.now().plusSeconds(3600)), "test-session");
    }
}
