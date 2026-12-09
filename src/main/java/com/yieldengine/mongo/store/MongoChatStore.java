package com.yieldengine.mongo.store;

import com.yieldengine.id.UuidV7;

import com.yieldengine.entity.Conversation;
import com.yieldengine.entity.Message;
import com.yieldengine.entity.MessageId;
import com.yieldengine.exception.ResourceNotFoundException;
import com.yieldengine.i18n.Messages;
import com.yieldengine.mongo.document.ChatConversationDocument;
import com.yieldengine.mongo.document.ChatMessageDocument;
import com.yieldengine.mongo.repository.ChatConversationMongoRepository;
import com.yieldengine.mongo.repository.ChatMessageMongoRepository;
import com.yieldengine.record.ops.ConversationSummaryResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.core.MongoTemplate;
import org.springframework.data.mongodb.core.query.Criteria;
import org.springframework.data.mongodb.core.query.Query;
import org.springframework.data.mongodb.core.query.Update;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;

/**
 * MongoDB storage adapter for immutable chat threads and messages.
 */
@Component
@ConditionalOnProperty(name = "app.mongodb.enabled", havingValue = "true")
@RequiredArgsConstructor
public class MongoChatStore {

    public static final String VENUE_UNREAD_BUCKET = "VENUE";

    public static String defaultCustomerName() {
        return Messages.get("common.guest_customer");
    }

    private final ChatConversationMongoRepository conversationRepo;
    private final ChatMessageMongoRepository messageRepo;
    private final MongoTemplate mongoTemplate;

    public Conversation openOrGetConversation(
            UUID tenantId,
            String venueName,
            UUID userId,
            String customerName,
            String customerPhoneLast4,
            UUID bookingId
    ) {
        String tid = tenantId.toString();
        String uid = userId.toString();
        String bid = bookingId != null ? bookingId.toString() : null;
        String safeCustomerName = customerName != null && !customerName.isBlank() ? customerName : defaultCustomerName();
        String safePhoneLast4 = customerPhoneLast4 != null ? customerPhoneLast4 : "";

        ChatConversationDocument doc = conversationRepo
                .findByTenantIdAndUserIdAndBookingId(tid, uid, bid)
                .map(existing -> syncMetadataIfChanged(existing, venueName, safeCustomerName, safePhoneLast4))
                .orElseGet(() -> createThreadRaceSafe(tid, venueName, uid, safeCustomerName, safePhoneLast4, bid));
        return toEntity(doc);
    }

    public Conversation loadConversation(UUID conversationId) {
        ChatConversationDocument doc = conversationRepo.findById(conversationId.toString())
                .orElseThrow(() -> new ResourceNotFoundException("Conversation not found: " + conversationId));
        return toEntity(doc);
    }

    public Message saveMessageAndUpdateThread(
            Conversation conv,
            UUID senderUserId,
            String senderRole,
            String body,
            Instant now
    ) {
        UUID msgUuid = UuidV7.next();
        Instant ts = now != null ? now : Instant.now();
        ChatMessageDocument msgDoc = ChatMessageDocument.builder()
                .id(msgUuid.toString())
                .conversationId(conv.getId().toString())
                .senderUserId(senderUserId.toString())
                .senderRole(senderRole)
                .body(body)
                .createdAt(ts)
                .build();
        messageRepo.save(msgDoc);

        boolean customerSender = "USER".equalsIgnoreCase(senderRole);
        String senderBucket = readBucket(!customerSender, conv.getUserId());
        String recipientBucket = readBucket(customerSender, conv.getUserId());

        Update update = new Update()
                .set("lastMessageAt", ts)
                .set("lastMessageBody", body)
                .set("lastSenderRole", senderRole)
                .set("lastReadAtByUser." + senderUserId, ts)
                .set("unreadCountByUser." + senderBucket, 0L)
                .inc("unreadCountByUser." + recipientBucket, 1L);
        mongoTemplate.updateFirst(threadQuery(conv.getId()), update, ChatConversationDocument.class);

        conv.setLastMessageAt(ts);
        return toEntity(msgDoc);
    }

    public List<Message> getMessagesAndMarkRead(
            Conversation conv,
            UUID actorUserId,
            boolean actorIsVenueOperator,
            Pageable pageable
    ) {
        List<ChatMessageDocument> docs = messageRepo.findByConversationIdOrderByCreatedAtDescIdDesc(
                conv.getId().toString(),
                pageable
        );
        if (!docs.isEmpty()) {
            Instant latest = docs.get(0).getCreatedAt();
            String readBucket = readBucket(actorIsVenueOperator, conv.getUserId());
            Update update = new Update()
                    .set("lastReadAtByUser." + actorUserId, latest)
                    .set("unreadCountByUser." + readBucket, 0L);
            mongoTemplate.updateFirst(threadQuery(conv.getId()), update, ChatConversationDocument.class);
        }

        List<Message> result = new ArrayList<>(docs.size());
        for (ChatMessageDocument d : docs) {
            result.add(toEntity(d));
        }
        Collections.reverse(result);
        return result;
    }

