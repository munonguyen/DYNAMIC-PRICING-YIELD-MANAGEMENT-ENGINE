package com.yieldengine.communitychat;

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
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.annotation.Transactional;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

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
@Testcontainers(disabledWithoutDocker = true)
class CommunityChatPostgresIntegrationTest {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine");

    @DynamicPropertySource
    static void registerPostgres(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
    }

    @Autowired JdbcTemplate jdbc;
    @Autowired CommunityChatService chat;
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
    void v68SupportsFollowGatedDirectAndUnreadGroupMessaging() {
        chat.follow(followedOne);
        chat.follow(followedTwo);
        assertTrue(chat.isFollowing(sender, followedOne));

        var direct = chat.openDirect(followedOne);
        assertEquals("DIRECT", direct.type());
        assertEquals("followed_one", direct.name());
        assertEquals(2, direct.members().size());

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
