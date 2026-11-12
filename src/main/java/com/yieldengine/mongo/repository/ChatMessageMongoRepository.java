package com.yieldengine.mongo.repository;

import com.yieldengine.mongo.document.ChatMessageDocument;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;

public interface ChatMessageMongoRepository extends MongoRepository<ChatMessageDocument, String> {
    List<ChatMessageDocument> findByConversationIdOrderByCreatedAtDescIdDesc(String conversationId, Pageable pageable);
}

