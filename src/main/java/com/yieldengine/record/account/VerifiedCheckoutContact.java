package com.yieldengine.record.account;

import java.time.Instant;
import java.util.UUID;

public record VerifiedCheckoutContact(UUID reservationId, String channel, String targetValue,
                                      Instant verifiedAt, Instant validUntil) { }
