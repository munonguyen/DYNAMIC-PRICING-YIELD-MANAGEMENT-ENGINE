package com.yieldengine.repository;

import com.yieldengine.entity.OutboxEvent;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface OutboxEventRepository extends JpaRepository<OutboxEvent, Long> {

    @Query(value = """
        SELECT id FROM outbox_events
        WHERE published_at IS NULL AND failed_at IS NULL AND next_attempt_at <= NOW()
        ORDER BY next_attempt_at, id
        LIMIT 100
        """, nativeQuery = true)
    List<Long> findReadyEventIds();

    @Query(value = """
        SELECT * FROM outbox_events
        WHERE id = :id AND published_at IS NULL AND failed_at IS NULL AND next_attempt_at <= NOW()
        FOR UPDATE SKIP LOCKED
        """, nativeQuery = true)
    Optional<OutboxEvent> lockReadyEvent(@Param("id") Long id);

    @Query(value="""
        SELECT * FROM outbox_events WHERE id=:id AND lease_token=:token AND published_at IS NULL
          AND failed_at IS NULL AND next_attempt_at>clock_timestamp() FOR UPDATE
        """,nativeQuery=true)
    Optional<OutboxEvent> lockByLease(@Param("id") Long id,@Param("token") java.util.UUID token);

    @org.springframework.data.jpa.repository.Modifying
    @Query(value = """
        DELETE FROM outbox_events
        WHERE id IN (
            SELECT id FROM outbox_events
            WHERE published_at IS NOT NULL AND published_at < :cutoff
            ORDER BY published_at ASC
            LIMIT :batchSize
        )
        """, nativeQuery = true)
    int prunePublishedBefore(@Param("cutoff") java.time.Instant cutoff, @Param("batchSize") int batchSize);
}

