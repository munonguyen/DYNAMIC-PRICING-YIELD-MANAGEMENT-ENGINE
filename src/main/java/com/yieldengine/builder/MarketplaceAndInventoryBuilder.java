package com.yieldengine.builder;

import com.yieldengine.entity.LessorApplication;
import com.yieldengine.entity.ResourceGroup;
import com.yieldengine.entity.ResourceGroupMedia;
import com.yieldengine.record.marketplace.CourtAddOn;
import com.yieldengine.record.marketplace.CourtMediaDto;
import com.yieldengine.record.marketplace.CourtSpecsDto;
import com.yieldengine.record.marketplace.LessorApplicationResponse;
import com.yieldengine.record.marketplace.ListingSlotSummaryDto;
import com.yieldengine.record.marketplace.PublishedListingResponse;
import com.yieldengine.record.marketplace.SlotListingQuoteDto;

import lombok.AccessLevel;
import lombok.NoArgsConstructor;

import java.util.List;

/**
 * Centralized builders for Lessor Onboarding and Marketplace Court Listing DTOs.
 */
@NoArgsConstructor(access = AccessLevel.PRIVATE)
public final class MarketplaceAndInventoryBuilder {

    public static LessorApplicationResponse lessorApplication(
            LessorApplication app,
            String maskedCccd,
            String maskedBank
    ) {
        return LessorApplicationResponse.builder()
                .id(app.getId())
                .referenceCode(app.getReferenceCode())
                .businessType(app.getBusinessType())
                .legalEntityName(app.getLegalEntityName())
                .representativeFullName(app.getRepresentativeFullName())
                .maskedCccdNumber(maskedCccd)
                .taxCode(app.getTaxCode())
                .businessLicenseNumber(app.getBusinessLicenseNumber())
                .venueName(app.getVenueName())
                .venueAddress(app.getVenueAddress())
                .city(app.getCity())
                .district(app.getDistrict())
                .sportCodes(app.getSportCodes())
                .totalCourts(app.getTotalCourts())
                .propertyRightType(app.getPropertyRightType())
                .propertyDocumentNumber(app.getPropertyDocumentNumber())
                .propertyExpiryDate(app.getPropertyExpiryDate())
                .pcccCertificateNumber(app.getPcccCertificateNumber())
                .bankCode(app.getBankCode())
                .maskedBankAccountNumber(maskedBank)
                .bankAccountHolder(app.getBankAccountHolder())
                .proposedDepositPercent(app.getProposedDepositPercent())
                .acceptedCommissionRate(app.getAcceptedCommissionRate())
                .otpVerified(app.getOtpVerifiedAt() != null)
                .riskScore(app.getRiskScore())
                .internalRiskFlags(app.getInternalRiskFlags())
                .validationSummary(app.getValidationSummary())
                .status(app.getStatus())
                .provisionedTenantId(app.getProvisionedTenantId())
                .reviewNote(app.getReviewNote())
                .createdAt(app.getCreatedAt())
                .reviewedAt(app.getReviewedAt())
                .representativeDob(app.getRepresentativeDob())
                .representativeGender(app.getRepresentativeGender())
                .cccdIssueDate(app.getCccdIssueDate())
                .cccdIssuePlace(app.getCccdIssuePlace())
                .contactPhone(app.getContactPhone())
                .contactEmail(app.getContactEmail())
                .businessLicenseIssuedDate(app.getBusinessLicenseIssuedDate())
                .fireSafetyConfirmed(app.isFireSafetyConfirmed())
                .sportSafetyConfirmed(app.isSportSafetyConfirmed())
                .legalCommitmentsAccepted(app.isLegalCommitmentsAccepted())
                .cccdFrontStorageKey(app.getCccdFrontStorageKey())
                .cccdBackStorageKey(app.getCccdBackStorageKey())
                .businessDocStorageKey(app.getBusinessDocStorageKey())
                .courtPhotoStorageKey(app.getCourtPhotoStorageKey())
                .build();
    }

    public static PublishedListingResponse publishedListing(
            ResourceGroup group,
            String resolvedGroupName,
            String resolvedVenueName,
            String resolvedVenueAddress,
            String resolvedSportName,
            String cover,
            List<CourtMediaDto> gallery,
            List<SlotListingQuoteDto> topSlots,
            List<CourtAddOn> resolvedAddOns,
            int totalUnits,
            double avgRating,
            int reviewCount,
            ListingSlotSummaryDto slotSummary,
            CourtSpecsDto specsDto
    ) {
        return PublishedListingResponse.builder()
                .groupId(group.getId())
                .groupCode(group.getCode())
                .groupName(resolvedGroupName)
                .tenantId(group.getTenant().getId())
                .venueName(resolvedVenueName)
                .venueAddress(resolvedVenueAddress)
                .sportCode(group.getSportType().getCode())
                .sportName(resolvedSportName)
                .basePrice(group.getBasePrice())
                .minPrice(group.getMinPrice())
                .maxPrice(group.getMaxPrice())
                .depositPercent(group.getDepositPercent())
                .slotMinutes(group.getSlotMinutes())
                .checkinMode(group.resolveEffectiveCheckinMode())
                .imageUrl(cover)
                .galleryMedia(gallery)
                .upcomingSlots(topSlots)
                .published("PUBLISHED".equals(group.getPublishStatus()))
                .addOnServices(resolvedAddOns)
                .staffChatEnabled(Boolean.TRUE.equals(group.getTenant().getIsStaffChatEnabled()))
                .totalUnits(totalUnits)
                .maxAdvanceDays(group.resolvedMaxAdvanceDays())
                .allowNextMonthBooking(Boolean.TRUE.equals(group.getAllowNextMonthBooking()))
                .maxDurationHours(group.resolvedMaxDurationHours())
                .avgRating(avgRating)
                .reviewCount(reviewCount)
                .slotSummary(slotSummary)
                .description(group.getDescription())
                .specs(specsDto)
                .balancePaymentMode(group.getBalancePaymentMode())
                .acceptedPaymentProviders(group.getTenant().resolveAcceptedPaymentProviders())
                .rentalMode(group.getRentalMode() != null ? group.getRentalMode().name() : "FIXED_SLOT")
                .meteredHourlyRateVnd(group.getMeteredHourlyRateVnd())
                .meteredBillingIncrementMinutes(group.getMeteredBillingIncrementMinutes())
                .meteredMinimumBillableMinutes(group.getMeteredMinimumBillableMinutes())
                .build();
    }

    public static CourtMediaDto courtMedia(ResourceGroupMedia media, String staticAssetSource) {
        String publicUrl = staticAssetSource.equals(media.getStorageSource())
                ? media.getStorageKey()
                : "/api/v1/media/" + media.getId() + "/content";

        return CourtMediaDto.builder()
                .mediaId(media.getId())
                .groupId(media.getResourceGroupId())
                .url(publicUrl)
                .fileName(media.getFileName())
                .contentType(media.getContentType())
                .fileSizeBytes(media.getFileSizeBytes())
                .caption(media.getCaption())
                .sourceType(media.getStorageSource())
                .isCover(media.isCover())
                .displayOrder(media.getDisplayOrder())
                .createdAt(media.getCreatedAt())
                .build();
    }
}

