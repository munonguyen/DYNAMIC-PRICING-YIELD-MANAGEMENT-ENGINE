package com.yieldengine.repository;

import com.yieldengine.entity.PlatformAnnouncement;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Repository
public interface PlatformAnnouncementRepository extends JpaRepository<PlatformAnnouncement, UUID> {

    @Query("""
            SELECT a FROM PlatformAnnouncement a
            WHERE a.activeFrom <= :now
              AND (a.expiresAt IS NULL OR a.expiresAt > :now)
            ORDER BY a.pinned DESC, a.activeFrom DESC, a.createdAt DESC
            """)
    List<PlatformAnnouncement> findActive(@Param("now") Instant now, Pageable pageable);
}