    public List<Conversation> listConversations(UUID venueTenantId, UUID actorUserId, Pageable pageable) {
        return fetchConversations(venueTenantId, actorUserId, pageable).stream()
                .map(this::toEntity)
                .toList();
    }

    public List<ConversationSummaryResponse> listSummaries(UUID venueTenantId, UUID actorUserId, Pageable pageable) {
        boolean isVenueView = venueTenantId != null;
        String bucket = readBucket(isVenueView, actorUserId);

        return fetchConversations(venueTenantId, actorUserId, pageable).stream().map(d -> {
            Map<String, Long> unreadMap = d.getUnreadCountByUser();
            long unread = unreadMap != null ? unreadMap.getOrDefault(bucket, 0L) : 0L;
            return new ConversationSummaryResponse(
                    UUID.fromString(d.getId()),
                    UUID.fromString(d.getTenantId()),
                    d.getVenueName(),
                    UUID.fromString(d.getUserId()),
                    d.getCustomerName() != null ? d.getCustomerName() : defaultCustomerName(),
                    d.getCustomerPhoneLast4() != null ? d.getCustomerPhoneLast4() : "",
                    d.getBookingId() != null ? UUID.fromString(d.getBookingId()) : null,
                    d.getStatus(),
                    d.getLastMessageAt(),
                    d.getLastMessageBody(),
                    d.getLastSenderRole(),
                    unread
            );
        }).toList();
    }

    private ChatConversationDocument createThreadRaceSafe(
            String tenantId,
            String venueName,
            String userId,
            String customerName,
            String phoneLast4,
            String bookingId
    ) {
        Instant now = Instant.now();
        ChatConversationDocument created = ChatConversationDocument.builder()
                .id(UuidV7.next().toString())
                .tenantId(tenantId)
                .venueName(venueName)
                .userId(userId)
                .customerName(customerName)
                .customerPhoneLast4(phoneLast4)
                .bookingId(bookingId)
                .status("OPEN")
                .createdAt(now)
                .lastReadAtByUser(new HashMap<>())
                .unreadCountByUser(new HashMap<>())
                .build();
        try {
            return conversationRepo.save(created);
        } catch (DuplicateKeyException race) {
            return conversationRepo.findByTenantIdAndUserIdAndBookingId(tenantId, userId, bookingId)
                    .orElseThrow(() -> race);
        }
    }

    private ChatConversationDocument syncMetadataIfChanged(
            ChatConversationDocument existing,
            String venueName,
            String customerName,
            String phoneLast4
    ) {
        Update delta = new Update();
        boolean changed = false;
        if (venueName != null && !Objects.equals(existing.getVenueName(), venueName)) {
            existing.setVenueName(venueName);
            delta.set("venueName", venueName);
            changed = true;
        }
        if (!Objects.equals(existing.getCustomerName(), customerName)) {
            existing.setCustomerName(customerName);
            delta.set("customerName", customerName);
            changed = true;
        }
        if (!Objects.equals(existing.getCustomerPhoneLast4(), phoneLast4)) {
            existing.setCustomerPhoneLast4(phoneLast4);
            delta.set("customerPhoneLast4", phoneLast4);
            changed = true;
        }
        if (changed) {
            mongoTemplate.updateFirst(
                    Query.query(Criteria.where("_id").is(existing.getId())),
                    delta,
                    ChatConversationDocument.class
            );
        }
        return existing;
    }

    private List<ChatConversationDocument> fetchConversations(UUID venueTenantId, UUID actorUserId, Pageable pageable) {
        if (venueTenantId != null) {
            return conversationRepo.findByTenantIdOrderByLastMessageAtDescCreatedAtDesc(
                    venueTenantId.toString(),
                    pageable
            );
        }
        return conversationRepo.findByUserIdOrderByLastMessageAtDescCreatedAtDesc(
                actorUserId.toString(),
                pageable
        );
    }

    private static Query threadQuery(UUID conversationId) {
        return Query.query(Criteria.where("_id").is(conversationId.toString()));
    }

    private static String readBucket(boolean isVenueOperator, UUID customerOrActorUserId) {
        return isVenueOperator ? VENUE_UNREAD_BUCKET : customerOrActorUserId.toString();
    }

    private Conversation toEntity(ChatConversationDocument doc) {
        return Conversation.builder()
                .id(UUID.fromString(doc.getId()))
                .tenantId(UUID.fromString(doc.getTenantId()))
                .userId(UUID.fromString(doc.getUserId()))
                .bookingId(doc.getBookingId() != null ? UUID.fromString(doc.getBookingId()) : null)
                .status(doc.getStatus())
                .lastMessageAt(doc.getLastMessageAt())
                .createdAt(doc.getCreatedAt())
                .build();
    }

    private Message toEntity(ChatMessageDocument doc) {
        return Message.builder()
                .id(new MessageId(UUID.fromString(doc.getId()), doc.getCreatedAt()))
                .conversationId(UUID.fromString(doc.getConversationId()))
                .senderUserId(UUID.fromString(doc.getSenderUserId()))
                .senderRole(doc.getSenderRole())
                .body(doc.getBody())
                .build();
    }
}
