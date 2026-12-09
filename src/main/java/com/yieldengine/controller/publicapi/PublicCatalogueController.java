package com.yieldengine.controller.publicapi;

import com.yieldengine.dto.response.PriceQuoteResponse;
import com.yieldengine.entity.SportType;
import com.yieldengine.record.analytics.CourtSearchResponse;
import com.yieldengine.record.marketplace.PublishedListingResponse;
import com.yieldengine.service.InventoryService;
import com.yieldengine.service.CourtFloorPlanService;
import com.yieldengine.service.PricingEngineService;
import com.yieldengine.service.SearchAndAnalyticsSyncService;
import com.yieldengine.security.AuthContext;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Tag(name = "[PUBLIC] Discovery, Search & Pricing Quote", description = "Public storefront browsing, sport catalogue, Elasticsearch full-text search & live dynamic price quote")
@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class PublicCatalogueController {

    private final InventoryService inventoryService;
    private final SearchAndAnalyticsSyncService syncService;
    private final PricingEngineService pricingEngineService;
    private final CourtFloorPlanService floorPlans;
    private final com.yieldengine.service.CourtDiscoveryService discovery;

    @Operation(summary = "[PUBLIC] Read court positions and availability for the selected slot & duration")
    @GetMapping("/listings/{groupId}/court-availability")
    public ResponseEntity<CourtFloorPlanService.BookingAvailability> getCourtAvailability(
            @PathVariable UUID groupId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant slotStart,
            @RequestParam(defaultValue = "1") int durationSlots) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(floorPlans.loadBookingAvailability(groupId, slotStart, durationSlots));
    }

    @Operation(summary = "[PUBLIC] Browse date-scoped multi-hour available blocks within venue booking horizon")
    @GetMapping("/listings/{groupId}/slots")
    public ResponseEntity<List<com.yieldengine.record.marketplace.SlotListingQuoteDto>> getGroupSlotsForDate(
            @PathVariable UUID groupId,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) java.time.LocalDate date,
            @RequestParam(defaultValue = "1") int durationSlots) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(inventoryService.browseGroupSlotsForDate(groupId, date, durationSlots));
    }

    @Operation(summary = "[PUBLIC] List active sport types (UC-04)")
    @GetMapping("/sport-types")
    public ResponseEntity<List<SportType>> listSportTypes() {
        return ResponseEntity.ok(inventoryService.listActiveSportTypes());
    }

    @Operation(summary = "[PUBLIC] Browse published court listings with dynamic prices & real availability (UC-11)")
    @GetMapping("/listings")
    public ResponseEntity<List<PublishedListingResponse>> browseListings(
            @RequestParam(required = false) String sport,
            @RequestParam(required = false) UUID tenant,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant to
    ) {
        return ResponseEntity.ok(inventoryService.browsePublishedListings(sport, tenant, from, to));
    }

    @Operation(summary = "[PUBLIC] Canonical court discovery with sport, format, players and rental-mode filters")
    @GetMapping("/search/courts")
    public ResponseEntity<com.yieldengine.record.discovery.CourtDiscoverySearchResponse> searchCourts(
            @RequestParam(required=false,defaultValue="") String q,
            @RequestParam(required=false,defaultValue="ALL") String sport,
            @RequestParam(required=false) UUID tenantId,
            @RequestParam(required=false) String formatCode,
            @RequestParam(required=false) Integer players,
            @RequestParam(required=false) String rentalMode,
            @RequestParam(defaultValue="50") int limit,
            @RequestParam(defaultValue="0") int offset) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(discovery.search(q,sport,tenantId,formatCode,players,rentalMode,limit,offset));
    }

    @GetMapping("/catalogue/court-formats")
    public ResponseEntity<com.yieldengine.record.discovery.CourtFormatCatalogue> courtFormats() {
        return ResponseEntity.ok().body(discovery.catalogue());
    }

    @Operation(summary = "[PUBLIC] Nearby published rentals; estimated straight-line distance, not availability")
    @PostMapping("/search/courts/nearby")
    public ResponseEntity<com.yieldengine.record.discovery.NearbyCourtSearchResponse> nearbyCourts(
            @jakarta.validation.Valid @RequestBody com.yieldengine.record.discovery.NearbyCourtSearchRequest request) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(discovery.searchNearby(request));
    }

    @GetMapping("/catalogue/court-play-profiles")
    public ResponseEntity<List<com.yieldengine.record.discovery.CourtPlayProfileResponse>> courtProfiles(
            @RequestParam(required=false) List<UUID> groupIds) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(discovery.profiles(groupIds));
    }

    @Operation(
            summary = "[PUBLIC] Get dynamic price quote & stateless PriceLockToken",
            description = "Returns a signed PriceLockToken scoped to the authenticated customer."
    )
    @GetMapping("/pricing/quote")
    public ResponseEntity<PriceQuoteResponse> getPriceQuote(
            @RequestParam UUID groupId,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) Instant slotStart,
            @RequestParam(defaultValue = "1") int durationSlots
    ) {
        inventoryService.getVisibleResourceGroup(groupId);
        String audience = AuthContext.current().map(actor -> actor.userId().toString()).orElse("ANONYMOUS");
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(pricingEngineService.getPriceQuote(groupId, slotStart, audience, durationSlots));
    }
}

