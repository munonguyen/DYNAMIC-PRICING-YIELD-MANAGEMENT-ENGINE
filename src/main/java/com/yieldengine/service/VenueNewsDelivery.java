package com.yieldengine.service;

import com.yieldengine.exception.AppException;
import com.yieldengine.exception.ErrorCode;
import com.yieldengine.i18n.Messages;
import com.yieldengine.record.account.NotificationCommand;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class VenueNewsDelivery {
    private final JdbcTemplate jdbc;
    private final UserNotificationService notifications;

    public List<UUID> following(UUID user) {
        return jdbc.queryForList("SELECT tenant_id FROM venue_news_followers WHERE user_id=?", UUID.class, user);
    }

    @Transactional
    public List<UUID> follow(UUID user, UUID venue, boolean enabled) {
        if (enabled) {
            if (!Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM tenants WHERE id=? AND status='ACTIVE')", Boolean.class, venue))) {
                throw new AppException(ErrorCode.INVALID_ARGUMENT, Messages.get("editorial.event.tenant_inactive"));
            }
            jdbc.update("INSERT INTO venue_news_followers VALUES(?,?) ON CONFLICT DO NOTHING", venue, user);
        } else jdbc.update("DELETE FROM venue_news_followers WHERE tenant_id=? AND user_id=?", venue, user);
        return following(user);
    }

    // Runs in the publication transaction. Never notify about a rolled back article.
    void enqueue(String article, UUID venue, UUID author) {
        jdbc.update("""
                INSERT INTO venue_news_delivery(article_id,tenant_id,user_id)
                SELECT ?,tenant_id,user_id FROM venue_news_followers WHERE tenant_id=? AND user_id<>?
                ON CONFLICT DO NOTHING
                """, article, venue, author);
    }

    void enqueueUpdate(EditorialArticleService.Article article, String kind) {
        jdbc.update("""
                INSERT INTO venue_event_updates(revision_id,article_id,user_id,change_kind,title,slug)
                SELECT ?,article_id,user_id,?,?,? FROM venue_tournament_entries WHERE article_id=?
                """, UUID.randomUUID(), kind, article.title(), article.slug(), article.id());
    }

    private record Notice(String id, UUID recipient, String venue, String title) {}
    private record EventUpdate(UUID revision, UUID recipient, String kind, String title, String articleId) {}

    @Scheduled(fixedDelay = 15000, initialDelay = 20000)
    public void deliver() {
        var pending = jdbc.query("""
                WITH batch AS (
                    SELECT article_id,user_id FROM venue_news_delivery WHERE attempts<6 AND available_at<=now()
                    ORDER BY available_at LIMIT 30 FOR UPDATE SKIP LOCKED
                )
                UPDATE venue_news_delivery d SET attempts=attempts+1,
                    available_at=now()+interval '2 minutes' * (attempts+1)
                FROM batch b, editorial_articles a, tenants t
                WHERE d.article_id=b.article_id AND d.user_id=b.user_id AND a.id=d.article_id AND t.id=d.tenant_id
                RETURNING a.id,d.user_id,t.name,a.content->>'title', t.status,a.content->'event'->>'status'
                """, (rs,i) -> new Notice(rs.getString(1), rs.getObject(2,UUID.class), rs.getString(3),
                    "ACTIVE".equals(rs.getString(5)) && !"CANCELLED".equals(rs.getString(6)) ? rs.getString(4) : null));
        for (Notice n : pending) {
            try {
                if (n.title() != null && Boolean.TRUE.equals(jdbc.queryForObject(
                        "SELECT EXISTS(SELECT 1 FROM venue_news_delivery WHERE article_id=? AND user_id=?)",
                        Boolean.class, n.id(), n.recipient()))) {
                    String body = n.venue() + " · " + n.title();
                    notifications.notify(NotificationCommand.builder().userId(n.recipient()).roleScope("USER")
                            .category("VENUE_NEWS").priority("INFO").titleVi("Tin mới từ sân bạn theo dõi")
                            .titleEn("News from a venue you follow").bodyVi(body).bodyEn(body).targetPage("news")
                            .entityType("NEWS").entityId(n.id()).dedupeKey("venue-news:" + n.id()).build());
                }
                jdbc.update("DELETE FROM venue_news_delivery WHERE article_id=? AND user_id=?", n.id(), n.recipient());
            } catch (RuntimeException error) {
                log.warn("Venue announcement delivery failed for article {} ({})", n.id(), error.getClass().getSimpleName());
            }
        }
        deliverEventUpdates();
    }

    private void deliverEventUpdates() {
        var pending = jdbc.query("""
                WITH batch AS (
                    SELECT revision_id,user_id FROM venue_event_updates WHERE attempts<6 AND available_at<=now()
                    ORDER BY available_at LIMIT 30 FOR UPDATE SKIP LOCKED
                )
                UPDATE venue_event_updates d SET attempts=attempts+1,
                    available_at=now()+interval '2 minutes' * (attempts+1)
                FROM batch b WHERE d.revision_id=b.revision_id AND d.user_id=b.user_id
                RETURNING d.revision_id,d.user_id,d.change_kind,d.title,d.article_id
                """, (rs,i) -> new EventUpdate(rs.getObject(1,UUID.class), rs.getObject(2,UUID.class),
                    rs.getString(3), rs.getString(4), rs.getString(5)));
        for (EventUpdate update : pending) {
            try {
                boolean cancelled = "CANCELLED".equals(update.kind());
                notifications.notify(NotificationCommand.builder().userId(update.recipient()).roleScope("USER")
                        .category("VENUE_EVENT_UPDATE").priority("ACTION")
                        .titleVi(cancelled ? "Giải bạn đăng ký đã bị hủy" : "Giải bạn đăng ký có thay đổi")
                        .titleEn(cancelled ? "Your tournament has been cancelled" : "Your tournament has changed")
                        .bodyVi(update.title() + " · Mở bài đăng để xem thông tin mới nhất và liên hệ ban tổ chức.")
                        .bodyEn(update.title() + " · Open the post for the latest details and organizer contact.")
                        .targetPage("news").entityType("NEWS").entityId(update.articleId())
                        .dedupeKey("venue-event-update:" + update.revision()).build());
                jdbc.update("DELETE FROM venue_event_updates WHERE revision_id=? AND user_id=?",
                        update.revision(), update.recipient());
            } catch (RuntimeException error) {
                log.warn("Tournament update delivery failed for revision {} ({})",
                        update.revision(), error.getClass().getSimpleName());
            }
        }
    }
}
