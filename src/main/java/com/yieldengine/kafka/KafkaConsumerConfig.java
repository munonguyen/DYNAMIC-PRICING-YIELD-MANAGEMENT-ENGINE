package com.yieldengine.kafka;

import com.fasterxml.jackson.core.JsonProcessingException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.kafka.clients.consumer.ConsumerConfig;
import org.apache.kafka.clients.consumer.CooperativeStickyAssignor;
import org.apache.kafka.common.TopicPartition;
import org.apache.kafka.common.serialization.StringDeserializer;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.annotation.EnableKafka;
import org.springframework.kafka.config.ConcurrentKafkaListenerContainerFactory;
import org.springframework.kafka.core.ConsumerFactory;
import org.springframework.kafka.core.DefaultKafkaConsumerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.listener.CommonErrorHandler;
import org.springframework.kafka.listener.ContainerProperties;
import org.springframework.kafka.listener.DeadLetterPublishingRecoverer;
import org.springframework.kafka.listener.DefaultErrorHandler;
import org.springframework.kafka.support.ExponentialBackOffWithMaxRetries;
import org.springframework.kafka.support.serializer.DeserializationException;
import org.springframework.messaging.converter.MessageConversionException;

import java.util.HashMap;
import java.util.Map;

/**
 * Right-sized Kafka Consumer configuration for ArenaPulse's transactional booking & payment workload:
 * <ul>
 *   <li>{@code enable.auto.commit=false}: never commit offsets on a background timer before processing succeeds.</li>
 *   <li>{@code AckMode.MANUAL_IMMEDIATE} + {@code syncCommits=true} ({@code commitSync}): commits immediately
 *       and synchronously only after validation, idempotency claim, and business handling complete.</li>
 *   <li>{@code DefaultErrorHandler} + {@code DeadLetterPublishingRecoverer}: exponential backoff for transient
 *       errors and immediate {@code .DLT} routing for poison pills so a bad record never stalls a partition.</li>
 * </ul>
 */
@Slf4j
@Configuration
@EnableKafka
@ConditionalOnProperty(name = "app.kafka.enabled", havingValue = "true")
@RequiredArgsConstructor
public class KafkaConsumerConfig {

    public static final String SYNC_FACTORY = "arenaPulseKafkaFactory";

    private final KafkaPropertiesConfig kafkaProps;
    private final KafkaCommitMetrics commitMetrics;

    @Bean
    public ConsumerFactory<String, String> arenaPulseConsumerFactory() {
        Map<String, Object> props = new HashMap<>();
        props.put(ConsumerConfig.BOOTSTRAP_SERVERS_CONFIG, kafkaProps.getBootstrapServers());
        props.put(ConsumerConfig.GROUP_ID_CONFIG, kafkaProps.getConsumerGroup());
        props.put(ConsumerConfig.KEY_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        props.put(ConsumerConfig.VALUE_DESERIALIZER_CLASS_CONFIG, StringDeserializer.class);
        props.put(ConsumerConfig.ENABLE_AUTO_COMMIT_CONFIG, false);
        props.put(ConsumerConfig.AUTO_OFFSET_RESET_CONFIG, "earliest");
        props.put(ConsumerConfig.ISOLATION_LEVEL_CONFIG, "read_committed");
        props.put(ConsumerConfig.MAX_POLL_RECORDS_CONFIG, kafkaProps.getMaxPollRecords());
        props.put(ConsumerConfig.MAX_POLL_INTERVAL_MS_CONFIG, kafkaProps.getMaxPollIntervalMs());
        props.put(ConsumerConfig.PARTITION_ASSIGNMENT_STRATEGY_CONFIG, CooperativeStickyAssignor.class.getName());
        return new DefaultKafkaConsumerFactory<>(props);
    }

    @Bean
    public CommonErrorHandler arenaPulseKafkaErrorHandler(KafkaTemplate<String, String> kafkaTemplate) {
        DeadLetterPublishingRecoverer recoverer = new DeadLetterPublishingRecoverer(
                kafkaTemplate,
                (record, ex) -> {
                    commitMetrics.recordDltPublished();
                    String dltTopic = KafkaTopics.dlt(record.topic());
                    log.error("Routing failed Kafka record to DLT topic={} partition={} offset={} cause={}",
                            dltTopic, record.partition(), record.offset(), ex.getClass().getSimpleName());
                    return new TopicPartition(dltTopic, record.partition());
                }
        );

        ExponentialBackOffWithMaxRetries backOff = new ExponentialBackOffWithMaxRetries(kafkaProps.getRetryMaxAttempts());
        backOff.setInitialInterval(kafkaProps.getRetryInitialIntervalMs());
        backOff.setMultiplier(2.0);
        backOff.setMaxInterval(kafkaProps.getRetryMaxIntervalMs());

        DefaultErrorHandler errorHandler = new DefaultErrorHandler(recoverer, backOff);
        errorHandler.addNotRetryableExceptions(
                IllegalArgumentException.class,
                JsonProcessingException.class,
                DeserializationException.class,
                MessageConversionException.class
        );
        errorHandler.setCommitRecovered(true);
        return errorHandler;
    }

    @Bean(SYNC_FACTORY)
    public ConcurrentKafkaListenerContainerFactory<String, String> arenaPulseKafkaFactory(
            ConsumerFactory<String, String> arenaPulseConsumerFactory,
            CommonErrorHandler arenaPulseKafkaErrorHandler
    ) {
        var factory = new ConcurrentKafkaListenerContainerFactory<String, String>();
        factory.setConsumerFactory(arenaPulseConsumerFactory);
        factory.setCommonErrorHandler(arenaPulseKafkaErrorHandler);
        factory.setConcurrency(Math.max(1, kafkaProps.getConcurrency()));

        ContainerProperties props = factory.getContainerProperties();
        props.setAckMode(ContainerProperties.AckMode.MANUAL_IMMEDIATE);
        props.setSyncCommits(true);
        props.setMissingTopicsFatal(false);
        return factory;
    }
}
