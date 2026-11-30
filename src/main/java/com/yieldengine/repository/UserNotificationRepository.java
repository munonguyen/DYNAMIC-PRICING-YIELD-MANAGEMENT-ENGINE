package com.yieldengine.repository;

import com.yieldengine.entity.UserNotification;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

@Repository
public interface UserNotificationRepository extends JpaRepository<UserNotification, UUID> {
    List<UserNotification> findByUserIdOrderByCreatedAtDesc(UUID userId, Pageable pageable);

    List<UserNotification> findByUserIdAndReadFalseOrderByCreatedAtDesc(UUID userId, Pageable pageable);

    List<UserNotification> findByUserIdAndRoleScopeOrderByCreatedAtDesc(UUID userId, String roleScope, Pageable pageable);

    List<UserNotification> findByUserIdAndRoleScopeAndReadFalseOrderByCreatedAtDesc(
            UUID userId, String roleScope, Pageable pageable
    );

    long countByUserIdAndReadFalse(UUID userId);

    long countByUserIdAndRoleScopeAndReadFalse(UUID userId, String roleScope);

    boolean existsByUserIdAndDedupeKey(UUID userId, String dedupeKey);

    Optional<UserNotification> findByIdAndUserId(UUID id, UUID userId);

    @Modifying
    @Query("UPDATE UserNotification n SET n.read = true, n.readAt = :readAt WHERE n.userId = :userId AND n.read = false")
    int markAllReadByUserId(@Param("userId") UUID userId, @Param("readAt") Instant readAt);

    @Modifying
    @Query("""
            UPDATE UserNotification n SET n.read = true, n.readAt = :readAt
            WHERE n.userId = :userId AND n.roleScope = :roleScope AND n.read = false
            """)
    int markAllReadByUserIdAndRoleScope(
            @Param("userId") UUID userId,
            @Param("roleScope") String roleScope,
            @Param("readAt") Instant readAt
    );
}
