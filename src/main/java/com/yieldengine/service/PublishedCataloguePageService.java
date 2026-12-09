package com.yieldengine.service;

import com.yieldengine.entity.ResourceGroup;
import com.yieldengine.record.discovery.CourtDiscoverySearchResponse;
import com.yieldengine.record.pagination.PageResponse;
import com.yieldengine.record.pagination.PageWindow;
import com.yieldengine.record.pagination.PublishedListingPageItem;
import com.yieldengine.repository.pagination.PublishedGroupPageReader;
import com.yieldengine.validate.InventoryAndPolicyValidator;

import lombok.RequiredArgsConstructor;

import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class PublishedCataloguePageService {
    private final CourtDiscoveryService discovery;
    private final PublishedGroupPageReader groups;
    private final InventoryService inventory;
    private final InventoryAndPolicyValidator validator;

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public PageResponse<PublishedListingPageItem> read(
            String q,
            String sport,
            UUID tenantId,
            String formatCode,
            Integer players,
            String rentalMode,
            Instant from,
            Instant to,
            PageWindow window) {
        Instant start = from != null ? from : Instant.now();
        Instant end = to != null ? to : start.plus(Duration.ofDays(2));
        validator.validateScheduleDateWindow(start, end);
        var page =
                discovery.search(
                        q,
                        sport,
                        tenantId,
                        formatCode,
                        players,
                        rentalMode,
                        window.size(),
                        Math.toIntExact(window.offset()));
        var ids = page.hits().stream().map(hit -> hit.groupId()).toList();
        var profiles =
                page.hits().stream()
                        .collect(
                                Collectors.toMap(
                                        CourtDiscoverySearchResponse.Hit::groupId,
                                        CourtDiscoverySearchResponse.Hit::playProfile));
        var byId =
                groups.read(ids).stream()
                        .collect(Collectors.toMap(ResourceGroup::getId, Function.identity()));
        // Preserve discovery's stable name/ID order after a single bounded hydration query.
        var ordered =
                ids.stream()
                        .map(
                                id -> {
                                    var group = byId.get(id);
                                    if (group == null)
                                        throw new IllegalStateException(
                                                "Catalogue snapshot changed while reading a page.");
                                    return group;
                                })
                        .toList();
        return PageResponse.of(
                inventory.assembleListings(ordered, start, end).stream()
                        .map(
                                listing ->
                                        new PublishedListingPageItem(
                                                listing, profiles.get(listing.groupId())))
                        .toList(),
                window,
                page.totalHits());
    }
}
