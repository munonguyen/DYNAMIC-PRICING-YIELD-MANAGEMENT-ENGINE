package com.yieldengine.mongo.repository;

import com.yieldengine.mongo.document.PlatformAnnouncementDocument;
import org.springframework.data.mongodb.repository.MongoRepository;

public interface PlatformAnnouncementMongoRepository extends MongoRepository<PlatformAnnouncementDocument, String> {
}

