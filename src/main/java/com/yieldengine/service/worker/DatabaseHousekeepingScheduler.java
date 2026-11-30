package com.yieldengine.service.worker;

import com.yieldengine.repository.AccountVerificationChallengeRepository;
import com.yieldengine.repository.ConsumedTokenRepository;
import com.yieldengine.repository.IdempotencyKeyRepository;
import com.yieldengine.repository.OutboxEventRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.function.IntSupplier;

/**
 * Bounded hourly housekeeping preventing unbounded table/index bloat on high-churn operational tables.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class DatabaseHousekeepingScheduler {

    private static final int PRUNE_BATCH_SIZE = 1000;

    private final ConsumedTokenRepository consumedTokens;
    private final IdempotencyKeyRepository idempotencyKeys;
    private final OutboxEventRepository outboxEvents;
    private final AccountVerificationChallengeRepository verificationChallenges;
    private final TransactionTemplate transactions;

    @Scheduled(fixedDelayString = "${pricing.housekeeping.interval-ms:3600000}", initialDelayString = "120000")
    public void pruneExpiredOperationalRows() {
        Instant now = Instant.now();
        int tokensRemoved = pruneStep(() -> consumedTokens.pruneExpiredBefore(now.minus(Duration.ofDays(1)), PRUNE_BATCH_SIZE));
        int idemRemoved = pruneStep(() -> idempotencyKeys.pruneOlderThan(now.minus(Duration.ofDays(7)), PRUNE_BATCH_SIZE));
        int outboxRemoved = pruneStep(() -> outboxEvents.prunePublishedBefore(now.minus(Duration.ofDays(14)), PRUNE_BATCH_SIZE));
        int challengesRemoved = pruneStep(() -> verificationChallenges.pruneExpiredUnverified(now.minus(Duration.ofDays(7)), PRUNE_BATCH_SIZE));

        if (tokensRemoved + idemRemoved + outboxRemoved + challengesRemoved > 0) {
            log.info("DB housekeeping pruned tokens={}, idemKeys={}, publishedOutbox={}, unverifiedChallenges={}",
                    tokensRemoved, idemRemoved, outboxRemoved, challengesRemoved);
        }
    }

    private int pruneStep(IntSupplier operation) {
        try {
            Integer deleted = transactions.execute(status -> operation.getAsInt());
            return deleted != null ? deleted : 0;
        } catch (RuntimeException ex) {
            log.debug("DB housekeeping step skipped: {}", ex.getMessage());
            return 0;
        }
    }
}
