package com.yieldengine.repository;

import com.yieldengine.entity.ConsumedToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.UUID;

@Repository
public interface ConsumedTokenRepository extends JpaRepository<ConsumedToken, UUID> {

    @Modifying
    @Query(value = """
        DELETE FROM consumed_tokens
        WHERE token_jti IN (
            SELECT token_jti FROM consumed_tokens
            WHERE token_expires < :cutoff
            ORDER BY token_expires ASC
            LIMIT :batchSize
        )
        """, nativeQuery = true)
    int pruneExpiredBefore(@Param("cutoff") Instant cutoff, @Param("batchSize") int batchSize);
}
