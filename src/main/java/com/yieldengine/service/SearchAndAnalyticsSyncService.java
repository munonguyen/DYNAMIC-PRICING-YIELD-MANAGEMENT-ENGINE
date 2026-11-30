package com.yieldengine.service;

import com.fasterxml.jackson.databind.JsonNode;
import com.yieldengine.builder.AdminAndAnalyticsBuilder;
import com.yieldengine.builder.AnalyticsDashboardAccumulator;
import com.yieldengine.record.analytics.*;
import com.yieldengine.repository.custom.SearchAndAnalyticsRepositoryCustom;
import com.yieldengine.repository.custom.SearchAndAnalyticsRepositoryCustom.TimestampRange;
import com.yieldengine.repository.custom.SearchAndAnalyticsRepositoryCustom.VenueOrderRow;
import com.yieldengine.repository.custom.SearchAndAnalyticsRepositoryCustomImpl;
import com.yieldengine.utils.CommonTextAndPageUtils;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.annotation.Isolation;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * CQRS Read & Analytics Synchronization Engine bridging PostgreSQL (System of Record)
 * and Elasticsearch 8 (Ultra-fast Read & Real-time Aggregation Store).
 */
@Slf4j
@Service
public class SearchAndAnalyticsSyncService implements ApplicationRunner {

    private static final ZoneId VN_ZONE = ZoneId.of("Asia/Ho_Chi_Minh");
    private static final DateTimeFormatter ORDER_TIME_FMT = DateTimeFormatter.ofPattern("dd/MM HH:mm");

    private final SearchAndAnalyticsRepositoryCustom searchAndAnalyticsRepository;
    private final ElasticsearchGatewayService esGateway;

    @Autowired
    public SearchAndAnalyticsSyncService(
            SearchAndAnalyticsRepositoryCustom searchAndAnalyticsRepository,
            ElasticsearchGatewayService esGateway
    ) {
        this.searchAndAnalyticsRepository = searchAndAnalyticsRepository;
        this.esGateway = esGateway;
    }

    public SearchAndAnalyticsSyncService(JdbcTemplate jdbcTemplate, ElasticsearchGatewayService esGateway) {
        this(new SearchAndAnalyticsRepositoryCustomImpl(jdbcTemplate), esGateway);
    }

    @Override
    @Profile("!test")
    public void run(ApplicationArguments args) {
        if (!esGateway.isEnabled()) return;
        try {
            if (esGateway.isHealthy()) {
                ReindexResponse res = syncAllFromDatabase();
                log.info("Elasticsearch initial CQRS sync completed: {} bookings, {} courts in {}ms",
                        res.indexedBookings(), res.indexedCourts(), res.durationMs());
            }
        } catch (Exception ex) {
            log.warn("Elasticsearch not reachable at startup; continuing with PostgreSQL live queries.");
        }
    }

    @Scheduled(fixedDelayString = "${elasticsearch.sync-interval-ms:30000}")
    public void scheduledDeltaSync() {
        if (!esGateway.isEnabled() || !esGateway.isHealthy()) return;
        try {
            syncAllFromDatabase();
        } catch (Exception ex) {
            log.debug("Scheduled ES sync skipped: {}", ex.getMessage());
        }
    }

    @Transactional(readOnly = true)
    public ReindexResponse syncAllFromDatabase() {
        long start = System.currentTimeMillis();
        if (!esGateway.isHealthy()) {
            return new ReindexResponse(
                    false, 0, 0, System.currentTimeMillis() - start,
                    "Elasticsearch chưa kết nối — hệ thống đang đọc dữ liệu trực tiếp từ PostgreSQL DB."
            );
        }

        esGateway.ensureIndicesExist();

        List<IndexDoc> courtDocs = searchAndAnalyticsRepository.loadCourtDocuments();
        List<IndexDoc> bookingDocs = searchAndAnalyticsRepository.loadBookingDocuments(VN_ZONE);

        int courtsIndexed = esGateway.bulkIndex(esGateway.getProperties().getCourtsIndex(), courtDocs);
        int bookingsIndexed = esGateway.bulkIndex(esGateway.getProperties().getBookingsIndex(), bookingDocs);

        long elapsed = System.currentTimeMillis() - start;
        return new ReindexResponse(
                true,
                bookingsIndexed,
                courtsIndexed,
                elapsed,
                String.format("Đã đồng bộ %d đơn đặt sân & %d cụm sân từ PostgreSQL sang Elasticsearch trong %dms.",
                        bookingsIndexed, courtsIndexed, elapsed)
        );
    }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public AnalyticsDashboardResponse getDashboardAnalytics(String scope, UUID tenantId, int days) {
        int clampedDays = Math.min(30, Math.max(3, days));
        long startMs = System.currentTimeMillis();

        LocalDate today = LocalDate.now(VN_ZONE);
        TimestampRange range = new TimestampRange(
                today.minusDays(clampedDays - 1).atStartOfDay(VN_ZONE).toInstant(),
                today.plusDays(1).atStartOfDay(VN_ZONE).toInstant()
        );

        AnalyticsDashboardAccumulator accumulator = new AnalyticsDashboardAccumulator(today, clampedDays);
        accumulator.acceptReservations(searchAndAnalyticsRepository.findAnalyticsReservations(range, tenantId));
        accumulator.acceptCapacities(searchAndAnalyticsRepository.findSlotCapacities(range, tenantId));
        accumulator.acceptPaymentChannels(searchAndAnalyticsRepository.findPaymentChannels(range, tenantId));

        Map<String, Long> ledger = new HashMap<>(searchAndAnalyticsRepository.findLedgerBalances(range, tenantId));
        ledger.put("WITHDRAWABLE_AVAILABLE", searchAndAnalyticsRepository.findAvailableBalance(tenantId));

        List<LessorOrderSummaryDto> recentOrders = tenantId == null ? List.of() : loadRecentOrdersFromDb(tenantId, 0, 25);
        return accumulator.build(
                scope,
                tenantId,
                searchAndAnalyticsRepository.findActiveCourtGroups(tenantId),
                recentOrders,
                ledger,
                startMs
        );
    }

