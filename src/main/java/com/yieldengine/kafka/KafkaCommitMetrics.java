package com.yieldengine.kafka;

import org.springframework.stereotype.Component;

import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Lock-free counters for Kafka synchronous offset commits, idempotent duplicate skips,
 * and Dead Letter Topic publications.
 */
@Component
public class KafkaCommitMetrics {

    private final AtomicLong processed = new AtomicLong();
    private final AtomicLong syncAcks = new AtomicLong();
    private final AtomicLong dltPublished = new AtomicLong();
    private final AtomicLong duplicatesSkipped = new AtomicLong();

    public void recordProcessed() { processed.incrementAndGet(); }
    public void recordSyncAck() { syncAcks.incrementAndGet(); }
    public void recordDltPublished() { dltPublished.incrementAndGet(); }
    public void recordDuplicateSkipped() { duplicatesSkipped.incrementAndGet(); }

    public long getProcessed() { return processed.get(); }
    public long getSyncAcks() { return syncAcks.get(); }
    public long getDltPublished() { return dltPublished.get(); }
    public long getDuplicatesSkipped() { return duplicatesSkipped.get(); }

    public void reset() {
        processed.set(0);
        syncAcks.set(0);
        dltPublished.set(0);
        duplicatesSkipped.set(0);
    }

    public Map<String, Long> snapshot() {
        return Map.of(
                "processed", getProcessed(),
                "syncAcks", getSyncAcks(),
                "dltPublished", getDltPublished(),
                "duplicatesSkipped", getDuplicatesSkipped()
        );
    }
}
