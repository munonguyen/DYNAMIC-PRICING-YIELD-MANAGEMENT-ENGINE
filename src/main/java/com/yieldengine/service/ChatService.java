package com.yieldengine.service;

import com.yieldengine.record.ops.ConversationSummaryResponse;
import com.yieldengine.record.ops.OpenConversationRequest;
import com.yieldengine.record.ops.SendMessageRequest;
import com.yieldengine.entity.*;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.repository.BookingRepository;
import com.yieldengine.repository.ConversationReadRepository;
import com.yieldengine.repository.ConversationRepository;
import com.yieldengine.repository.MessageRepository;
import com.yieldengine.repository.TenantRepository;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.utils.CommonTextAndPageUtils;
import com.yieldengine.validate.AuthAndRbacValidator;
import com.yieldengine.validate.BookingAndOpsValidator;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Collections;
import java.util.ArrayList;
import java.util.UUID;

@Service
@RequiredArgsConstructor
public class ChatService {

    private final ConversationRepository conversationRepository;
    private final MessageRepository messageRepository;
    private final ConversationReadRepository conversationReadRepository;
    private final TenantRepository tenantRepository;
    private final BookingRepository bookingRepository;
    private final RbacGuard rbacGuard;
    private final AuthAndRbacValidator authValidator;
    private final BookingAndOpsValidator bookingValidator;
    private final ApplicationEventPublisher events;
    private final JdbcTemplate jdbcTemplate;

    @Transactional
    public Conversation openOrGetConversation(OpenConversationRequest request) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        authValidator.validateVenueExists(request.tenantId());

        if (request.bookingId() != null) {
            var booking = bookingRepository.findById(request.bookingId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn đặt sân."));
            if (!actor.userId().equals(booking.getUserId()) || !request.tenantId().equals(booking.getTenant().getId())) {
                throw new ForbiddenAccessException("Cuộc trao đổi phải thuộc đơn và cơ sở của khách.");
            }
        }
        conversationRepository.insertIfAbsent(UUID.randomUUID(), request.tenantId(), actor.userId(), request.bookingId());
        return conversationRepository.findThread(request.tenantId(), actor.userId(), request.bookingId()).orElseThrow();
    }

    @Transactional
    public Message sendMessage(UUID conversationId, SendMessageRequest request) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        Conversation conv = loadConversation(conversationId);
        Tenant tenant = loadVenue(conv.getTenantId());

        String senderRole = bookingValidator.validateAndResolveChatSenderRole(actor, conv, tenant);
        Instant now = Instant.now();

        Message msg = messageRepository.save(Message.builder()
                .id(new MessageId(UUID.randomUUID(), now))
                .conversationId(conv.getId())
                .senderUserId(actor.userId())
                .senderRole(senderRole)
                .body(request.body().trim())
                .build());

        conv.setLastMessageAt(now);
        conversationRepository.save(conv);
        markRead(conv.getId(), actor.userId(), now);
        events.publishEvent(new ChatSocketNotifier.MessageCommitted(conv.getId(), conv.getTenantId(),
                conv.getUserId(), msg.getId().getId(), msg.getId().getCreatedAt(), msg.getSenderUserId(),
                msg.getSenderRole(), msg.getBody()));

