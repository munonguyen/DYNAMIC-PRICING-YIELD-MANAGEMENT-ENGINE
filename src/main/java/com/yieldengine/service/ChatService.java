package com.yieldengine.service;

import com.yieldengine.id.UuidV7;

import com.yieldengine.record.ops.ConversationSummaryResponse;
import com.yieldengine.record.ops.OpenConversationRequest;
import com.yieldengine.record.ops.SendMessageRequest;
import com.yieldengine.entity.*;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.exception.ForbiddenAccessException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.repository.BookingRepository;
import com.yieldengine.repository.ConversationReadRepository;
import com.yieldengine.repository.ConversationRepository;
import com.yieldengine.repository.MessageRepository;
import com.yieldengine.repository.TenantRepository;
import com.yieldengine.repository.UserRepository;
import com.yieldengine.repository.UserRoleRepository;
import com.yieldengine.mongo.store.MongoChatStore;
import com.yieldengine.record.account.NotificationCommand;
import com.yieldengine.security.RbacGuard;
import com.yieldengine.record.security.SessionPrincipal;
import com.yieldengine.utils.CommonTextAndPageUtils;
import com.yieldengine.validate.AuthAndRbacValidator;
import com.yieldengine.validate.BookingAndOpsValidator;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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

    @Autowired(required = false)
    private MongoChatStore mongoChatStore;

    @Autowired(required = false)
    private UserRepository userRepository;

    @Autowired(required = false)
    private UserRoleRepository userRoleRepository;

    @Autowired(required = false)
    private UserNotificationService userNotificationService;

    @Transactional
    public Conversation openOrGetConversation(OpenConversationRequest request) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        authValidator.validateVenueExists(request.tenantId());

        if (request.bookingId() != null) {
            var booking = bookingRepository.findById(request.bookingId())
                    .orElseThrow(() -> new ResourceNotFoundException(Messages.get("booking.not_found")));
            if (!actor.userId().equals(booking.getUserId())
                    || !request.tenantId().equals(booking.getTenant().getId())) {
                throw new ForbiddenAccessException(Messages.get("chat.booking_tenant_mismatch"));
            }
        }
        if (mongoChatStore != null) {
            Tenant tenant = loadVenue(request.tenantId());
            User customer = userRepository != null ? userRepository.findById(actor.userId()).orElse(null) : null;
            String customerName = formatCustomerName(customer, actor.username());
            String phoneLast4 = CommonTextAndPageUtils.extractPhoneLast4(customer != null ? customer.getPhone() : null);
            return mongoChatStore.openOrGetConversation(
                    request.tenantId(),
                    tenant.getName(),
                    actor.userId(),
                    customerName,
                    phoneLast4,
                    request.bookingId());
        }
        conversationRepository.insertIfAbsent(UuidV7.next(), request.tenantId(), actor.userId(),
                request.bookingId());
        return conversationRepository.findThread(request.tenantId(), actor.userId(), request.bookingId()).orElseThrow();
    }

    @Transactional
    public Message sendMessage(UUID conversationId, SendMessageRequest request) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        Conversation conv = loadConversation(conversationId);
        Tenant tenant = loadVenue(conv.getTenantId());

        String senderRole = bookingValidator.validateAndResolveChatSenderRole(actor, conv, tenant);
        Instant now = Instant.now();

        if (mongoChatStore != null) {
            Message msg = mongoChatStore.saveMessageAndUpdateThread(
                    conv, actor.userId(), senderRole, request.body().trim(), now);
            events.publishEvent(toCommittedEvent(conv, msg));
            notifyChatParticipants(conv, tenant, actor, senderRole, msg);
            return msg;
        }

        Message msg = messageRepository.save(Message.builder()
                .id(new MessageId(UuidV7.next(), now))
                .conversationId(conv.getId())
                .senderUserId(actor.userId())
                .senderRole(senderRole)
                .body(request.body().trim())
                .build());

        conv.setLastMessageAt(now);
        conversationRepository.save(conv);
        markRead(conv.getId(), actor.userId(), now);
        events.publishEvent(toCommittedEvent(conv, msg));
        notifyChatParticipants(conv, tenant, actor, senderRole, msg);

        return msg;
    }

    @Transactional
    public List<Message> getMessages(UUID conversationId, int limit) {
        ConversationAccess access = requireConversationReader(conversationId);
        SessionPrincipal actor = access.actor();
        Conversation conv = access.conversation();

        var pageable = CommonTextAndPageUtils.boundedPageable(0, limit, 200);
        if (mongoChatStore != null) {
            boolean isVenueOperator = !actor.userId().equals(conv.getUserId());
            return mongoChatStore.getMessagesAndMarkRead(conv, actor.userId(), isVenueOperator, pageable);
        }

        var messages = new ArrayList<>(messageRepository.findByConversationIdOrderByIdCreatedAtDescIdIdDesc(
                conversationId,
                pageable));
        if (!messages.isEmpty())
            markRead(conv.getId(), actor.userId(), messages.get(0).getId().getCreatedAt());
        Collections.reverse(messages);
        return messages;
    }

    @Transactional(readOnly = true)
    public List<Conversation> listMyConversations(UUID venueTenantId, int page, int size) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        var pagination = CommonTextAndPageUtils.boundedPageable(page, size, 100);
        if (venueTenantId != null) {
            bookingValidator.validateVenueConversationListAccess(actor, venueTenantId);
            if (mongoChatStore != null) {
                return mongoChatStore.listConversations(venueTenantId, actor.userId(), pagination);
            }
            return conversationRepository.findByTenantIdOrderByLastMessageAtDesc(venueTenantId, pagination);
        }
        if (mongoChatStore != null) {
            return mongoChatStore.listConversations(null, actor.userId(), pagination);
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
        if (mongoChatStore != null) {
            return mongoChatStore.listSummaries(venueTenantId, actor.userId(), pagination);
        }
        return conversationRepository.findConversationSummaries(actor.userId(), venueTenantId, pagination);
    }

    @Transactional(readOnly = true)
    public void checkConversationAccess(UUID conversationId) {
        requireConversationReader(conversationId);
    }

    private ConversationAccess requireConversationReader(UUID conversationId) {
        SessionPrincipal actor = rbacGuard.requireAuthenticated();
        Conversation conv = loadConversation(conversationId);
        if (!actor.hasPlatformRole("ADMIN")) {
            bookingValidator.validateAndResolveChatSenderRole(actor, conv, loadVenue(conv.getTenantId()));
        }
        return new ConversationAccess(actor, conv);
    }

    private ChatSocketNotifier.MessageCommitted toCommittedEvent(Conversation conv, Message msg) {
        return new ChatSocketNotifier.MessageCommitted(
                conv.getId(),
                conv.getTenantId(),
                conv.getUserId(),
                msg.getId().getId(),
                msg.getId().getCreatedAt(),
                msg.getSenderUserId(),
                msg.getSenderRole(),
                msg.getBody()
        );
    }

    private record ConversationAccess(SessionPrincipal actor, Conversation conversation) {}

    private Conversation loadConversation(UUID conversationId) {
        if (mongoChatStore != null) {
            return mongoChatStore.loadConversation(conversationId);
        }
        return conversationRepository.findById(conversationId)
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found: " + conversationId));
    }

    private String formatCustomerName(User user, String fallbackUsername) {
        if (user == null) {
            return fallbackUsername != null && !fallbackUsername.isBlank() ? fallbackUsername : Messages.get("common.guest_customer");
        }
        String joined = ((user.getFirstName() != null ? user.getFirstName().trim() : "") + " "
                + (user.getLastName() != null ? user.getLastName().trim() : "")).trim();
        if (!joined.isEmpty())
            return joined;
        return user.getUsername() != null && !user.getUsername().isBlank() ? user.getUsername() : Messages.get("common.guest_customer");
    }

    private Tenant loadVenue(UUID tenantId) {
        return tenantRepository.findById(tenantId)
                .orElseThrow(() -> new ResourceNotFoundException("Venue not found: " + tenantId));
    }

    private void markRead(UUID conversationId, UUID userId, Instant readAt) {
        conversationReadRepository.markRead(conversationId, userId, readAt);
    }

    private void notifyChatParticipants(
            Conversation conv,
            Tenant tenant,
            SessionPrincipal actor,
            String senderRole,
            Message msg) {
        if (userNotificationService == null) {
            return;
        }
        String preview = msg.getBody().length() > 120
                ? msg.getBody().substring(0, 117) + "..."
                : msg.getBody();
        String venueName = tenant != null ? tenant.getName() : "ArenaPulse";

        if ("USER".equalsIgnoreCase(senderRole)) {
            if (userRoleRepository == null) {
                return;
            }
            for (UserRole grant : userRoleRepository.findActiveByTenantId(conv.getTenantId())) {
                String code = grant.getRole() != null ? grant.getRole().getCode() : null;
                if (!"MANAGER".equals(code) && !"STAFF".equals(code)) {
                    continue;
                }
                UUID recipientId = grant.getUser() != null ? grant.getUser().getId() : null;
                if (recipientId == null || recipientId.equals(actor.userId())) {
                    continue;
                }
                userNotificationService.notify(NotificationCommand.builder()
                        .userId(recipientId)
                        .roleScope(code)
                        .category("CHAT_MESSAGE")
                        .priority("ACTION")
                        .titleVi(Messages.vi("notif.chat.customer_title", venueName))
                        .titleEn(Messages.en("notif.chat.customer_title", venueName))
                        .bodyVi(actor.username() + ": \"" + preview + "\"")
                        .bodyEn(actor.username() + ": \"" + preview + "\"")
                        .reservationId(conv.getBookingId())
                        .targetPage("governance")
                        .targetTab("MESSAGES")
                        .entityType("CONVERSATION")
                        .entityId(conv.getId().toString())
                        .dedupeKey("chat:" + msg.getId().getId() + ":" + code)
                        .build());
            }
            return;
        }

        if (!actor.userId().equals(conv.getUserId())) {
            userNotificationService.notify(NotificationCommand.builder()
                    .userId(conv.getUserId())
                    .roleScope("USER")
                    .category("CHAT_MESSAGE")
                    .priority("ACTION")
                    .titleVi(Messages.vi("notif.chat.venue_reply_title", venueName))
                    .titleEn(Messages.en("notif.chat.venue_reply_title", venueName))
                    .bodyVi("\"" + preview + "\"")
                    .bodyEn("\"" + preview + "\"")
                    .reservationId(conv.getBookingId())
                    .targetPage("announcements")
                    .targetTab("CUSTOMER_CHAT")
                    .entityType("CONVERSATION")
                    .entityId(conv.getId().toString())
                    .dedupeKey("chat:" + msg.getId().getId())
                    .build());
        }
    }
}
