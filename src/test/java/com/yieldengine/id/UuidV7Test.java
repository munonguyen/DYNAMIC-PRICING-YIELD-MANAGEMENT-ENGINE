package com.yieldengine.id;

import org.hibernate.generator.EventType;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;

class UuidV7Test {
    @Test
    void encodesCurrentUnixMillisecondsAndRfcVariant() {
        long before = Instant.now().toEpochMilli();
        UUID id = UuidV7.next();
        long after = Instant.now().toEpochMilli();
        assertEquals(7, id.version());
        assertEquals(2, id.variant());
        long milliseconds = id.getMostSignificantBits() >>> 16;
        assertTrue(milliseconds >= before && milliseconds <= after);
        assertEquals(id, UUID.fromString(id.toString()));
    }

    @Test
    void concurrentWritersDoNotGenerateDuplicateIds() throws Exception {
        var pool = Executors.newFixedThreadPool(8);
        try {
            List<Callable<List<UUID>>> jobs = new ArrayList<>();
            for (int writer = 0; writer < 8; writer++) {
                jobs.add(() -> {
                    List<UUID> ids = new ArrayList<>();
                    for (int i = 0; i < 5_000; i++) ids.add(UuidV7.next());
                    return ids;
                });
            }
            var unique = new HashSet<UUID>();
            for (var future : pool.invokeAll(jobs, 20, TimeUnit.SECONDS)) {
                for (UUID id : future.get()) {
                    assertEquals(7, id.version());
                    assertEquals(2, id.variant());
                    assertTrue(unique.add(id), "Duplicate identifier across concurrent writers");
                }
            }
            assertEquals(40_000, unique.size());
        } finally {
            pool.shutdownNow();
        }
    }

    @Test
    void explicitLegacyIdentifierIsPreserved() {
        UUID legacy = UUID.randomUUID();
        var generator = new UuidV7Generator();
        assertSame(legacy, generator.generate(null, null, legacy, EventType.INSERT));
        assertEquals(7, ((UUID) generator.generate(null, null, null, EventType.INSERT)).version());
    }
}
