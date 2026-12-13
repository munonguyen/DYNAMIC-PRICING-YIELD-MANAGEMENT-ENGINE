package com.yieldengine.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.stereotype.Repository;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class CommunityChatRepository {
    private final JdbcTemplate jdbc;

    private static final RowMapper<ContactRow> CONTACT_MAPPER = (rs, rowNum) -> new ContactRow(
            rs.getObject("id", UUID.class), rs.getString("username"), rs.getString("full_name"),
            rs.getString("avatar_url"), rs.getString("city"), instant(rs.getTimestamp("followed_at")));

    private static final RowMapper<ConversationRow> CONVERSATION_MAPPER = (rs, rowNum) -> new ConversationRow(
            rs.getObject("id", UUID.class), rs.getString("type"), rs.getString("name"),
            rs.getObject("created_by", UUID.class), instant(rs.getTimestamp("created_at")),
            instant(rs.getTimestamp("last_message_at")), rs.getString("last_message_body"), rs.getInt("unread_count"));

    private static final RowMapper<MessageRow> MESSAGE_MAPPER = (rs, rowNum) -> new MessageRow(
            rs.getObject("id", UUID.class), rs.getObject("conversation_id", UUID.class),
            rs.getObject("sender_user_id", UUID.class), rs.getString("sender_name"),
            rs.getString("sender_avatar_url"), rs.getString("body"), instant(rs.getTimestamp("created_at")));

    private static Instant instant(Timestamp timestamp) { return timestamp == null ? null : timestamp.toInstant(); }

    public boolean isActiveUser(UUID userId) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM users WHERE id = ? AND status = 'ACTIVE'", Integer.class, userId);
        return count != null && count > 0;
    }

    public boolean isFollowing(UUID followerId, UUID followedId) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM community_user_follows WHERE follower_id = ? AND followed_id = ?", Integer.class, followerId, followedId);
        return count != null && count > 0;
    }

    public void follow(UUID followerId, UUID followedId, Instant createdAt) {
        jdbc.update("""
                INSERT INTO community_user_follows (follower_id, followed_id, created_at)
                VALUES (?, ?, ?) ON CONFLICT (follower_id, followed_id) DO NOTHING
                """, followerId, followedId, Timestamp.from(createdAt));
    }

    public void unfollow(UUID followerId, UUID followedId) {
        jdbc.update("DELETE FROM community_user_follows WHERE follower_id = ? AND followed_id = ?", followerId, followedId);
    }

    public List<ContactRow> listFollowing(UUID userId) {
        return jdbc.query("""
                SELECT u.id, u.username::text AS username,
                       COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.username::text) AS full_name,
                       CASE WHEN pm.revision IS NULL THEN NULL ELSE
                           '/api/v1/community/profiles/' || u.id || '/media/AVATAR/' || pm.revision END AS avatar_url,
                       u.city, f.created_at AS followed_at
                FROM community_user_follows f
                JOIN users u ON u.id = f.followed_id AND u.status = 'ACTIVE'
                LEFT JOIN user_profile_media pm ON pm.user_id = u.id AND pm.kind = 'AVATAR'
                WHERE f.follower_id = ?
                ORDER BY f.created_at DESC, u.id
                """, CONTACT_MAPPER, userId);
    }

    public Optional<ContactRow> findContact(UUID userId) {
        return jdbc.query("""
                SELECT u.id, u.username::text AS username,
                       COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.username::text) AS full_name,
                       CASE WHEN pm.revision IS NULL THEN NULL ELSE
                           '/api/v1/community/profiles/' || u.id || '/media/AVATAR/' || pm.revision END AS avatar_url,
                       u.city, NULL::timestamptz AS followed_at
                FROM users u
                LEFT JOIN user_profile_media pm ON pm.user_id = u.id AND pm.kind = 'AVATAR'
                WHERE u.id = ? AND u.status = 'ACTIVE'
                """, CONTACT_MAPPER, userId).stream().findFirst();
    }

    public UUID openDirect(UUID conversationId, UUID firstUser, UUID secondUser, UUID createdBy, Instant now) {
        jdbc.update("""
                INSERT INTO community_chat_conversations (id, type, created_by, direct_user_a, direct_user_b, created_at)
                VALUES (?, 'DIRECT', ?, LEAST(?, ?), GREATEST(?, ?), ?)
                ON CONFLICT (direct_user_a, direct_user_b) WHERE type = 'DIRECT' DO NOTHING
                """, conversationId, createdBy, firstUser, secondUser, firstUser, secondUser, Timestamp.from(now));
        UUID result = jdbc.queryForObject("""
                SELECT id FROM community_chat_conversations
                WHERE type = 'DIRECT' AND direct_user_a = LEAST(?, ?) AND direct_user_b = GREATEST(?, ?)
                """, UUID.class, firstUser, secondUser, firstUser, secondUser);
        upsertActiveMember(result, firstUser, "MEMBER", now);
        upsertActiveMember(result, secondUser, "MEMBER", now);
        return result;
    }

    public UUID createGroup(UUID conversationId, String name, UUID createdBy, List<UUID> memberIds, Instant now) {
        jdbc.update("""
                INSERT INTO community_chat_conversations (id, type, name, created_by, created_at)
                VALUES (?, 'GROUP', ?, ?, ?)
                """, conversationId, name, createdBy, Timestamp.from(now));
        upsertActiveMember(conversationId, createdBy, "OWNER", now);
        for (UUID memberId : memberIds) upsertActiveMember(conversationId, memberId, "MEMBER", now);
        return conversationId;
    }

    private void upsertActiveMember(UUID conversationId, UUID userId, String role, Instant now) {
        jdbc.update("""
                INSERT INTO community_chat_members (conversation_id, user_id, member_role, joined_at)
                VALUES (?, ?, ?, ?)
                ON CONFLICT (conversation_id, user_id) DO UPDATE
                SET left_at = NULL, joined_at = CASE WHEN community_chat_members.left_at IS NULL
                    THEN community_chat_members.joined_at ELSE EXCLUDED.joined_at END
                """, conversationId, userId, role, Timestamp.from(now));
    }

    public boolean isActiveMember(UUID conversationId, UUID userId) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM community_chat_members WHERE conversation_id = ? AND user_id = ? AND left_at IS NULL", Integer.class, conversationId, userId);
        return count != null && count > 0;
    }

    public boolean conversationExists(UUID conversationId) {
        Integer count = jdbc.queryForObject("SELECT count(*) FROM community_chat_conversations WHERE id = ?", Integer.class, conversationId);
        return count != null && count > 0;
    }

    public List<ConversationRow> listConversations(UUID userId) {
        return jdbc.query("""
                SELECT c.id, c.type, c.name, c.created_by, c.created_at, c.last_message_at,
                       (SELECT msg.body FROM community_chat_messages msg WHERE msg.conversation_id = c.id
                        ORDER BY msg.created_at DESC, msg.id DESC LIMIT 1) AS last_message_body,
                       (SELECT count(*) FROM community_chat_messages unread
                        WHERE unread.conversation_id = c.id AND unread.sender_user_id <> m.user_id
                          AND unread.created_at > COALESCE(m.last_read_at, m.joined_at)) AS unread_count
                FROM community_chat_conversations c
                JOIN community_chat_members m ON m.conversation_id = c.id
                WHERE m.user_id = ? AND m.left_at IS NULL
                ORDER BY c.last_message_at DESC NULLS LAST, c.created_at DESC, c.id DESC
                """, CONVERSATION_MAPPER, userId);
    }

    public Optional<ConversationRow> findConversation(UUID conversationId, UUID viewerId) {
        return jdbc.query("""
                SELECT c.id, c.type, c.name, c.created_by, c.created_at, c.last_message_at,
                       (SELECT msg.body FROM community_chat_messages msg WHERE msg.conversation_id = c.id
                        ORDER BY msg.created_at DESC, msg.id DESC LIMIT 1) AS last_message_body,
                       (SELECT count(*) FROM community_chat_messages unread
                        WHERE unread.conversation_id = c.id AND unread.sender_user_id <> m.user_id
                          AND unread.created_at > COALESCE(m.last_read_at, m.joined_at)) AS unread_count
                FROM community_chat_conversations c
                JOIN community_chat_members m ON m.conversation_id = c.id
                WHERE c.id = ? AND m.user_id = ? AND m.left_at IS NULL
                """, CONVERSATION_MAPPER, conversationId, viewerId).stream().findFirst();
    }

    public List<ContactRow> listMembers(UUID conversationId) {
        return jdbc.query("""
                SELECT u.id, u.username::text AS username,
                       COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.username::text) AS full_name,
                       CASE WHEN pm.revision IS NULL THEN NULL ELSE
                           '/api/v1/community/profiles/' || u.id || '/media/AVATAR/' || pm.revision END AS avatar_url,
                       u.city, NULL::timestamptz AS followed_at
                FROM community_chat_members cm
                JOIN users u ON u.id = cm.user_id AND u.status = 'ACTIVE'
                LEFT JOIN user_profile_media pm ON pm.user_id = u.id AND pm.kind = 'AVATAR'
                WHERE cm.conversation_id = ? AND cm.left_at IS NULL
                ORDER BY CASE cm.member_role WHEN 'OWNER' THEN 0 ELSE 1 END, cm.joined_at, u.id
                """, CONTACT_MAPPER, conversationId);
    }

    public List<UUID> listActiveMemberIds(UUID conversationId) {
        return jdbc.query("""
                SELECT user_id FROM community_chat_members
                WHERE conversation_id = ? AND left_at IS NULL
                ORDER BY user_id
                """, (rs, rowNum) -> rs.getObject("user_id", UUID.class), conversationId);
    }

    public List<MessageRow> listMessages(UUID conversationId, int limit) {
        return jdbc.query("""
                SELECT msg.id, msg.conversation_id, msg.sender_user_id,
                       COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.username::text) AS sender_name,
                       CASE WHEN pm.revision IS NULL THEN NULL ELSE
                           '/api/v1/community/profiles/' || u.id || '/media/AVATAR/' || pm.revision END AS sender_avatar_url,
                       msg.body, msg.created_at
                FROM community_chat_messages msg
                JOIN users u ON u.id = msg.sender_user_id
                LEFT JOIN user_profile_media pm ON pm.user_id = u.id AND pm.kind = 'AVATAR'
                WHERE msg.conversation_id = ?
                ORDER BY msg.created_at DESC, msg.id DESC LIMIT ?
                """, MESSAGE_MAPPER, conversationId, limit).stream().sorted((a, b) -> {
                    int byTime = a.createdAt().compareTo(b.createdAt());
                    return byTime != 0 ? byTime : a.id().compareTo(b.id());
                }).toList();
    }

    public MessageRow insertMessage(UUID messageId, UUID conversationId, UUID senderId, String body, Instant now) {
        jdbc.update("INSERT INTO community_chat_messages (id, conversation_id, sender_user_id, body, created_at) VALUES (?, ?, ?, ?, ?)",
                messageId, conversationId, senderId, body, Timestamp.from(now));
        jdbc.update("UPDATE community_chat_conversations SET last_message_at = ? WHERE id = ?", Timestamp.from(now), conversationId);
        jdbc.update("UPDATE community_chat_members SET last_read_at = ? WHERE conversation_id = ? AND user_id = ? AND left_at IS NULL",
                Timestamp.from(now), conversationId, senderId);
        return jdbc.queryForObject("""
                SELECT msg.id, msg.conversation_id, msg.sender_user_id,
                       COALESCE(NULLIF(trim(concat_ws(' ', u.first_name, u.last_name)), ''), u.username::text) AS sender_name,
                       CASE WHEN pm.revision IS NULL THEN NULL ELSE
                           '/api/v1/community/profiles/' || u.id || '/media/AVATAR/' || pm.revision END AS sender_avatar_url,
                       msg.body, msg.created_at
                FROM community_chat_messages msg
                JOIN users u ON u.id = msg.sender_user_id
                LEFT JOIN user_profile_media pm ON pm.user_id = u.id AND pm.kind = 'AVATAR'
                WHERE msg.id = ?
                """, MESSAGE_MAPPER, messageId);
    }

    public void markRead(UUID conversationId, UUID userId, Instant readAt) {
        jdbc.update("UPDATE community_chat_members SET last_read_at = GREATEST(COALESCE(last_read_at, joined_at), ?) WHERE conversation_id = ? AND user_id = ? AND left_at IS NULL",
                Timestamp.from(readAt), conversationId, userId);
    }

    public void leave(UUID conversationId, UUID userId, Instant leftAt) {
        jdbc.update("UPDATE community_chat_members SET left_at = ? WHERE conversation_id = ? AND user_id = ? AND left_at IS NULL",
                Timestamp.from(leftAt), conversationId, userId);
    }

    public record ContactRow(UUID id, String username, String fullName, String avatarUrl, String city, Instant followedAt) {}
    public record ConversationRow(UUID id, String type, String name, UUID createdBy, Instant createdAt,
                                  Instant lastMessageAt, String lastMessageBody, int unreadCount) {}
    public record MessageRow(UUID id, UUID conversationId, UUID senderUserId, String senderName,
                             String senderAvatarUrl, String body, Instant createdAt) {}
}
