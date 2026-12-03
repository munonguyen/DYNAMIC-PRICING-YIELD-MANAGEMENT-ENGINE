package com.yieldengine.record.marketplace;

import lombok.Builder;

import java.util.List;
import java.util.UUID;

@Builder
public record PublishedListingResponse(
        UUID groupId,
        String groupCode,
        String groupName,
        UUID tenantId,
        String venueName,
        String venueAddress,
        String sportCode,
        String sportName,
        Long basePrice,
        Long minPrice,
        Long maxPrice,
        Short depositPercent,
        Integer slotMinutes,
        String checkinMode,
        String imageUrl,
        List<CourtMediaDto> galleryMedia,
        List<SlotListingQuoteDto> upcomingSlots,
        boolean published,
        List<CourtAddOn> addOnServices,
        boolean staffChatEnabled,
        int totalUnits,
        int maxAdvanceDays,
        boolean allowNextMonthBooking,
        int maxDurationHours,
        double avgRating,
        int reviewCount,
        ListingSlotSummaryDto slotSummary,
        String description,
        CourtSpecsDto specs,
        String balancePaymentMode,
        List<String> acceptedPaymentProviders,
        String rentalMode,
        Long meteredHourlyRateVnd,
        Integer meteredBillingIncrementMinutes,
        Integer meteredMinimumBillableMinutes
) {
}