    @Transactional(readOnly = true)
    public CourtSearchResponse searchCourts(String query, String sportCode, UUID tenantId) {
        long t0 = System.currentTimeMillis();
        String cleanQuery = query != null ? query.trim() : "";
        String cleanSport = (sportCode != null && !sportCode.isBlank() && !"ALL".equalsIgnoreCase(sportCode))
                ? sportCode.trim().toUpperCase(Locale.ROOT)
                : null;

        if (esGateway.isEnabled() && esGateway.isHealthy()) {
            CourtSearchResponse esHits = queryCourtsFromElasticsearch(cleanQuery, cleanSport, tenantId, t0);
            if (esHits != null) return esHits;
        }

        List<CourtSearchResultDto> hits = searchAndAnalyticsRepository.searchPublishedCourts(cleanQuery, cleanSport, tenantId);
        return new CourtSearchResponse("POSTGRESQL_DB", Math.max(1, System.currentTimeMillis() - t0), hits.size(), hits);
    }

    private CourtSearchResponse queryCourtsFromElasticsearch(
            String query, String sportCode, UUID tenantId, long startMs
    ) {
        List<Map<String, Object>> filters = new ArrayList<>();
        filters.add(Map.of("term", Map.of("publishStatus", "PUBLISHED")));
        if (sportCode != null) {
            filters.add(Map.of("term", Map.of("sportCode", sportCode)));
        }
        if (tenantId != null) {
            filters.add(Map.of("term", Map.of("tenantId", tenantId.toString())));
        }

        Map<String, Object> boolQuery = new LinkedHashMap<>();
        boolQuery.put("filter", filters);
        if (!query.isBlank()) {
            boolQuery.put("must", List.of(Map.of(
                    "multi_match", Map.of(
                            "query", query,
                            "fields", List.of("groupName^3", "venueName^2", "venueAddress", "sportName", "sportCode"),
                            "fuzziness", "AUTO"
                    )
            )));
        }

        JsonNode root = esGateway.searchIndex(
                esGateway.getProperties().getCourtsIndex(),
                Map.of("size", 50, "query", Map.of("bool", boolQuery))
        );
        if (root == null || root.path("hits").isMissingNode()) return null;
        return AdminAndAnalyticsBuilder.courtSearchFromElasticsearch(root, startMs);
    }

    @Transactional(readOnly = true)
    public List<LessorOrderSummaryDto> loadRecentOrdersFromDb(UUID tenantId, int page, int size) {
        var bounds = CommonTextAndPageUtils.boundedPageable(page, size, 100);
        return toOrderSummaries(searchAndAnalyticsRepository.findRecentVenueOrders(
                tenantId, bounds.getPageSize(), bounds.getOffset()));
    }

    List<LessorOrderSummaryDto> loadVenueOrdersForDay(UUID tenantId, Instant dayStart, Instant dayEnd, Instant asOf) {
        return toOrderSummaries(searchAndAnalyticsRepository.findDayVenueOrders(tenantId, dayStart, dayEnd, asOf));
    }

    private List<LessorOrderSummaryDto> toOrderSummaries(List<VenueOrderRow> rows) {
        return rows.stream()
                .map(row -> AdminAndAnalyticsBuilder.lessorOrderSummary(
                        row, VN_ZONE, ORDER_TIME_FMT, AnalyticsDashboardAccumulator.formatChannelName(row.paymentProvider())))
                .toList();
    }
}
