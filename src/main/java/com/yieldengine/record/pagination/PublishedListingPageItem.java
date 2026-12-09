package com.yieldengine.record.pagination;

import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.yieldengine.record.discovery.CourtPlayProfileResponse;
import com.yieldengine.record.marketplace.PublishedListingResponse;

/** The canonical listing fields plus the discovery profile, read in the same transaction. */
public record PublishedListingPageItem(
        @JsonUnwrapped PublishedListingResponse listing, CourtPlayProfileResponse playProfile) {}
