package com.yieldengine.kafka;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.id.UuidV7;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.kafka.clients.producer.ProducerRecord;
import org.apache.kafka.common.header.internals.RecordHeader;
import org.slf4j.MDC;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.support.SendResult;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.concurrent.TimeUnit;

/**
 * Reliable Kafka event publisher with deterministic partition keys, idempotent event IDs,
 * broker {@code acks=all} confirmation, and SLF4J MDC ({@code X-Trace-Id}) correlation propagation.
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "app.kafka.enabled", havingValue = "true")
@RequiredArgsConstructor
public class KafkaEventPublisher {

    private static final long SEND_TIMEOUT_SECONDS = 5L;

    private final KafkaTemplate<String, String> kafkaTemplate;
    private final ObjectMapper objectMapper;

    public SendResult<String, String> publish(
            String topic,
            String partitionKey,
            String eventId,
            String eventType,
            Object payload
    ) {
        return publishRaw(topic, partitionKey, eventId, eventType, serializePayload(payload));
    }

    public SendResult<String, String> publishRaw(
            String topic,
            String partitionKey,
            String eventId,
            String eventType,
            String rawPayload
    ) {
        ProducerRecord<String, String> record = buildRecord(topic, partitionKey, eventId, eventType, rawPayload);
        try {
            SendResult<String, String> result = kafkaTemplate.send(record)
                    .get(SEND_TIMEOUT_SECONDS, TimeUnit.SECONDS);
            log.debug("Published Kafka event topic={} partition={} offset={} key={} eventType={}",
                    topic,
                    result.getRecordMetadata().partition(),
                    result.getRecordMetadata().offset(),
                    partitionKey,
                    eventType);
            return result;
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to publish Kafka event to topic " + topic, ex);
        }
    }

    private ProducerRecord<String, String> buildRecord(
            String topic,
            String partitionKey,
            String eventId,
            String eventType,
            String payload
    ) {
        String resolvedEventId = (eventId == null || eventId.isBlank())
                ? UuidV7.next().toString()
                : eventId.trim();
        String resolvedEventType = (eventType == null || eventType.isBlank())
                ? "UNKNOWN"
                : eventType.trim();

        ProducerRecord<String, String> record = new ProducerRecord<>(topic, partitionKey, payload);
        record.headers().add(new RecordHeader(
                KafkaTopics.HEADER_EVENT_ID,
                resolvedEventId.getBytes(StandardCharsets.UTF_8)
        ));
        record.headers().add(new RecordHeader(
                KafkaTopics.HEADER_EVENT_TYPE,
                resolvedEventType.getBytes(StandardCharsets.UTF_8)
        ));

        String traceId = MDC.get(KafkaTopics.MDC_TRACE_ID);
        if (traceId != null && !traceId.isBlank()) {
            record.headers().add(new RecordHeader(
                    KafkaTopics.HEADER_TRACE_ID,
                    traceId.trim().getBytes(StandardCharsets.UTF_8)
            ));
        }
        return record;
    }

    private String serializePayload(Object payload) {
        if (payload instanceof String s) {
            return s;
        }
        try {
            return objectMapper.writeValueAsString(payload);
        } catch (JsonProcessingException ex) {
            throw new IllegalArgumentException("Failed to serialize Kafka payload", ex);
        }
    }
}
