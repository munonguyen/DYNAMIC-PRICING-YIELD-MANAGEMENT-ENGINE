package com.yieldengine.repository;

import com.yieldengine.entity.AccountVerificationChallenge;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface AccountVerificationChallengeRepository extends JpaRepository<AccountVerificationChallenge, UUID> {
    long countByUserIdAndChannelAndCreatedAtAfter(UUID userId, String channel, Instant after);

    Optional<AccountVerificationChallenge> findByIdAndUserId(UUID id, UUID userId);
}

