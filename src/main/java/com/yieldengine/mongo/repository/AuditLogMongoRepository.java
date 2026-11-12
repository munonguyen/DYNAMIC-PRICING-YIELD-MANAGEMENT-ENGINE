package com.yieldengine.mongo.repository;

import com.yieldengine.mongo.document.AuditLogDocument;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface AuditLogMongoRepository extends MongoRepository<AuditLogDocument, String> {
}

