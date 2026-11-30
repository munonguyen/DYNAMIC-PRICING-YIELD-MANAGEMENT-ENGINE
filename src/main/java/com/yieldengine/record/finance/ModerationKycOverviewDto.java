package com.yieldengine.record.finance;

import java.util.List;

/**
 * Aggregated KYC moderation overview for MODERATOR and ADMIN consoles.
 */
public record ModerationKycOverviewDto(
        long pendingBankKycCount,
        long pendingIdentityKycCount,
        long pendingPartnerAppCount,
        List<TenantBankKycRequestDto> bankKycRequests,
        List<PersonalIdentityKycDto> identityKycSubmissions
) {}