        return msg;
    }

    @Transactional
    public List<Message> getMessages(UUID conversationId, int limit) {
        SessionPrincipal actor = requireConversationReader(conversationId);

        var messages = new ArrayList<>(messageRepository.findByConversationIdOrderByIdCreatedAtDescIdIdDesc(
                conversationId,
                CommonTextAndPageUtils.boundedPageable(0, limit, 200)
        ));
        if (!messages.isEmpty()) markRead(conversationId, actor.userId(), messages.get(0).getId().getCreatedAt());
        Collections.reverse(messages);
        return messages;
    }

    @Transactional(readOnly = true)
    public List<Conversation> listMyConversations(UUID venueTenantId, int page, int size) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        var pagination = CommonTextAndPageUtils.boundedPageable(page, size, 100);
        if (venueTenantId != null) {
            bookingValidator.validateVenueConversationListAccess(actor, venueTenantId);
            return conversationRepository.findByTenantIdOrderByLastMessageAtDesc(venueTenantId, pagination);
        }
        return conversationRepository.findByUserIdOrderByLastMessageAtDesc(actor.userId(), pagination);
    }

    @Transactional(readOnly = true)
    public List<ConversationSummaryResponse> listConversationSummaries(UUID venueTenantId, int page, int size) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        var pagination = CommonTextAndPageUtils.boundedPageable(page, size, 100);
        if (venueTenantId != null) {
            bookingValidator.validateVenueConversationListAccess(actor, venueTenantId);
        }
        String scopeClause = venueTenantId != null ? "WHERE c.tenant_id = ?" : "WHERE c.user_id = ?";
        UUID scopeId = venueTenantId != null ? venueTenantId : actor.userId();

        String sql = """
            SELECT c.id, c.tenant_id, t.name AS venue_name, c.user_id, c.booking_id, c.status, c.last_message_at,
                   COALESCE(NULLIF(BTRIM(CONCAT_WS(' ', u.first_name, u.last_name)), ''), u.username, 'Khách đặt sân') AS customer_name,
                   COALESCE(u.phone, '') AS customer_phone,
                   lm.body AS last_message_body,
                   lm.sender_role AS last_sender_role,
                   COALESCE((
                       SELECT COUNT(*)
                       FROM messages m
                       LEFT JOIN conversation_reads cr ON cr.conversation_id = m.conversation_id AND cr.user_id = ?
                       WHERE m.conversation_id = c.id
                         AND m.sender_user_id <> ?
                         AND (cr.last_read_at IS NULL OR m.created_at > cr.last_read_at)
                   ), 0) AS unread_count
            FROM conversations c
            JOIN tenants t ON t.id = c.tenant_id
            JOIN users u ON u.id = c.user_id
            LEFT JOIN LATERAL (
                SELECT m2.body, m2.sender_role
                FROM messages m2
                WHERE m2.conversation_id = c.id
                ORDER BY m2.created_at DESC, m2.id DESC
                LIMIT 1
            ) lm ON true
            %s
            ORDER BY COALESCE(c.last_message_at, c.created_at) DESC
            LIMIT ? OFFSET ?
            """.formatted(scopeClause);

        return jdbcTemplate.query(sql, (rs, idx) -> {
            String rawPhone = rs.getString("customer_phone");
            String digits = rawPhone == null ? "" : rawPhone.replaceAll("\\s+", "");
            String phoneLast4 = digits.length() >= 4 ? digits.substring(digits.length() - 4) : "";
            String bookingStr = rs.getString("booking_id");
            Timestamp lastTs = rs.getTimestamp("last_message_at");
            return new ConversationSummaryResponse(
                    UUID.fromString(rs.getString("id")),
                    UUID.fromString(rs.getString("tenant_id")),
                    rs.getString("venue_name"),
                    UUID.fromString(rs.getString("user_id")),
                    rs.getString("customer_name"),
                    phoneLast4,
                    bookingStr != null ? UUID.fromString(bookingStr) : null,
                    rs.getString("status"),
                    lastTs != null ? lastTs.toInstant() : null,
                    rs.getString("last_message_body"),
                    rs.getString("last_sender_role"),
                    rs.getLong("unread_count")
            );
        }, actor.userId(), actor.userId(), scopeId, pagination.getPageSize(), pagination.getOffset());
    }

    @Transactional(readOnly = true)
    public void checkConversationAccess(UUID conversationId) {
        requireConversationReader(conversationId);
    }

    private SessionPrincipal requireConversationReader(UUID conversationId) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        Conversation conversation = loadConversation(conversationId);
        if (!actor.hasPlatformRole("ADMIN")) {
            bookingValidator.validateAndResolveChatSenderRole(actor, conversation, loadVenue(conversation.getTenantId()));
        }
        return actor;
    }

    private Conversation loadConversation(UUID conversationId) {
        return conversationRepository.findById(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found: " + conversationId));
    }

    private Tenant loadVenue(UUID tenantId) {
        return tenantRepository.findById(tenantId)
                .orElseThrow(() -> new ResourceNotFoundException("Venue not found: " + tenantId));
    }

    private void markRead(UUID conversationId, UUID userId, Instant readAt) {
        conversationReadRepository.markRead(conversationId, userId, readAt);
    }
}
