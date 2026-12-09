package com.yieldengine.kafka;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.yieldengine.id.UuidV7;
import lombok.extern.slf4j.Slf4j;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.common.header.Header;
import org.slf4j.MDC;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.support.Acknowledgment;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;

/**
 * Core Kafka consumer for ArenaPulse payment & booking domain events.
 * Uses {@code MANUAL_IMMEDIATE} + {@code commitSync}: offsets are committed strictly AFTER
 * JSON validation, idempotency protection, and domain handling complete.
 */
@Slf4j
@Component
@ConditionalOnProperty(name = "app.kafka.enabled", havingValue = "true")
public class ArenaPulseKafkaConsumers {

    private static final String CONSUMER_SCOPE = "core";

    private final ObjectMapper objectMapper;
    private final KafkaEventIdempotencyGuard idempotencyGuard;
    private final KafkaCommitMetrics commitMetrics;
    private final ObjectProvider<KafkaEventHook> eventHooksProvider;

    public ArenaPulseKafkaConsumers(
            ObjectMapper objectMapper,
            KafkaEventIdempotencyGuard idempotencyGuard,
            KafkaCommitMetrics commitMetrics,
            ObjectProvider<KafkaEventHook> eventHooksProvider
    ) {
        this.objectMapper = objectMapper;
        this.idempotencyGuard = idempotencyGuard;
        this.commitMetrics = commitMetrics;
        this.eventHooksProvider = eventHooksProvider;
    }

    @FunctionalInterface
    public interface KafkaEventHook {
        void onEvent(String topic, String eventId, String eventType, JsonNode payload, String traceId);
    }

    @KafkaListener(
            id = "arenaPulseCoreSyncListener",
            topics = {"${app.kafka.topics.payment-events}", "${app.kafka.topics.booking-events}"},
            groupId = "${app.kafka.consumer-group}",
            containerFactory = KafkaConsumerConfig.SYNC_FACTORY
    )
    public void onDomainEvent(ConsumerRecord<String, String> record, Acknowledgment acknowledgment) {
        String eventId = readHeader(record, KafkaTopics.HEADER_EVENT_ID,
                record.topic() + "-" + record.partition() + "-" + record.offset());
        String eventType = readHeader(record, KafkaTopics.HEADER_EVENT_TYPE, "UNKNOWN");
        String traceId = readHeader(record, KafkaTopics.HEADER_TRACE_ID, UuidV7.next().toString().replace("-", ""));

        Map<String, String> previousMdc = MDC.getCopyOfContextMap();
        MDC.put(KafkaTopics.MDC_TRACE_ID, traceId);
        MDC.put(KafkaTopics.MDC_SPAN, "kafka-core");
        MDC.put(KafkaTopics.MDC_BIZ_ID, eventId);
        try {
            JsonNode payload = parseJsonPayload(record);

            if (!idempotencyGuard.tryClaim(CONSUMER_SCOPE, eventId)) {
                commitMetrics.recordDuplicateSkipped();
                log.info("Skipping duplicate Kafka event topic={} partition={} offset={} eventId={}",
                        record.topic(), record.partition(), record.offset(), eventId);
                acknowledgment.acknowledge();
                commitMetrics.recordSyncAck();
                return;
            }

            try {
                dispatchToHooks(record.topic(), eventId, eventType, payload, traceId);
                commitMetrics.recordProcessed();
                acknowledgment.acknowledge();
                commitMetrics.recordSyncAck();
                log.debug("Committed Kafka offset synchronously topic={} partition={} offset={} eventId={} eventType={}",
                        record.topic(), record.partition(), record.offset(), eventId, eventType);
            } catch (RuntimeException ex) {
                idempotencyGuard.release(CONSUMER_SCOPE, eventId);
                throw ex;
            }
        } finally {
            if (previousMdc == null) {
                MDC.clear();
            } else {
                MDC.setContextMap(previousMdc);
            }
        }
    }

    private JsonNode parseJsonPayload(ConsumerRecord<String, String> record) {
        String raw = record.value();
        if (raw == null || raw.isBlank()) {
            throw new IllegalArgumentException("Empty Kafka record payload on topic " + record.topic());
        }
        try {
            JsonNode node = objectMapper.readTree(raw);
            if (node == null || (!node.isObject() && !node.isArray())) {
                throw new IllegalArgumentException("Kafka payload must be a JSON object or array");
            }
            return node;
        } catch (JsonProcessingException ex) {
            throw new IllegalArgumentException("Malformed JSON payload on topic " + record.topic(), ex);
        }
    }

    private void dispatchToHooks(
            String topic,
            String eventId,
            String eventType,
            JsonNode payload,
            String traceId
    ) {
        List<KafkaEventHook> hooks = eventHooksProvider.orderedStream().toList();
        for (KafkaEventHook hook : hooks) {
            hook.onEvent(topic, eventId, eventType, payload, traceId);
        }
    }

    private String readHeader(ConsumerRecord<String, String> record, String headerName, String fallback) {
        Header header = record.headers().lastHeader(headerName);
        if (header == null || header.value() == null) {
            return fallback;
        }
        String value = new String(header.value(), StandardCharsets.UTF_8).trim();
        return value.isEmpty() ? fallback : value;
    }
}
