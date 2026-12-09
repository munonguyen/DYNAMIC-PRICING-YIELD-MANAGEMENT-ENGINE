package com.yieldengine.kafka;

import lombok.RequiredArgsConstructor;
import org.apache.kafka.clients.admin.NewTopic;
import org.apache.kafka.clients.producer.ProducerConfig;
import org.apache.kafka.common.serialization.StringSerializer;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.kafka.config.TopicBuilder;
import org.springframework.kafka.core.DefaultKafkaProducerFactory;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.core.ProducerFactory;

import java.util.HashMap;
import java.util.Map;

/**
 * Durable, idempotent Kafka producer configuration ({@code acks=all}, {@code enable.idempotence=true})
 * and core payment/booking topic + DLT declarations.
 */
@Configuration
@ConditionalOnProperty(name = "app.kafka.enabled", havingValue = "true")
@RequiredArgsConstructor
public class KafkaProducerConfig {

    private final KafkaPropertiesConfig kafkaProps;

    @Bean
    public ProducerFactory<String, String> arenaPulseProducerFactory() {
        Map<String, Object> props = new HashMap<>();
        props.put(ProducerConfig.BOOTSTRAP_SERVERS_CONFIG, kafkaProps.getBootstrapServers());
        props.put(ProducerConfig.KEY_SERIALIZER_CLASS_CONFIG, StringSerializer.class);
        props.put(ProducerConfig.VALUE_SERIALIZER_CLASS_CONFIG, StringSerializer.class);
        props.put(ProducerConfig.ACKS_CONFIG, "all");
        props.put(ProducerConfig.ENABLE_IDEMPOTENCE_CONFIG, true);
        props.put(ProducerConfig.RETRIES_CONFIG, Integer.MAX_VALUE);
        props.put(ProducerConfig.MAX_IN_FLIGHT_REQUESTS_PER_CONNECTION, 5);
        props.put(ProducerConfig.LINGER_MS_CONFIG, 5);
        props.put(ProducerConfig.COMPRESSION_TYPE_CONFIG, "gzip");
        return new DefaultKafkaProducerFactory<>(props);
    }

    @Bean
    public KafkaTemplate<String, String> kafkaTemplate(ProducerFactory<String, String> arenaPulseProducerFactory) {
        return new KafkaTemplate<>(arenaPulseProducerFactory);
    }

    @Bean
    public NewTopic paymentEventsTopic() {
        return TopicBuilder.name(kafkaProps.getTopics().getPaymentEvents()).partitions(3).replicas(1).build();
    }

    @Bean
    public NewTopic paymentEventsDltTopic() {
        return TopicBuilder.name(KafkaTopics.dlt(kafkaProps.getTopics().getPaymentEvents())).partitions(3).replicas(1).build();
    }

    @Bean
    public NewTopic bookingEventsTopic() {
        return TopicBuilder.name(kafkaProps.getTopics().getBookingEvents()).partitions(3).replicas(1).build();
    }

    @Bean
    public NewTopic bookingEventsDltTopic() {
        return TopicBuilder.name(KafkaTopics.dlt(kafkaProps.getTopics().getBookingEvents())).partitions(3).replicas(1).build();
    }
}
