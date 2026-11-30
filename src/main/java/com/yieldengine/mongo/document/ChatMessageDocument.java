package com.yieldengine.mongo.document;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.index.CompoundIndex;
import org.springframework.data.mongodb.core.index.CompoundIndexes;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.Instant;

/**
 * Immutable append-only chat message stored in MongoDB {@code chat_messages}.
 */
@Document(collection = "chat_messages")
@CompoundIndexes({
        @CompoundIndex(name = "idx_msg_conv_time", def = "{'conversationId': 1, 'createdAt': -1, '_id': -1}")
})
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@Builder
public class ChatMessageDocument {

    @Id
    private String id;

    private String conversationId;
    private String senderUserId;
    private String senderRole;
    private String body;
    private Instant createdAt;
}

