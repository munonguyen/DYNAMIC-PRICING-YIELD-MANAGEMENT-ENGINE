package com.yieldengine.kafka;

import com.fasterxml.jackson.databind.JsonNode;
import org.apache.kafka.clients.consumer.Consumer;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.apache.kafka.clients.consumer.ConsumerRecords;
import org.apache.kafka.clients.consumer.CooperativeStickyAssignor;
import org.apache.kafka.clients.producer.ProducerConfig;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.kafka.config.ConcurrentKafkaListenerContainerFactory;
import org.springframework.kafka.config.KafkaListenerEndpointRegistry;
import org.springframework.kafka.core.ConsumerFactory;
import org.springframework.kafka.core.DefaultKafkaConsumerFactory;
import org.springframework.kafka.core.ProducerFactory;
import org.springframework.kafka.listener.ContainerProperties;
import org.springframework.kafka.listener.MessageListenerContainer;
import org.springframework.kafka.test.EmbeddedKafkaBroker;
import org.springframework.kafka.test.context.EmbeddedKafka;
import org.springframework.kafka.test.utils.ContainerTestUtils;
import org.springframework.kafka.test.utils.KafkaTestUtils;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.TestPropertySource;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.function.BooleanSupplier;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(classes = {
        JacksonAutoConfiguration.class,
        KafkaPropertiesConfig.class,
        KafkaCommitMetrics.class,
        KafkaEventIdempotencyGuard.class,
        KafkaProducerConfig.class,
        KafkaConsumerConfig.class,
        KafkaEventPublisher.class,
        ArenaPulseKafkaConsumers.class,
        KafkaOffsetAndAckModeIntegrationTest.TestHookConfig.class
})
@EnableConfigurationProperties
@EmbeddedKafka(
        partitions = 2,
        topics = {
                KafkaTopics.PAYMENT_EVENTS,
                KafkaTopics.PAYMENT_EVENTS + KafkaTopics.DLT_SUFFIX,
                KafkaTopics.BOOKING_EVENTS,
                KafkaTopics.BOOKING_EVENTS + KafkaTopics.DLT_SUFFIX
        }
)
@TestPropertySource(properties = {
        "app.kafka.enabled=true",
        "app.kafka.bootstrap-servers=${spring.embedded.kafka.brokers}",
        "app.kafka.concurrency=1",
        "app.kafka.retry-max-attempts=2",
        "app.kafka.retry-initial-interval-ms=50",
        "app.kafka.retry-max-interval-ms=100"
})
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class KafkaOffsetAndAckModeIntegrationTest {

    @Autowired
    private EmbeddedKafkaBroker embeddedKafkaBroker;

    @Autowired
    private KafkaListenerEndpointRegistry listenerRegistry;

    @Autowired
    private ProducerFactory<String, String> producerFactory;

    @Autowired
    private ConsumerFactory<String, String> consumerFactory;

    @Autowired
    @Qualifier(KafkaConsumerConfig.SYNC_FACTORY)
    private ConcurrentKafkaListenerContainerFactory<String, String> kafkaFactory;

    @Autowired
    private KafkaEventPublisher publisher;

    @Autowired
    private KafkaCommitMetrics commitMetrics;

    @Autowired
    private KafkaEventIdempotencyGuard idempotencyGuard;

    @Autowired
    private RecordingEventHook recordingHook;

    @BeforeEach
    void setUp() {
        for (MessageListenerContainer container : listenerRegistry.getListenerContainers()) {
            int expectedPartitions = container.getContainerProperties().getTopics().length * 2;
            ContainerTestUtils.waitForAssignment(container, expectedPartitions);
        }
        commitMetrics.reset();
        idempotencyGuard.clearLocalCache();
        recordingHook.reset();
    }

    @Test
    @DisplayName("Enforces acks=all, enable.auto.commit=false, MANUAL_IMMEDIATE, and commitSync")
    void verifyOffsetAndAckModeConfiguration() {
        Map<String, Object> producerProps = producerFactory.getConfigurationProperties();
        assertThat(producerProps.get(ProducerConfig.ACKS_CONFIG)).isEqualTo("all");
        assertThat(producerProps.get(ProducerConfig.ENABLE_IDEMPOTENCE_CONFIG)).isEqualTo(true);

        Map<String, Object> consumerProps = consumerFactory.getConfigurationProperties();
        assertThat(consumerProps.get(ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG)).isEqualTo(false);
        assertThat(consumerProps.get(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG)).isEqualTo("earliest");
        assertThat(consumerProps.get(ConsumerConfig.ISOLATION_LEVEL_CONFIG)).isEqualTo("read_committed");
        assertThat(consumerProps.get(ConsumerConfig.PARTITION_ASSIGNMENT_STRATEGY_CONFIG))
                .isEqualTo(CooperativeStickyAssignor.class.getName());

        ContainerProperties containerProps = kafkaFactory.getContainerProperties();
        assertThat(containerProps.getAckMode()).isEqualTo(ContainerProperties.AckMode.MANUAL_IMMEDIATE);
        assertThat(containerProps.isSyncCommits()).isTrue();
    }

    @Test
    @DisplayName("Commits synchronously after processing, preserves X-Trace-Id via MDC, and deduplicates replays")
    void syncCommitIdempotencyAndTracePropagation() throws Exception {
        String expectedTraceId = "01950a1b2c3d7e4f8a9b0c1d2e3f4a5b";

        MDC.put(KafkaTopics.MDC_TRACE_ID, expectedTraceId);
        try {
            publisher.publish(
                    KafkaTopics.PAYMENT_EVENTS,
                    "booking-101",
                    "evt-pay-101",
                    "PAYMENT_CONFIRMED",
                    Map.of("bookingId", "booking-101", "amountVnd", 260000)
            );
        } finally {
            MDC.remove(KafkaTopics.MDC_TRACE_ID);
        }

        awaitUntil(() -> commitMetrics.getSyncAcks() >= 1, 5_000);
        assertThat(commitMetrics.getProcessed()).isEqualTo(1);
        assertThat(commitMetrics.getSyncAcks()).isEqualTo(1);
        assertThat(recordingHook.traceIdsByEventId.get("evt-pay-101")).isEqualTo(expectedTraceId);

        // At-least-once replay with the same eventId
        publisher.publish(
                KafkaTopics.PAYMENT_EVENTS,
                "booking-101",
                "evt-pay-101",
                "PAYMENT_CONFIRMED",
                Map.of("bookingId", "booking-101", "amountVnd", 260000)
        );

        awaitUntil(() -> commitMetrics.getSyncAcks() >= 2, 5_000);
        assertThat(commitMetrics.getDuplicatesSkipped()).isEqualTo(1);
        assertThat(commitMetrics.getProcessed()).isEqualTo(1);
    }

    @Test
    @DisplayName("Transient failure releases idempotency lock, avoids premature ack, and succeeds on retry")
    void transientFailureRetriesAndThenCommits() throws Exception {
        recordingHook.failFirstAttemptFor("evt-transient-1");

        publisher.publish(
                KafkaTopics.BOOKING_EVENTS,
                "court-9",
                "evt-transient-1",
                "BOOKING_CONFIRMED",
                Map.of("courtId", 9)
        );

        awaitUntil(() -> commitMetrics.getSyncAcks() >= 1, 5_000);
        assertThat(recordingHook.attemptCounts.get("evt-transient-1").get()).isEqualTo(2);
        assertThat(commitMetrics.getProcessed()).isEqualTo(1);
        assertThat(commitMetrics.getDltPublished()).isZero();
    }

    @Test
    @DisplayName("Malformed poison pill routes immediately to .DLT without blocking subsequent valid events")
    void poisonPillRoutesToDltAndDoesNotBlockPartition() throws Exception {
        String samePartitionKey = "court-poison-42";

        publisher.publishRaw(
                KafkaTopics.BOOKING_EVENTS,
                samePartitionKey,
                "evt-poison-1",
                "BOOKING_CREATED",
                "{this-is-not-valid-json"
        );
        publisher.publish(
                KafkaTopics.BOOKING_EVENTS,
                samePartitionKey,
                "evt-valid-after-poison",
                "BOOKING_CREATED",
                Map.of("courtId", 42, "status", "CONFIRMED")
        );

        awaitUntil(() -> commitMetrics.getDltPublished() >= 1 && commitMetrics.getProcessed() >= 1, 6_000);
        assertThat(recordingHook.processedEventIds).contains("evt-valid-after-poison");

        Map<String, Object> dltProps = KafkaTestUtils.consumerProps("dlt-verifier-cg", "true", embeddedKafkaBroker);
        dltProps.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        dltProps.put(ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        dltProps.put(ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);

        try (Consumer<String, String> dltConsumer = new DefaultKafkaConsumerFactory<String, String>(dltProps).createConsumer()) {
            embeddedKafkaBroker.consumeFromAnEmbeddedTopic(dltConsumer, KafkaTopics.dlt(KafkaTopics.BOOKING_EVENTS));
            ConsumerRecords<String, String> dltRecords = KafkaTestUtils.getRecords(dltConsumer, Duration.ofSeconds(5));
            boolean foundPoison = false;
            for (ConsumerRecord<String, String> rec : dltRecords) {
                if ("{this-is-not-valid-json".equals(rec.value())) {
                    foundPoison = true;
                    break;
                }
            }
            assertThat(foundPoison).isTrue();
        }
    }

    private void awaitUntil(BooleanSupplier condition, long timeoutMs) throws InterruptedException {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            if (condition.getAsBoolean()) {
                return;
            }
            Thread.sleep(40);
        }
        assertThat(condition.getAsBoolean())
                .as("Condition not met within %dms; metrics=%s", timeoutMs, commitMetrics.snapshot())
                .isTrue();
    }

    @TestConfiguration
    static class TestHookConfig {
        @Bean
        RecordingEventHook recordingEventHook() {
            return new RecordingEventHook();
        }
    }

    static class RecordingEventHook implements ArenaPulseKafkaConsumers.KafkaEventHook {
        final List<String> processedEventIds = new CopyOnWriteArrayList<>();
        final Map<String, String> traceIdsByEventId = new ConcurrentHashMap<>();
        final Map<String, AtomicInteger> attemptCounts = new ConcurrentHashMap<>();
        final Map<String, Boolean> failOnceTargets = new ConcurrentHashMap<>();

        void failFirstAttemptFor(String eventId) {
            failOnceTargets.put(eventId, Boolean.TRUE);
        }

        void reset() {
            processedEventIds.clear();
            traceIdsByEventId.clear();
            attemptCounts.clear();
            failOnceTargets.clear();
        }

        @Override
        public void onEvent(String topic, String eventId, String eventType, JsonNode payload, String traceId) {
            int attempt = attemptCounts.computeIfAbsent(eventId, k -> new AtomicInteger()).incrementAndGet();
            if (attempt == 1 && Boolean.TRUE.equals(failOnceTargets.remove(eventId))) {
                throw new IllegalStateException("Simulated transient DB failure on attempt 1 for " + eventId);
            }
            processedEventIds.add(eventId);
            String mdcTrace = MDC.get(KafkaTopics.MDC_TRACE_ID);
            if (mdcTrace != null) {
                traceIdsByEventId.put(eventId, mdcTrace);
            }
        }
    }
}
