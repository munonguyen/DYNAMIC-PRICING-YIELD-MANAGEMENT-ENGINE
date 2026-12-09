package com.yieldengine.repository.pagination;

import com.yieldengine.record.pagination.*;
import com.yieldengine.repository.PayOsPaymentRepository.Review;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Repository;

import java.util.*;

@Repository
@RequiredArgsConstructor
public class PayOsReviewPageRepository {
    private final JdbcPageReader pages;

    public PageResponse<Review> read(String q, PageWindow window) {
        var query =
                new PageFilters()
                        .search(
                                q,
                                "reference",
                                "reason",
                                "order_code::text",
                                "reservation_id::text")
                        .apply(
                                "SELECT * FROM payos_webhook_events WHERE outcome='REVIEW_REQUIRED'"
                                        + " AND resolved_at IS NULL",
                                "received_at DESC,id DESC");
        return pages.read(
                query,
                window,
                (r, n) ->
                        new Review(
                                r.getObject("id", UUID.class),
                                r.getObject("reservation_id", UUID.class),
                                r.getLong("order_code"),
                                r.getString("reference"),
                                r.getLong("amount"),
                                r.getString("reason"),
                                r.getTimestamp("received_at").toInstant()));
    }
}
