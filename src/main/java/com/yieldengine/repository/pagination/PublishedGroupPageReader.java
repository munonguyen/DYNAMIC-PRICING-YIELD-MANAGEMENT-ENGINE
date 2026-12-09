package com.yieldengine.repository.pagination;

import com.yieldengine.entity.ResourceGroup;

import jakarta.persistence.EntityManager;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.UUID;

@Repository
@RequiredArgsConstructor
public class PublishedGroupPageReader {
    private final EntityManager entityManager;

    public List<ResourceGroup> read(List<UUID> ids) {
        if (ids.isEmpty()) return List.of();
        if (ids.size() > 100) throw new IllegalArgumentException("At most 100 groups per page.");
        return entityManager
                .createQuery(
                        """
                SELECT rg FROM ResourceGroup rg
                JOIN FETCH rg.tenant t
                JOIN FETCH rg.sportType st
                WHERE rg.id IN :ids AND rg.publishStatus = 'PUBLISHED'
                  AND rg.status = 'ACTIVE' AND rg.deletedAt IS NULL AND t.status = 'ACTIVE'
                """,
                        ResourceGroup.class)
                .setParameter("ids", ids)
                .getResultList();
    }
}
