package com.yieldengine.mongo.repository;

import com.yieldengine.mongo.document.ChatConversationDocument;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface ChatConversationMongoRepository extends MongoRepository<ChatConversationDocument, String> {

    Optional<ChatConversationDocument> findByTenantIdAndUserIdAndBookingId(
            String tenantId,
            String userId,
            String bookingId
    );

    List<ChatConversationDocument> findByTenantIdOrderByLastMessageAtDescCreatedAtDesc(
            String tenantId,
            Pageable pageable
    );

    List<ChatConversationDocument> findByUserIdOrderByLastMessageAtDescCreatedAtDesc(
            String userId,
            Pageable pageable
    );
}

