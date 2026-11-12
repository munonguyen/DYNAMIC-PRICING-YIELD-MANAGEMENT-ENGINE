package com.yieldengine.mongo.document;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.index.Indexed;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

/**
 * Per-user read marker for {@code platform_announcements} stored in MongoDB {@code announcement_reads}.
 */
@Document(collection = "announcement_reads")
@CompoundIndexes({
        @CompoundIndex(name = "uq_ann_read_user_ann", def = "{'userId': 1, 'announcementId': 1}", unique = true)
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class AnnouncementReadDocument {

    @Id
    private String id;

    private String userId;
    private String announcementId;

    @Indexed(name = "idx_ann_read_ttl_180d", expireAfter = "180d")
    private Instant readAt;
}

