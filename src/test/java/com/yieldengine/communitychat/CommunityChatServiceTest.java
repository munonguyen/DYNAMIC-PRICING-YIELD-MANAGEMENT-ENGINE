package com.yieldengine.communitychat;

import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.repository.CommunityChatRepository;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.service.ChatSocketNotifier;
import com.yieldengine.service.CommunityChatService;
import com.yieldengine.utils.CommunityRateLimiter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.context.ApplicationEventPublisher;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.mockito.ArgumentCaptor.forClass;

class CommunityChatServiceTest {
    private CommunityChatRepository repository;
    private RbacGuard rbac;
    private CommunityRateLimiter rateLimiter;
    private ApplicationEventPublisher events;
    private CommunityChatService service;
    private UUID actorId;

    @BeforeEach
    void setUp() {
        repository = mock(CommunityChatRepository.class);
        rbac = mock(RbacGuard.class);
        rateLimiter = mock(CommunityRateLimiter.class);
        events = mock(ApplicationEventPublisher.class);
        service = new CommunityChatService(repository, rbac, rateLimiter, events);
        actorId = UUID.randomUUID();
        when(rbac.requireAuthenticated()).thenReturn(new SessionPrincipal(actorId, "player", List.of(), Instant.now(), Instant.now().plusSeconds(3600)));
        when(repository.isActiveUser(actorId)).thenReturn(true);
    }

    @Test
    void directMessageRequiresFollowingRecipient() {
        UUID recipient = UUID.randomUUID();
        when(repository.isActiveUser(recipient)).thenReturn(true);
        when(repository.isFollowing(actorId, recipient)).thenReturn(false);

        assertThrows(ForbiddenAccessException.class, () -> service.openDirect(recipient));
        verify(repository, never()).openDirect(any(), any(), any(), any(), any());
    }

    @Test
    void groupMembersMustBeFollowedByCreator() {
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        when(repository.isActiveUser(first)).thenReturn(true);
        when(repository.isActiveUser(second)).thenReturn(true);
        when(repository.isFollowing(actorId, first)).thenReturn(true);
        when(repository.isFollowing(actorId, second)).thenReturn(false);

        assertThrows(ForbiddenAccessException.class, () -> service.createGroup("Badminton crew", List.of(first, second)));
        verify(repository, never()).createGroup(any(), anyString(), any(), any(), any());
    }

    @Test
    void groupRequiresAtLeastTwoInvitedMembers() {
        UUID onlyFriend = UUID.randomUUID();

        assertThrows(IllegalArgumentException.class, () -> service.createGroup("One friend", List.of(onlyFriend)));
        verify(repository, never()).createGroup(any(), anyString(), any(), any(), any());
    }

    @Test
    void groupCreationNotifiesAllMembersInbox() {
        UUID first = UUID.randomUUID();
        UUID second = UUID.randomUUID();
        Instant createdAt = Instant.now();
        when(repository.isActiveUser(first)).thenReturn(true);
        when(repository.isActiveUser(second)).thenReturn(true);
        when(repository.isFollowing(actorId, first)).thenReturn(true);
        when(repository.isFollowing(actorId, second)).thenReturn(true);
        when(repository.findConversation(any(), org.mockito.ArgumentMatchers.eq(actorId))).thenAnswer(call -> Optional.of(
                new CommunityChatRepository.ConversationRow(call.getArgument(0), "GROUP", "Evening Crew", actorId,
                        createdAt, null, null, 0)));
        when(repository.listMembers(any())).thenReturn(List.of(
                new CommunityChatRepository.ContactRow(actorId, "owner", "Owner", null, null, null),
                new CommunityChatRepository.ContactRow(first, "first", "First", null, null, null),
                new CommunityChatRepository.ContactRow(second, "second", "Second", null, null, null)));
        when(repository.listActiveMemberIds(any())).thenReturn(List.of(actorId, first, second));

        var result = service.createGroup(" Evening Crew ", List.of(first, second));

        assertEquals("Evening Crew", result.name());
        var event = forClass(ChatSocketNotifier.CommunityConversationCreated.class);
        verify(events).publishEvent(event.capture());
        assertEquals(List.of(actorId, first, second), event.getValue().participantUserIds());
    }

    @Test
    void sendingPersistsAndBroadcastsToConversationParticipants() {
        UUID conversationId = UUID.randomUUID();
        UUID recipientId = UUID.randomUUID();
        UUID messageId = UUID.randomUUID();
        Instant createdAt = Instant.now();
        when(repository.conversationExists(conversationId)).thenReturn(true);
        when(repository.isActiveMember(conversationId, actorId)).thenReturn(true);
        when(repository.insertMessage(any(), org.mockito.ArgumentMatchers.eq(conversationId),
                org.mockito.ArgumentMatchers.eq(actorId), org.mockito.ArgumentMatchers.eq("Hello"), any()))
                .thenReturn(new CommunityChatRepository.MessageRow(messageId, conversationId, actorId,
                        "Player One", null, "Hello", createdAt));
        when(repository.listActiveMemberIds(conversationId)).thenReturn(List.of(actorId, recipientId));

        var result = service.sendMessage(conversationId, "  Hello  ");

        assertEquals("Hello", result.body());
        verify(events).publishEvent(any(ChatSocketNotifier.CommunityMessageCommitted.class));
    }

    @Test
    void socketAccessRequiresActiveMembership() {
        UUID conversationId = UUID.randomUUID();
        when(repository.conversationExists(conversationId)).thenReturn(true);
        when(repository.isActiveMember(conversationId, actorId)).thenReturn(false);

        assertThrows(ForbiddenAccessException.class, () -> service.checkConversationAccess(conversationId));
    }
}
