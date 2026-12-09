package com.yieldengine.record.saga;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public record PaymentSagaStatus(UUID id,String state,String purpose,long receivedAmount,long allocatedAmount,
                                long refundDue,long refundedAmount,Instant paidAt,Instant confirmedAt,
                                Instant nextCheckAt,List<String> allowedActions,String reason) {}
