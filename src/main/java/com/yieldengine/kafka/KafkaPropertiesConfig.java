package com.yieldengine.kafka;

import lombok.Data;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

/**
 * Strongly-typed configuration for ArenaPulse core Kafka topics, consumer group,
 * poll sizing, and Dead Letter Topic retry backoff.
 */
@Data
@Component
@ConfigurationProperties(prefix = "app.kafka")
public class KafkaPropertiesConfig {

    private boolean enabled = false;
    private String bootstrapServers = "localhost:9092";
    private String consumerGroup = "arenapulse-core-cg";
    private int concurrency = 2;
    private int maxPollRecords = 25;
    private int maxPollIntervalMs = 300_000;
    private int retryMaxAttempts = 4;
    private long retryInitialIntervalMs = 1_000L;
    private long retryMaxIntervalMs = 8_000L;
    private Topics topics = new Topics();

    @Data
    public static class Topics {
        private String paymentEvents = KafkaTopics.PAYMENT_EVENTS;
        private String bookingEvents = KafkaTopics.BOOKING_EVENTS;
    }
}
