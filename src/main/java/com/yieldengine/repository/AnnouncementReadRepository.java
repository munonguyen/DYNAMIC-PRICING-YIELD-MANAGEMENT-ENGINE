package com.yieldengine.repository;

import com.yieldengine.entity.AnnouncementRead;
import com.yieldengine.entity.AnnouncementReadId;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

@Repository
public interface AnnouncementReadRepository extends JpaRepository<AnnouncementRead, AnnouncementReadId> {

    @Query("""
            SELECT ar.id.announcementId FROM AnnouncementRead ar
            WHERE ar.id.userId = :userId AND ar.id.announcementId IN :announcementIds
            """)
    List<UUID> findReadIdsForUser(
            @Param("userId") UUID userId,
            @Param("announcementIds") Collection<UUID> announcementIds
    );
}

