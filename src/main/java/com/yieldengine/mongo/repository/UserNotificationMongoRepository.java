package com.yieldengine.mongo.repository;

import com.yieldengine.mongo.document.UserNotificationDocument;
import org.springframework.data.domain.Pageable;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.List;
import java.util.Optional;

public interface UserNotificationMongoRepository extends MongoRepository<UserNotificationDocument, String> {

    List<UserNotificationDocument> findByUserIdOrderByCreatedAtDesc(String userId, Pageable pageable);

    List<UserNotificationDocument> findByUserIdAndReadFalseOrderByCreatedAtDesc(String userId, Pageable pageable);

    List<UserNotificationDocument> findByUserIdAndRoleScopeOrderByCreatedAtDesc(
            String userId, String roleScope, Pageable pageable
    );

    List<UserNotificationDocument> findByUserIdAndRoleScopeAndReadFalseOrderByCreatedAtDesc(
            String userId, String roleScope, Pageable pageable
    );

    long countByUserIdAndReadFalse(String userId);

    long countByUserIdAndRoleScopeAndReadFalse(String userId, String roleScope);

    Optional<UserNotificationDocument> findByIdAndUserId(String id, String userId);
}
