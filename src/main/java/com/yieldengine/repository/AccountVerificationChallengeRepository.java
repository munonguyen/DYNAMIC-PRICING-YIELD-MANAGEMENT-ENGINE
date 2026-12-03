package com.yieldengine.repository;

import com.yieldengine.entity.AccountVerificationChallenge;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import jakarta.persistence.LockModeType;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AccountVerificationChallengeRepository extends JpaRepository<AccountVerificationChallenge, UUID> {
    @Query(value = "SELECT pg_advisory_xact_lock(hashtextextended(CAST(:key AS text), 0))", nativeQuery = true)
    void lockDeliveryTarget(@Param("key") String key);
    long countByUserIdAndChannelAndCreatedAtAfter(UUID userId, String channel, Instant after);

    @Query("select c.userId from AccountVerificationChallenge c where c.id = :id")
    Optional<UUID> findOwnerIdByChallengeId(@Param("id") UUID id);

    Optional<AccountVerificationChallenge> findByIdAndUserId(UUID id, UUID userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select c from AccountVerificationChallenge c where c.id = :id and c.userId = :userId")
    Optional<AccountVerificationChallenge> lockByIdAndUserId(@Param("id") UUID id, @Param("userId") UUID userId);

    long countByUserIdAndCreatedAtAfter(UUID userId, Instant after);
    long countByChannelAndTargetValueAndCreatedAtAfter(String channel, String targetValue, Instant after);
    Optional<AccountVerificationChallenge> findFirstByUserIdAndChannelOrderByCreatedAtDesc(UUID userId, String channel);

    @Modifying
    @Query("update AccountVerificationChallenge c set c.expiresAt = :now where c.userId = :userId and c.channel = :channel and c.verifiedAt is null and c.expiresAt > :now")
    void expireOutstanding(@Param("userId") UUID userId, @Param("channel") String channel, @Param("now") Instant now);

    boolean existsByUserIdAndPurposeAndChannelAndTargetValueAndExternallyDeliveredTrueAndVerifiedAt(
            UUID userId, String purpose, String channel, String targetValue, Instant verifiedAt);

    Optional<AccountVerificationChallenge> findFirstByUserIdAndPurposeAndReservationIdAndChannelAndTargetValueAndExternallyDeliveredTrueAndVerifiedAtAfterOrderByVerifiedAtDesc(
            UUID userId, String purpose, UUID reservationId, String channel, String targetValue, Instant after);

    Optional<AccountVerificationChallenge> findFirstByUserIdAndPurposeAndReservationIdAndExternallyDeliveredTrueAndVerifiedAtAfterOrderByVerifiedAtDesc(
            UUID userId, String purpose, UUID reservationId, Instant after);

    @Modifying
    @Query(value = """
        DELETE FROM account_verification_challenges
        WHERE id IN (
            SELECT id FROM account_verification_challenges
            WHERE verified_at IS NULL AND expires_at < :cutoff
            ORDER BY expires_at ASC
            LIMIT :batchSize
        )
        """, nativeQuery = true)
    int pruneExpiredUnverified(@Param("cutoff") Instant cutoff, @Param("batchSize") int batchSize);
}

