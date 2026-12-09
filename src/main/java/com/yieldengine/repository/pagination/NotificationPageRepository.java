package com.yieldengine.repository.pagination;

import com.yieldengine.entity.UserNotification;
import com.yieldengine.record.pagination.*;

import jakarta.persistence.*;

import org.springframework.stereotype.Repository;

import java.util.*;

@Repository
public class NotificationPageRepository {
    @PersistenceContext private EntityManager entities;

    public PageResponse<UserNotification> page(
            UUID user, String scope, boolean unread, PageWindow window) {
        String where = " FROM UserNotification n WHERE n.userId=:user";
        if (scope != null) where += " AND n.roleScope=:scope";
        if (unread) where += " AND n.read=false";
        var count =
                entities.createQuery("SELECT COUNT(n)" + where, Long.class)
                        .setParameter("user", user);
        var rows =
                entities.createQuery(
                                "SELECT n" + where + " ORDER BY n.createdAt DESC,n.id DESC",
                                UserNotification.class)
                        .setParameter("user", user);
        if (scope != null) {
            count.setParameter("scope", scope);
            rows.setParameter("scope", scope);
        }
        long total = count.getSingleResult();
        rows.setFirstResult(Math.toIntExact(window.offset())).setMaxResults(window.size());
        return PageResponse.of(rows.getResultList(), window, total);
    }
}
