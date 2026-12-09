package com.yieldengine.service.pagination;

import com.yieldengine.builder.AdminAndAnalyticsBuilder;
import com.yieldengine.record.analytics.LessorOrderSummaryDto;
import com.yieldengine.record.ops.CheckInHistoryItem;
import com.yieldengine.record.pagination.*;
import com.yieldengine.repository.custom.SearchAndAnalyticsRepositoryCustom;
import com.yieldengine.repository.pagination.CheckInPageRepository;
import com.yieldengine.repository.pagination.ReviewPageRepository;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
public class VenuePageService {
    private static final ZoneId ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter TIME = DateTimeFormatter.ofPattern("dd/MM HH:mm");
    private final SearchAndAnalyticsRepositoryCustom orders;
    private final CheckInPageRepository checkIns;
    private final ReviewPageRepository reviews;

    public PageResponse<LessorOrderSummaryDto> orders(
            UUID tenant,
            String status,
            String q,
            UUID group,
            Instant from,
            Instant to,
            PageWindow window) {
        if (from != null && to != null && !from.isBefore(to))
            throw new IllegalArgumentException("from must precede to");
        return orders.pageVenueOrders(tenant, status, q, group, from, to, window)
                .map(
                        row ->
                                AdminAndAnalyticsBuilder.lessorOrderSummary(
                                        row,
                                        ZONE,
                                        TIME,
                                        com.yieldengine.builder.AnalyticsDashboardAccumulator
                                                .formatChannelName(row.paymentProvider())));
    }

    public PageResponse<CheckInHistoryItem> history(
            UUID tenant, String method, UUID groupId, PageWindow window) {
        return checkIns.history(tenant, method, groupId, window);
    }

    public PageResponse<com.yieldengine.record.review.CourtReviewItemDto> reviews(
            UUID tenant, Integer star, boolean unreplied, PageWindow window) {
        return reviews.reviews(tenant, star, unreplied, window);
    }
}
