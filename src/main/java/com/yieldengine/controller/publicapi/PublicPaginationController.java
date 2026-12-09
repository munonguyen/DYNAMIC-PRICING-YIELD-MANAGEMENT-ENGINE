package com.yieldengine.controller.publicapi;

import com.yieldengine.record.discovery.CourtDiscoverySearchResponse;
import com.yieldengine.record.pagination.*;
import com.yieldengine.service.CourtDiscoveryService;

import lombok.RequiredArgsConstructor;

import org.springframework.http.*;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class PublicPaginationController {
    private final CourtDiscoveryService discovery;
    private final com.yieldengine.security.RbacGuard guard;
    private final com.yieldengine.service.pagination.VenuePageService venues;
    private final com.yieldengine.service.PublishedCataloguePageService catalogue;

    @GetMapping("/listings/page")
    public ResponseEntity<PageResponse<PublishedListingPageItem>> listings(
            @RequestParam(defaultValue = "") String q,
            @RequestParam(defaultValue = "ALL") String sport,
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(required = false) String formatCode,
            @RequestParam(required = false) Integer players,
            @RequestParam(required = false) String rentalMode,
            @RequestParam(required = false) java.time.Instant from,
            @RequestParam(required = false) java.time.Instant to,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(
                        catalogue.read(
                                q,
                                sport,
                                tenantId,
                                formatCode,
                                players,
                                rentalMode,
                                from,
                                to,
                                new PageWindow(page, size)));
    }

    @GetMapping("/search/courts/page")
    public ResponseEntity<PageResponse<CourtDiscoverySearchResponse.Hit>> search(
            @RequestParam(defaultValue = "") String q,
            @RequestParam(defaultValue = "ALL") String sport,
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(required = false) String formatCode,
            @RequestParam(required = false) Integer players,
            @RequestParam(required = false) String rentalMode,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        var window = new PageWindow(page, size);
        var result =
                discovery.search(
                        q,
                        sport,
                        tenantId,
                        formatCode,
                        players,
                        rentalMode,
                        size,
                        Math.toIntExact(window.offset()));
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(PageResponse.of(result.hits(), window, result.totalHits()));
    }

    @GetMapping("/lessor/reviews/page")
    public ResponseEntity<PageResponse<com.yieldengine.record.review.CourtReviewItemDto>> reviews(
            @RequestParam(required = false) UUID tenantId,
            @RequestParam(required = false) Integer star,
            @RequestParam(defaultValue = "false") boolean unrepliedOnly,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        UUID tenant = guard.resolveAuthorizedTenantId(tenantId, "MANAGER", "STAFF");
        return ResponseEntity.ok()
                .cacheControl(CacheControl.noStore())
                .body(venues.reviews(tenant, star, unrepliedOnly, new PageWindow(page, size)));
    }
}
