package com.yieldengine.kafka;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.autoconfigure.jackson.JacksonAutoConfiguration;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest(classes = {
        JacksonAutoConfiguration.class,
        KafkaPropertiesConfig.class,
        KafkaCommitMetrics.class,
        KafkaEventIdempotencyGuard.class,
        KafkaProducerConfig.class,
        KafkaConsumerConfig.class,
        KafkaEventPublisher.class,
        ArenaPulseKafkaConsumers.class
})
@EnableConfigurationProperties
class KafkaDisabledByDefaultTest {

    @Autowired
    private ApplicationContext context;

    @Autowired
    private KafkaPropertiesConfig kafkaProps;

    @Test
    @DisplayName("Kafka producer/consumer beans stay disabled by default when app.kafka.enabled is not true")
    void kafkaBeansAreNotRegisteredWhenDisabled() {
        assertThat(kafkaProps.isEnabled()).isFalse();
        assertThat(context.getBeansOfType(KafkaProducerConfig.class)).isEmpty();
        assertThat(context.getBeansOfType(KafkaConsumerConfig.class)).isEmpty();
        assertThat(context.getBeansOfType(KafkaEventPublisher.class)).isEmpty();
        assertThat(context.getBeansOfType(ArenaPulseKafkaConsumers.class)).isEmpty();
    }
}
