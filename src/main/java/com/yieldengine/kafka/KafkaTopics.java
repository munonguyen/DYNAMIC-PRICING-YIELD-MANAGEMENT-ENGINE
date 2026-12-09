package com.yieldengine.kafka;

/**
 * Core Kafka topic names, DLT convention, and standard correlation/idempotency headers for ArenaPulse.
 */
public final class KafkaTopics {

    public static final String PAYMENT_EVENTS = "arenapulse.payment.events";
    public static final String BOOKING_EVENTS = "arenapulse.booking.events";

    public static final String DLT_SUFFIX = ".DLT";

    public static final String HEADER_EVENT_ID = "X-Event-Id";
    public static final String HEADER_EVENT_TYPE = "X-Event-Type";
    public static final String HEADER_TRACE_ID = "X-Trace-Id";

    public static final String MDC_TRACE_ID = "traceId";
    public static final String MDC_SPAN = "span";
    public static final String MDC_BIZ_ID = "bizId";

    private KafkaTopics() {}

    public static String dlt(String topic) {
        return topic + DLT_SUFFIX;
    }
}
