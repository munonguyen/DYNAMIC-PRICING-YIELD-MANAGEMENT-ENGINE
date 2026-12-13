package com.yieldengine.service;

import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.id.UuidV7;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.repository.CommunityChatRepository;
import com.yieldengine.repository.CommunityChatRepository.ContactRow;
import com.yieldengine.repository.CommunityChatRepository.ConversationRow;
import com.yieldengine.repository.CommunityChatRepository.MessageRow;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.utils.CommunityRateLimiter;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class CommunityChatService {
    private static final int MAX_GROUP_MEMBERS_EXCLUDING_CREATOR = 49;
    private static final int MAX_MESSAGE_LENGTH = 4000;

    private final CommunityChatRepository repository;
    private final RbacGuard rbacGuard;
    private final CommunityRateLimiter rateLimiter;
    private final ApplicationEventPublisher events;

    @Transactional
    public FollowResult follow(UUID followedUserId) {
        SessionPrincipal actor = requireActiveActor();
        if (actor.userId().equals(followedUserId)) {
            throw new IllegalArgumentException("Bạn không thể theo dõi chính mình.");
        }
        requireActiveUser(followedUserId);
        rateLimiter.checkAllowed(actor.userId(), "community_follow", 80, Duration.ofHours(1));
        repository.follow(actor.userId(), followedUserId, Instant.now());
        return new FollowResult(true);
    }

    @Transactional
    public FollowResult unfollow(UUID followedUserId) {
        SessionPrincipal actor = requireActiveActor();
        if (actor.userId().equals(followedUserId)) {
            throw new IllegalArgumentException("Bạn không thể bỏ theo dõi chính mình.");
        }
        requireActiveUser(followedUserId);
        repository.unfollow(actor.userId(), followedUserId);
        return new FollowResult(false);
    }

    @Transactional(readOnly = true)
    public boolean isFollowing(UUID followerId, UUID followedId) {
        return followerId != null && followedId != null && repository.isFollowing(followerId, followedId);
    }

    @Transactional(readOnly = true)
    public List<Contact> listFollowing() {
        SessionPrincipal actor = requireActiveActor();
        return repository.listFollowing(actor.userId()).stream().map(CommunityChatService::contact).toList();
    }

    @Transactional
    public ConversationSummary openDirect(UUID recipientUserId) {
        SessionPrincipal actor = requireActiveActor();
        if (actor.userId().equals(recipientUserId)) {
            throw new IllegalArgumentException("Không thể tạo cuộc trò chuyện với chính mình.");
        }
        requireActiveUser(recipientUserId);
        if (!repository.isFollowing(actor.userId(), recipientUserId)) {
            throw new ForbiddenAccessException(Messages.get("booking.chat_forbidden_user"));
        }
        rateLimiter.checkAllowed(actor.userId(), "community_chat_open", 60, Duration.ofHours(1));
        UUID id = repository.openDirect(UuidV7.next(), actor.userId(), recipientUserId, actor.userId(), Instant.now());
        return findSummary(id, actor.userId());
    }

    @Transactional
    public ConversationSummary createGroup(String requestedName, List<UUID> requestedMembers) {
        SessionPrincipal actor = requireActiveActor();
        String name = requestedName == null ? "" : requestedName.trim();
        if (name.isEmpty() || name.length() > 80) {
            throw new IllegalArgumentException("Tên nhóm phải có từ 1 đến 80 ký tự.");
        }
        if (requestedMembers == null || requestedMembers.size() < 2
                || requestedMembers.size() > MAX_GROUP_MEMBERS_EXCLUDING_CREATOR) {
            throw new IllegalArgumentException("Nhóm cần từ 2 đến 49 người được mời.");
        }
        List<UUID> members = new ArrayList<>(new LinkedHashSet<>(requestedMembers));
        if (members.size() != requestedMembers.size() || members.contains(actor.userId())) {
            throw new IllegalArgumentException("Danh sách thành viên không hợp lệ.");
        }
        for (UUID memberId : members) {
            requireActiveUser(memberId);
            if (!repository.isFollowing(actor.userId(), memberId)) {
                throw new ForbiddenAccessException(Messages.get("booking.chat_forbidden_user"));
            }
        }
        rateLimiter.checkAllowed(actor.userId(), "community_chat_group", 20, Duration.ofHours(1));
        Instant now = Instant.now();
        UUID id = UuidV7.next();
        repository.createGroup(id, name, actor.userId(), members, now);
        events.publishEvent(new ChatSocketNotifier.CommunityConversationCreated(
                id, repository.listActiveMemberIds(id)));
        return findSummary(id, actor.userId());
    }

    @Transactional(readOnly = true)
    public List<ConversationSummary> listConversations() {
        SessionPrincipal actor = requireActiveActor();
        return repository.listConversations(actor.userId()).stream()
                .map(row -> summary(row, actor.userId())).toList();
    }

    @Transactional
    public List<CommunityMessage> listMessages(UUID conversationId, int requestedLimit) {
        SessionPrincipal actor = requireActiveActor();
        requireMember(conversationId, actor.userId());
        int limit = Math.max(1, Math.min(100, requestedLimit));
        List<CommunityMessage> messages = repository.listMessages(conversationId, limit).stream()
                .map(CommunityChatService::message).toList();
        repository.markRead(conversationId, actor.userId(), Instant.now());
        return messages;
    }

    @Transactional
    public CommunityMessage sendMessage(UUID conversationId, String requestedBody) {
        SessionPrincipal actor = requireActiveActor();
        requireMember(conversationId, actor.userId());
        String body = requestedBody == null ? "" : requestedBody.trim();
        if (body.isEmpty() || body.length() > MAX_MESSAGE_LENGTH) {
            throw new IllegalArgumentException("Tin nhắn phải có từ 1 đến 4000 ký tự.");
        }
        rateLimiter.checkAllowed(actor.userId(), "community_chat_send", 90, Duration.ofMinutes(1));
        Instant now = Instant.now();
        MessageRow row = repository.insertMessage(UuidV7.next(), conversationId, actor.userId(), body, now);
        CommunityMessage result = message(row);
        events.publishEvent(new ChatSocketNotifier.CommunityMessageCommitted(
                result.conversationId(), result.id().id(), result.id().createdAt(), result.senderUserId(),
                result.senderName(), result.senderAvatarUrl(), repository.listActiveMemberIds(conversationId), result.body()));
        return result;
    }

    @Transactional
    public void leaveConversation(UUID conversationId) {
        SessionPrincipal actor = requireActiveActor();
        requireMember(conversationId, actor.userId());
        repository.leave(conversationId, actor.userId(), Instant.now());
    }

    @Transactional(readOnly = true)
    public boolean conversationExists(UUID conversationId) {
        return repository.conversationExists(conversationId);
    }

    @Transactional(readOnly = true)
    public void checkConversationAccess(UUID conversationId) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        if (!repository.conversationExists(conversationId)) {
            throw new ResourceNotFoundException("Conversation not found.");
        }
        if (!repository.isActiveMember(conversationId, actor.userId())) {
            throw new ForbiddenAccessException(Messages.get("booking.chat_forbidden_user"));
        }
    }

    private ConversationSummary findSummary(UUID conversationId, UUID viewerId) {
        ConversationRow row = repository.findConversation(conversationId, viewerId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found."));
        return summary(row, viewerId);
    }

    private ConversationSummary summary(ConversationRow row, UUID viewerId) {
        List<Contact> members = repository.listMembers(row.id()).stream().map(CommunityChatService::contact).toList();
        String name = row.name();
        if ("DIRECT".equals(row.type())) {
            name = members.stream().filter(member -> !member.id().equals(viewerId))
                    .map(Contact::fullName).findFirst().orElse("Direct message");
        }
        return new ConversationSummary(row.id(), row.type(), name, row.createdBy(), row.createdAt(),
                row.lastMessageAt(), row.lastMessageBody(), row.unreadCount(), members);
    }

    private void requireMember(UUID conversationId, UUID userId) {
        if (!repository.conversationExists(conversationId)) {
            throw new ResourceNotFoundException("Conversation not found.");
        }
        if (!repository.isActiveMember(conversationId, userId)) {
            throw new ForbiddenAccessException(Messages.get("booking.chat_forbidden_user"));
        }
    }

    private SessionPrincipal requireActiveActor() {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        requireActiveUser(actor.userId());
        return actor;
    }

    private void requireActiveUser(UUID userId) {
        if (userId == null || !repository.isActiveUser(userId)) {
            throw new ResourceNotFoundException(Messages.get("social_profile.user_not_found"));
        }
    }

    private static Contact contact(ContactRow row) {
        return new Contact(row.id(), row.username(), row.fullName(), row.avatarUrl(), row.city(), row.followedAt());
    }

    private static CommunityMessage message(MessageRow row) {
        return new CommunityMessage(new MessageId(row.id(), row.createdAt()), row.conversationId(), row.senderUserId(),
                row.senderName(), row.senderAvatarUrl(), "USER", row.body());
    }

    public record FollowResult(boolean following) {}
    public record Contact(UUID id, String username, String fullName, String avatarUrl, String city, Instant followedAt) {}
    public record ConversationSummary(UUID id, String type, String name, UUID createdBy, Instant createdAt,
                                      Instant lastMessageAt, String lastMessageBody, int unreadCount, List<Contact> members) {}
    public record MessageId(UUID id, Instant createdAt) {}
    public record CommunityMessage(MessageId id, UUID conversationId, UUID senderUserId, String senderName,
                                   String senderAvatarUrl, String senderRole, String body) {}
}
