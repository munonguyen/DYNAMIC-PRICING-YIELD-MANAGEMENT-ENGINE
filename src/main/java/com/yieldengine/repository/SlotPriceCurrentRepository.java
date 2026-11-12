package com.yieldengine.repository;

import com.yieldengine.entity.SlotId;
import com.yieldengine.entity.SlotPriceCurrent;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.UUID;

@Repository
public interface SlotPriceCurrentRepository extends JpaRepository<SlotPriceCurrent, SlotId> {

    @Modifying
    @Query(value = """
        INSERT INTO slot_price_current (group_id, slot_start, tenant_id, current_price,
                                        rule_set_id, applied_factors, price_seq, computed_at)
        VALUES (:groupId, :slotStart, :tenantId, :price, :ruleSetId, CAST(:appliedFactors AS jsonb), :newSeq, NOW())
        ON CONFLICT (group_id, slot_start) DO UPDATE SET
            current_price = EXCLUDED.current_price,
            rule_set_id = EXCLUDED.rule_set_id,
            applied_factors = EXCLUDED.applied_factors,
            price_seq = EXCLUDED.price_seq,
            computed_at = EXCLUDED.computed_at
        WHERE slot_price_current.price_seq < EXCLUDED.price_seq
        """, nativeQuery = true)
    int savePriceIfSequenceHigher(
            @Param("groupId") UUID groupId,
            @Param("slotStart") Instant slotStart,
            @Param("tenantId") UUID tenantId,
            @Param("price") Long price,
            @Param("ruleSetId") UUID ruleSetId,
            @Param("appliedFactors") String appliedFactorsJson,
            @Param("newSeq") Long newSeq
    );
}

