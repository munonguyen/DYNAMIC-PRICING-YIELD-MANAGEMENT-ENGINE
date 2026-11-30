package com.yieldengine.mongo.repository;

import com.yieldengine.mongo.document.AnnouncementReadDocument;
import org.springframework.data.mongodb.repository.MongoRepository;

import java.util.Collection;
import java.util.List;

public interface AnnouncementReadMongoRepository extends MongoRepository<AnnouncementReadDocument, String> {

    List<AnnouncementReadDocument> findByUserIdAndAnnouncementIdIn(String userId, Collection<String> announcementIds);
}

