package com.yieldengine.service.saga;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/** Controls enrollment of new attempts; already-enrolled attempts always retain their handler. */
@Component
public record PaymentSagaSettings(@Value("${pricing.payment-saga.enabled:false}") boolean enabled) {}
