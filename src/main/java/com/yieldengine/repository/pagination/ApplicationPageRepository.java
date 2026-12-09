package com.yieldengine.repository.pagination;

import com.yieldengine.entity.LessorApplication;
import com.yieldengine.record.pagination.*;

import jakarta.persistence.EntityManager;
import jakarta.persistence.PersistenceContext;

import org.springframework.stereotype.Repository;

import java.util.HashMap;

/** Read-only JPA query keeps the existing onboarding mapper and document masking contract. */
@Repository
public class ApplicationPageRepository {
    @PersistenceContext private EntityManager entities;

    public PageResponse<LessorApplication> read(String status, String q, PageWindow window) {
        String where = " FROM LessorApplication a WHERE 1=1";
        var params = new HashMap<String, Object>();
        String normalized = PageFilters.normalizeStatus(status);
        if (normalized != null) {
            where += " AND a.status=:status";
            params.put("status", normalized);
        }
        if (q != null && !q.isBlank()) {
            if (q.strip().length() > 200)
                throw new IllegalArgumentException("Search text must not exceed 200 characters");
            // JPQL ESCAPE is explicit so '%' and '_' remain literal user search text.
            String value =
                    q.strip()
                            .toLowerCase(java.util.Locale.ROOT)
                            .replace("!", "!!")
                            .replace("%", "!%")
                            .replace("_", "!_");
            where +=
                    " AND (lower(a.venueName) LIKE :q ESCAPE '!' OR lower(a.legalEntityName) LIKE"
                            + " :q ESCAPE '!' OR lower(a.referenceCode) LIKE :q ESCAPE '!')";
            params.put("q", "%" + value + "%");
        }
        var count = entities.createQuery("SELECT COUNT(a)" + where, Long.class);
        params.forEach(count::setParameter);
        long total = count.getSingleResult();
        var rows =
                entities.createQuery(
                        "SELECT a" + where + " ORDER BY a.createdAt DESC,a.id DESC",
                        LessorApplication.class);
        params.forEach(rows::setParameter);
        rows.setFirstResult(Math.toIntExact(window.offset()));
        rows.setMaxResults(window.size());
        return PageResponse.of(rows.getResultList(), window, total);
    }
}
