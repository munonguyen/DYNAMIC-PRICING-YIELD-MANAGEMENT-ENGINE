package com.yieldengine.repository;

import com.yieldengine.entity.IdempotencyKey;
import com.yieldengine.entity.IdempotencyKeyId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;

@Repository
public interface IdempotencyKeyRepository extends JpaRepository<IdempotencyKey, IdempotencyKeyId> {

    @Modifying
    @Query(value = """
        DELETE FROM idempotency_keys
        WHERE (tenant_id, idem_key) IN (
            SELECT tenant_id, idem_key FROM idempotency_keys
            WHERE created_at < :cutoff
            ORDER BY created_at ASC
            LIMIT :batchSize
        )
        """, nativeQuery = true)
    int pruneOlderThan(@Param("cutoff") Instant cutoff, @Param("batchSize") int batchSize);
}

