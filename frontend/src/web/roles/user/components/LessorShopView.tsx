import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { MessageSquare } from 'lucide-react';
import type {
  PublishedListing,
  VenueProviderInfo,
} from '@shared/types/marketplace';
import { formatSlotWindow, formatVnd } from '@shared/api/marketplaceApi';
import { EXPO_EASE, ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { ActionButton, PillSelect } from '@shared/components/ui/FairwayControls';
import { CourtShopeeReviewSection } from './CourtShopeeReviewSection';

interface LessorShopViewProps {
  listings: PublishedListing[];
  selectedProviderId: string | null;
  followedProviderIds: string[];
  onSelectProviderId: (providerId: string) => void;
  onToggleFollowProvider: (providerId: string) => void;
  onOpenLessorChat: (providerId: string, contextListing?: PublishedListing) => void;
  onSelectCourtFromShop: (listing: PublishedListing, preferredSlotStart?: string) => void;
  onBackToCourts: () => void;
}

type ShopTabId = 'OVERVIEW' | 'ALL_COURTS' | 'LEGAL_REVIEWS' | string;
type ShopSortId = 'POPULAR' | 'PRICE_ASC' | 'AVAILABILITY' | 'RATING_DESC';

interface VerifiedPlayerReview {
  id: string;
  playerName: string;
  sportTag: string;
  rating: number;
  dateLabel: string;
  comment: string;
}

function formatCompactCount(count: number, locale: string): string {
  if (count >= 1000) {
    const formatted = (count / 1000).toFixed(1);
    return `${locale.startsWith('vi') ? formatted.replace('.', ',') : formatted}k`;
  }
  return count.toLocaleString(locale);
}

export const LessorShopView: React.FC<LessorShopViewProps> = ({
  listings,
  selectedProviderId,
  followedProviderIds,
  onToggleFollowProvider,
  onOpenLessorChat,
  onSelectCourtFromShop,
  onBackToCourts,
}) => {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage?.toLowerCase().startsWith('en') ? 'en-US' : 'vi-VN';
  const [activeTab, setActiveTab] = useState<ShopTabId>('OVERVIEW');
  const [shopSearchQuery, setShopSearchQuery] = useState<string>('');
  const [shopSort, setShopSort] = useState<ShopSortId>('POPULAR');
  const [copiedProfileLink, setCopiedProfileLink] = useState<boolean>(false);

  const providers = useMemo<VenueProviderInfo[]>(() => {
    const map = new Map<string, VenueProviderInfo>();
    for (const item of listings) {
      if (item.provider && !map.has(item.provider.providerId)) {
        map.set(item.provider.providerId, item.provider);
      }
    }
    return Array.from(map.values());
  }, [listings]);

  const activeProvider = useMemo<VenueProviderInfo | null>(() => {
    if (providers.length === 0) return null;
    if (selectedProviderId) {
      const matched = providers.find((p) => p.providerId === selectedProviderId);
      if (matched) return matched;
    }
    return providers[0];
  }, [providers, selectedProviderId]);

  const shopListings = useMemo(() => {
    if (!activeProvider) return [];
    return listings.filter((l) => l.provider?.providerId === activeProvider.providerId);
  }, [listings, activeProvider]);

  const shopSportCategories = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of shopListings) {
      if (!map.has(item.sportCode)) {
        map.set(item.sportCode, item.sportName);
      }
    }
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }));
  }, [shopListings]);

  const filteredShopListings = useMemo(() => {
    const q = shopSearchQuery.trim().toLowerCase();
    const list = shopListings.filter((item) => {
      const matchesSportTab =
        activeTab === 'OVERVIEW' || activeTab === 'ALL_COURTS' || activeTab === 'LEGAL_REVIEWS'
          ? true
          : item.sportCode === activeTab;
      const matchesSearch =
        !q ||
        item.groupName.toLowerCase().includes(q) ||
        item.sportName.toLowerCase().includes(q) ||
        item.venueAddress.toLowerCase().includes(q);
      return matchesSportTab && matchesSearch;
    });

    return [...list].sort((a, b) => {
      if (shopSort === 'PRICE_ASC') return a.minPrice - b.minPrice;
      if (shopSort === 'RATING_DESC') return (b.avgRating ?? b.rating ?? 0) - (a.avgRating ?? a.rating ?? 0);
      if (shopSort === 'AVAILABILITY') {
        const capA = a.slotSummary?.maxAvailableCourts ?? a.upcomingSlots.reduce((sum, s) => sum + s.availableCourts, 0);
        const capB = b.slotSummary?.maxAvailableCourts ?? b.upcomingSlots.reduce((sum, s) => sum + s.availableCourts, 0);
        return capB - capA;
      }
      return (b.reviewCount ?? 0) - (a.reviewCount ?? 0);
    });
  }, [shopListings, activeTab, shopSearchQuery, shopSort]);

  if (!activeProvider) {
    return (
      <section className="bg-[#F8F9FA] py-16">
        <div className="mx-auto max-w-[1320px] px-4 sm:px-8 text-center">
          <p className="text-sm text-neutral-500">{t('userExtra.lessorShop.notFound')}</p>
          <ActionButton variant="outline" size="md" className="mt-4" onClick={onBackToCourts}>
            {t('userExtra.lessorShop.backToCourts')}
          </ActionButton>
        </div>
      </section>
    );
  }

  const isFollowed = followedProviderIds.includes(activeProvider.providerId);
  const followersDisplay = (activeProvider.followersCount ?? 12800) + (isFollowed ? 1 : 0);
  const totalReviews = shopListings.reduce((sum, l) => sum + (l.reviewCount ?? 0), 0);
  const ratedListings = shopListings.filter((l) => (l.reviewCount ?? 0) > 0);
  const avgRating =
    ratedListings.length > 0
      ? (
          ratedListings.reduce((sum, l) => sum + (l.avgRating ?? l.rating ?? 0), 0) / ratedListings.length
        ).toFixed(1)
      : '0.0';
  const coverImage =
    activeProvider.coverImageUrl ||
    shopListings[0]?.imageUrl ||
    '/images/sport-complex-aerial.jpg';
  const representativeListing = shopListings[0] ?? listings[0];
  const fallbackSport = shopListings[0]?.sportName ?? t('userExtra.lessorShop.defaultSport');
  const verifiedReviews: VerifiedPlayerReview[] = [
    {
      id: 'rev-1',
      playerName: t('userExtra.lessorShop.fallbackReviews.r1Name'),
      sportTag: fallbackSport,
      rating: 5,
      dateLabel: t('userExtra.lessorShop.fallbackReviews.r1Date'),
      comment: t('userExtra.lessorShop.fallbackReviews.r1Comment', { provider: activeProvider.providerName }),
    },
    {
      id: 'rev-2',
      playerName: t('userExtra.lessorShop.fallbackReviews.r2Name'),
      sportTag: fallbackSport,
      rating: 5,
      dateLabel: t('userExtra.lessorShop.fallbackReviews.r2Date'),
      comment: t('userExtra.lessorShop.fallbackReviews.r2Comment'),
    },
    {
      id: 'rev-3',
      playerName: t('userExtra.lessorShop.fallbackReviews.r3Name'),
      sportTag: fallbackSport,
      rating: 4.8,
      dateLabel: t('userExtra.lessorShop.fallbackReviews.r3Date'),
      comment: t('userExtra.lessorShop.fallbackReviews.r3Comment'),
    },
  ];

  const initials = activeProvider.providerName
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

  const handleCopyProfileLink = () => {
    const url = `${window.location.origin}/lessor/${encodeURIComponent(activeProvider.providerId)}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedProfileLink(true);
    window.setTimeout(() => setCopiedProfileLink(false), 1800);
  };

  return (
    <section className="bg-[#F5F7F6] pb-20 pt-8 sm:pt-10">
      <div className="mx-auto max-w-[1320px] px-4 sm:px-8 space-y-4 sm:space-y-6">
        {/* ================================================================= */}
        {/* CLEAN BREADCRUMB BAR (SINGLE LESSOR PROFILE — NO COMPETING SHOPS) */}
        {/* ================================================================= */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-neutral-500 min-w-0">
            <button
              type="button"
              onClick={onBackToCourts}
              className="shrink-0 inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 font-semibold text-[#0F172A] shadow-2xs hover:border-[#16422C] hover:text-[#16422C] transition-colors"
            >
              {t('userExtra.lessorShop.backToCourts')}
            </button>
            <span className="hidden sm:inline text-neutral-300">/</span>
            <span className="hidden sm:inline">{t('userExtra.lessorShop.breadcrumbProfile')}</span>
            <span className="hidden sm:inline text-neutral-300">/</span>
            <strong className="truncate text-[#0F172A]">{activeProvider.providerName}</strong>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3 py-1 text-[11px] font-semibold text-[#204E18]">
              <span>✓</span>
              <span>{t('userExtra.lessorShop.kycBadge')}</span>
            </span>
            <button
              type="button"
              onClick={handleCopyProfileLink}
              className="rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 text-[11.5px] font-semibold text-neutral-700 hover:border-[#16422C] hover:text-[#16422C] transition-colors"
            >
              {copiedProfileLink ? t('userExtra.lessorShop.copiedLink') : t('userExtra.lessorShop.shareProfile')}
            </button>
          </div>
        </div>

        {/* ================================================================= */}
        {/* REDESIGNED LUXURY LESSOR PROFILE HERO + TELEMETRY STRIP           */}
        {/* ================================================================= */}
        <motion.div
          key={activeProvider.providerId}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.34, ease: EXPO_EASE }}
          className="overflow-hidden rounded-[28px] border border-neutral-200/90 bg-white shadow-[0_18px_46px_rgba(15,23,42,0.06)]"
        >
          {/* Panoramic Cover Banner */}
          <div className="relative overflow-hidden px-4 pt-5 pb-5 sm:px-8 sm:pt-10 sm:pb-8 text-white">
            <img
              src={coverImage}
              alt={activeProvider.providerName}
              className="absolute inset-0 h-full w-full object-cover scale-105"
            />
            <div
              className="absolute inset-0 bg-gradient-to-r from-[#081A12]/95 via-[#0F2C1E]/88 to-[#0F172A]/82"
              aria-hidden="true"
            />
            <div
              className="absolute inset-0 bg-[radial-gradient(circle_at_85%_20%,rgba(231,247,212,0.16),transparent_55%)]"
              aria-hidden="true"
            />

            <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
              {/* Left Identity Block */}
              <div className="flex min-w-0 items-start gap-3 sm:items-center sm:gap-5">
                <div className="relative shrink-0 self-start sm:self-auto">
                  <div className="flex h-14 w-14 sm:h-20 sm:w-20 items-center justify-center rounded-[22px] border-2 border-[#E7F7D4]/45 bg-[#16422C] text-2xl font-bold tracking-tight text-[#E7F7D4] shadow-xl">
                    {initials}
                  </div>
                  <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#D9532F] px-2.5 py-0.5 text-[10px] font-bold tracking-wide text-white shadow-sm ring-2 ring-[#0B2217]">
                    {t('userExtra.lessorShop.favoritePlusBadge')}
                  </span>
                </div>

                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-white/15 px-2.5 sm:px-3 py-0.5 text-[11px] font-semibold text-[#E7F7D4] backdrop-blur-xs">
                      {activeProvider.badge}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200 border border-emerald-400/25">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      {activeProvider.onlineStatusLabel ?? t('userExtra.lessorShop.onlineDefault')}
                    </span>
                  </div>

                  <h1 className="text-2xl sm:text-[28px] font-bold tracking-[-0.02em] leading-tight text-white">
                    {activeProvider.providerName}
                  </h1>

                  <p className="max-w-2xl text-xs sm:text-[13px] leading-relaxed text-white/80">
                    {activeProvider.shopSlogan ?? t('userExtra.lessorShop.defaultSlogan')}{' '}
                    <span className="text-[#E7F7D4] font-medium">
                      • {activeProvider.district}, {activeProvider.city}
                    </span>
                  </p>
                </div>
              </div>

              {/* Right Action Buttons */}
              <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-2.5 lg:shrink-0">
                <button
                  type="button"
                  onClick={() => onToggleFollowProvider(activeProvider.providerId)}
                  className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full border px-3 sm:px-5 py-2.5 text-xs font-semibold transition-all ${
                    isFollowed
                      ? 'border-[#E7F7D4] bg-[#E7F7D4] text-[#0B2217] shadow-sm'
                      : 'border-white/40 bg-white/10 text-white backdrop-blur-xs hover:bg-white/20'
                  }`}
                >
                  <span>{isFollowed ? t('userExtra.lessorShop.followingBtn') : t('userExtra.lessorShop.followBtn')}</span>
                </button>

                <button
                  type="button"
                  onClick={() =>
                    onOpenLessorChat(activeProvider.providerId, representativeListing)
                  }
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-white px-3 sm:px-5 py-2.5 text-xs font-bold text-[#0F172A] shadow-md hover:bg-[#E7F7D4] hover:text-[#0B2217] transition-colors"
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4 fill-none stroke-current"
                    strokeWidth="2"
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M8 10h8M8 14h5m8-2a9 9 0 11-16.24 5.36L3 20l1.64-3.76A9 9 0 0121 12z"
                    />
                  </svg>
                  <span>{t('userExtra.lessorShop.chatNow')}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Structured 6-Metric Profile Strip (Zero awkward line-wrap) */}
          <div className="grid grid-cols-2 gap-px bg-neutral-200/75 sm:grid-cols-3 lg:grid-cols-6 border-b border-neutral-200/80">
            {[
              {
                label: t('userExtra.lessorShop.statScaleLabel'),
                value: t('userExtra.lessorShop.statScaleValue', { count: activeProvider.totalManagedCourts }),
                sub: t('userExtra.lessorShop.statScaleSub', { count: shopListings.length }),
                tone: 'text-[#16422C]',
              },
              {
                label: t('userExtra.lessorShop.statFollowersLabel'),
                value: formatCompactCount(followersDisplay, locale),
                sub: isFollowed ? t('userExtra.lessorShop.statFollowersSubFollowing') : t('userExtra.lessorShop.statFollowersSubDefault'),
                tone: 'text-[#0F172A]',
              },
              {
                label: t('userExtra.lessorShop.statRatingLabel'),
                value: `★ ${avgRating}`,
                sub: t('userExtra.lessorShop.statRatingSub', { count: formatCompactCount(totalReviews, locale) }),
                tone: 'text-amber-600',
              },
              {
                label: t('userExtra.lessorShop.statResponseLabel'),
                value: `${activeProvider.responseRatePct}%`,
                sub: activeProvider.responseTimeLabel,
                tone: 'text-[#16422C]',
              },
              {
                label: t('userExtra.lessorShop.statTenureLabel'),
                value: t('userExtra.lessorShop.statTenureValue', { years: activeProvider.yearsPartner }),
                sub: activeProvider.joinedLabel ?? t('userExtra.lessorShop.statTenureSubDefault'),
                tone: 'text-[#0F172A]',
              },
              {
                label: t('userExtra.lessorShop.statCommissionLabel'),
                value: t('userExtra.lessorShop.statCommissionValue', { rate: activeProvider.commissionRatePct }),
                sub: t('userExtra.lessorShop.statCommissionSub'),
                tone: 'text-[#0E4F7E]',
              },
            ].map((stat) => (
              <div key={stat.label} className="min-w-0 bg-white px-3 sm:px-4 py-3 sm:py-4">
                <div className="text-[11px] font-medium text-neutral-400">{stat.label}</div>
                <div className={`mt-1 tabular-nums text-[15px] font-bold ${stat.tone}`}>
                  {stat.value}
                </div>
                <div className="mt-0.5 truncate text-[10.5px] text-neutral-500">{stat.sub}</div>
              </div>
            ))}
          </div>

          {/* Partner Info Note Row (no fake voucher copy code) */}
          <div className="flex flex-col gap-2 bg-[#F8FAF8] px-4 sm:px-6 py-3.5 sm:flex-row sm:items-center sm:justify-between border-b border-neutral-200/75">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="rounded-md bg-[#16422C] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
                {t('userExtra.lessorShop.partnerInfoBadge')}
              </span>
              <strong className="text-[#0F172A]">
                {activeProvider.voucherLabel || t('userExtra.lessorShop.defaultVoucherLabel')}
              </strong>
              <span className="hidden md:inline text-neutral-400">•</span>
              <span className="hidden md:inline text-neutral-600">
                {t('userExtra.lessorShop.legalEntityPrefix')} <strong className="text-[#0E4F7E]">{activeProvider.legalEntityType ?? t('userExtra.lessorShop.kycVerifiedDefault')}</strong>
              </span>
            </div>

            <span className="text-[11px] font-medium text-neutral-500">
              {t('userExtra.lessorShop.partnerInfoNote')}
            </span>
          </div>

          {/* Storefront Tabs & In-Profile Search Bar */}
          <div className="flex min-w-0 flex-col gap-3 bg-white px-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
              {[
                { id: 'OVERVIEW', label: t('userExtra.lessorShop.tabOverview') },
                { id: 'ALL_COURTS', label: t('userExtra.lessorShop.tabAllCourts', { count: shopListings.length }) },
                ...shopSportCategories.map((sp) => ({ id: sp.code, label: sp.name })),
                { id: 'LEGAL_REVIEWS', label: t('userExtra.lessorShop.tabLegalReviews') },
              ].map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative shrink-0 px-4 py-4 text-xs sm:text-[13px] font-semibold transition-colors ${
                      active ? 'text-[#16422C]' : 'text-neutral-500 hover:text-[#0F172A]'
                    }`}
                  >
                    {tab.label}
                    {active && (
                      <motion.span
                        layoutId="lessor-profile-tab-indicator"
                        className="absolute inset-x-3 bottom-0 h-[3px] rounded-t-full bg-[#16422C]"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            {activeTab !== 'LEGAL_REVIEWS' && (
              <div className="flex flex-wrap items-center gap-2 pb-3.5 lg:pb-0">
                <input
                  type="search"
                  value={shopSearchQuery}
                  onChange={(e) => setShopSearchQuery(e.target.value)}
                  placeholder={t('userExtra.lessorShop.searchPlaceholder')}
                  aria-label={t('userExtra.lessorShop.searchAria')}
                  className="h-11 w-full min-w-0 sm:w-56 rounded-full border border-neutral-200 bg-[#F8F9FA] px-3.5 py-1.5 text-xs text-[#0F172A] placeholder:text-neutral-400 focus:border-[#16422C] focus:bg-white focus:outline-none"
                />
                <PillSelect
                  variant="pill"
                  menuAlign="right"
                  ariaLabel={t('userExtra.lessorShop.sortAria')}
                  value={shopSort}
                  onChange={(v) => setShopSort(v as ShopSortId)}
                  options={[
                    { value: 'POPULAR', label: t('userExtra.lessorShop.sortPopular') },
                    { value: 'PRICE_ASC', label: t('userExtra.lessorShop.sortPriceAsc') },
                    { value: 'AVAILABILITY', label: t('userExtra.lessorShop.sortAvailability') },
                    { value: 'RATING_DESC', label: t('userExtra.lessorShop.sortRatingDesc') },
                  ]}
                />
              </div>
            )}
          </div>
        </motion.div>

        {/* ================================================================= */}
        {/* BODY: LEGAL PROFILE & REVIEWS OR COURT STOREFRONT INVENTORY       */}
        {/* ================================================================= */}
        {activeTab === 'LEGAL_REVIEWS' ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left 7 Cols: Legal Profile & Verified Reviews */}
            <div className="min-w-0 lg:col-span-7 space-y-4 sm:space-y-6">
              <ScrollReveal className="rounded-[24px] border border-neutral-200/90 bg-white p-4 sm:p-6 shadow-2xs space-y-4">
                <div className="text-xs font-bold uppercase tracking-wider text-[#16422C]">
                  {t('userExtra.lessorShop.legalEyebrow')}
                </div>
                <h2 className="text-xl font-bold text-[#0F172A]">
                  {activeProvider.providerName}
                </h2>
                <p className="text-sm leading-relaxed text-neutral-600">
                  {activeProvider.platformGuarantee}
                </p>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs pt-2">
                  <div className="rounded-2xl bg-[#F8FAFC] p-4 border border-neutral-200/70">
                    <div className="text-neutral-400">{t('userExtra.lessorShop.legalEntityLabel')}</div>
                    <div className="mt-1 font-semibold text-[#0F172A]">
                      {activeProvider.legalEntityType ?? t('userExtra.lessorShop.kycValidDefault')}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-[#F8FAFC] p-4 border border-neutral-200/70">
                    <div className="text-neutral-400">{t('userExtra.lessorShop.managedAreaLabel')}</div>
                    <div className="mt-1 font-semibold text-[#0F172A]">
                      {activeProvider.district}, {activeProvider.city}
                    </div>
                  </div>
                </div>
              </ScrollReveal>

              {representativeListing ? (
                <CourtShopeeReviewSection
                  groupId={representativeListing.groupId}
                  groupName={activeProvider.providerName}
                  isAuthenticated={true}
                />
              ) : (
                <ScrollReveal className="rounded-[24px] border border-neutral-200/90 bg-white p-4 sm:p-6 shadow-2xs space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-bold text-[#0F172A]">
                      {t('userExtra.lessorShop.verifiedReviewsTitle')}
                    </h3>
                    <span className="tabular-nums text-xs font-bold text-amber-600">
                      ★ {avgRating} / 5.0
                    </span>
                  </div>
                  <div className="divide-y divide-neutral-100">
                    {verifiedReviews.map((rev) => (
                      <div key={rev.id} className="py-4 first:pt-1 last:pb-0">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-[#0F172A]">{rev.playerName}</span>
                          <span className="tabular-nums font-bold text-amber-600">★ {rev.rating.toFixed(1)}</span>
                        </div>
                        <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">{rev.comment}</p>
                      </div>
                    ))}
                  </div>
                </ScrollReveal>
              )}
            </div>

            {/* Right 5 Cols: Frozen Deposit Refund Tiers */}
            <ScrollReveal
              delay={0.06}
              className="min-w-0 lg:col-span-5 rounded-[24px] border border-neutral-200/90 bg-white p-4 sm:p-6 shadow-2xs h-fit space-y-4"
            >
              <h3 className="text-base font-bold text-[#0F172A]">
                {t('userExtra.lessorShop.refundTitle')}
              </h3>
              <p className="text-xs leading-relaxed text-neutral-500">
                {t('userExtra.lessorShop.refundSubtitle', { provider: activeProvider.providerName })}
              </p>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between rounded-xl bg-[#F4F8F4] px-4 py-3">
                  <span className="font-medium text-[#0F172A]">{t('userExtra.lessorShop.refundTier1Label')}</span>
                  <strong className="text-[#16422C]">{t('userExtra.lessorShop.refundTier1Value')}</strong>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-[#F4F8FB] px-4 py-3">
                  <span className="font-medium text-[#0F172A]">{t('userExtra.lessorShop.refundTier2Label')}</span>
                  <strong className="text-[#0E4F7E]">{t('userExtra.lessorShop.refundTier2Value')}</strong>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-amber-50 px-4 py-3">
                  <span className="font-medium text-[#0F172A]">{t('userExtra.lessorShop.refundTier3Label')}</span>
                  <strong className="text-amber-800">{t('userExtra.lessorShop.refundTier3Value')}</strong>
                </div>
              </div>
              <ActionButton
                variant="forest"
                size="md"
                className="w-full"
                onClick={() =>
                  onOpenLessorChat(activeProvider.providerId, representativeListing)
                }
              >
                <MessageSquare className="mr-1.5 h-3.5 w-3.5" />
                {t('userExtra.lessorShop.messageOwnerBtn')}
              </ActionButton>
            </ScrollReveal>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Highlight Trust Pillars on Overview Tab */}
            {activeTab === 'OVERVIEW' && (
              <ScrollReveal className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {[
                  {
                    title: t('userExtra.lessorShop.pillar1Title'),
                    desc: t('userExtra.lessorShop.pillar1Desc'),
                  },
                  {
                    title: t('userExtra.lessorShop.pillar2Title'),
                    desc: t('userExtra.lessorShop.pillar2Desc'),
                  },
                  {
                    title: t('userExtra.lessorShop.pillar3Title'),
                    desc: t('userExtra.lessorShop.pillar3Desc'),
                  },
                ].map((pillar) => (
                  <div
                    key={pillar.title}
                    className="rounded-2xl border border-neutral-200/80 bg-white px-5 py-4 shadow-2xs"
                  >
                    <div className="text-xs font-bold text-[#16422C]">{pillar.title}</div>
                    <p className="mt-1 text-[11.5px] leading-relaxed text-neutral-500">
                      {pillar.desc}
                    </p>
                  </div>
                ))}
              </ScrollReveal>
            )}

            {/* Section Heading */}
            <ScrollReveal className="flex flex-wrap items-center justify-between gap-3 px-1">
              <div>
                <h2 className="text-sm sm:text-base font-bold uppercase tracking-wider text-[#0F172A]">
                  {activeTab === 'OVERVIEW'
                    ? t('userExtra.lessorShop.sectionTitleOverview', { provider: activeProvider.providerName })
                    : t('userExtra.lessorShop.sectionTitleAll')}
                </h2>
                <p className="mt-0.5 text-xs text-neutral-500">
                  {t('userExtra.lessorShop.sectionSubtitle')}
                </p>
              </div>
              {activeTab === 'OVERVIEW' && shopListings.length > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab('ALL_COURTS')}
                  className="min-h-11 shrink-0 text-xs font-semibold text-[#16422C] hover:underline"
                >
                  {t('userExtra.lessorShop.viewAllBtn', { count: shopListings.length })}
                </button>
              )}
            </ScrollReveal>

            {/* Court Cards Grid */}
            {filteredShopListings.length === 0 ? (
              <div className="rounded-[24px] border border-dashed border-neutral-300 bg-white py-14 text-center">
                <p className="text-sm text-neutral-500">
                  {t('userExtra.lessorShop.emptySearch')}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setShopSearchQuery('');
                    setActiveTab('ALL_COURTS');
                  }}
                  className="mt-3 text-xs font-semibold text-[#16422C] hover:underline"
                >
                  {t('userExtra.lessorShop.showAllBtn')}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                {filteredShopListings.map((listing, idx) => {
                  const maxAvailable = Math.max(
                    0,
                    ...listing.upcomingSlots.map((s) => s.availableCourts)
                  );
                  const nextOpenSlot =
                    listing.upcomingSlots.find((s) => s.availableCourts > 0) ??
                    listing.upcomingSlots[0];
                  return (
                    <ScrollReveal
                      key={listing.groupId}
                      delay={Math.min(idx * 0.05, 0.2)}
                      className="group flex flex-col justify-between overflow-hidden rounded-[22px] border border-neutral-200/85 bg-white shadow-2xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#16422C]/60 hover:shadow-[0_18px_42px_rgba(22,66,44,0.1)]"
                    >
                      <div>
                        <div
                          onClick={() => onSelectCourtFromShop(listing)}
                          role="button"
                          tabIndex={0}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              onSelectCourtFromShop(listing);
                            }
                          }}
                          className="relative aspect-[16/10] w-full cursor-pointer overflow-hidden bg-neutral-100"
                        >
                          <img
                            src={listing.imageUrl || '/images/real-pickleball-outdoor.jpg'}
                            alt={listing.groupName}
                            loading="lazy"
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                          />
                          <div className="absolute left-3 top-3 flex items-center gap-1.5">
                            <span className="rounded-md bg-[#D9532F] px-2 py-0.5 text-[10px] font-bold text-white shadow-xs">
                              {t('userExtra.lessorShop.favoriteBadge')}
                            </span>
                            <span className="rounded-md bg-white/95 px-2 py-0.5 text-[10px] font-semibold text-[#0F172A]">
                              {listing.sportName}
                            </span>
                          </div>

                          <span
                            className={`absolute right-3 top-3 rounded-full px-2.5 py-0.5 tabular-nums text-[10.5px] font-semibold ${
                              maxAvailable > 0
                                ? 'bg-[#16422C] text-[#E7F7D4]'
                                : 'bg-rose-600 text-white'
                            }`}
                          >
                            {maxAvailable > 0 ? t('userExtra.lessorShop.courtsAvailable', { count: maxAvailable }) : t('userExtra.lessorShop.soldOutBadge')}
                          </span>

                          <div className="absolute inset-x-0 bottom-0 flex items-center justify-between bg-gradient-to-t from-black/70 via-black/25 to-transparent px-3.5 pb-2.5 pt-6 text-[10.5px] text-white">
                            <span className="rounded bg-[#E7F7D4] px-2 py-0.5 font-semibold text-[#16422C]">
                              {t('userExtra.lessorShop.depositBadge', { pct: listing.depositPercent })}
                            </span>
                            <span className="font-medium">{t('userExtra.lessorShop.minutesPerSlot', { minutes: listing.slotMinutes })}</span>
                          </div>
                        </div>

                        <div className="p-4">
                          <button
                            type="button"
                            onClick={() => onSelectCourtFromShop(listing)}
                            className="line-clamp-2 text-left text-[15px] font-semibold leading-snug text-[#0F172A] hover:text-[#16422C]"
                          >
                            {listing.groupName}
                          </button>

                          <div className="mt-2 flex items-baseline justify-between gap-2">
                            <div className="tabular-nums text-[16px] font-bold text-[#D9532F]">
                              {formatVnd(listing.minPrice)}
                              <span className="text-[11px] font-normal text-neutral-400">
                                {' '}
                                – {formatVnd(listing.maxPrice)}
                              </span>
                            </div>
                            <span
                              className={`tabular-nums text-xs font-semibold ${
                                (listing.reviewCount ?? 0) > 0 ? 'text-amber-600' : 'text-neutral-500'
                              }`}
                            >
                              ★ {(listing.avgRating ?? listing.rating ?? 0).toFixed(1)} ({listing.reviewCount ?? 0})
                            </span>
                          </div>

                          <p className="mt-1 truncate text-xs text-neutral-500">
                            {listing.venueAddress}
                          </p>

                          {nextOpenSlot && (
                            <div className="mt-3 flex items-center justify-between rounded-xl border border-neutral-200/80 bg-[#F8F9FA] px-3 py-2 text-xs">
                              <span className="tabular-nums font-medium text-[#0F172A]">
                                {t('userExtra.lessorShop.nextSlotPrefix', { window: formatSlotWindow(nextOpenSlot.slotStart, nextOpenSlot.slotEnd) })}
                              </span>
                              <span className="tabular-nums font-bold text-[#16422C]">
                                {formatVnd(nextOpenSlot.currentDynamicPrice)}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 border-t border-neutral-100 bg-[#FAFAFA] text-xs font-semibold">
                        <button
                          type="button"
                          onClick={() => onOpenLessorChat(activeProvider.providerId, listing)}
                          className="inline-flex items-center justify-center gap-1.5 border-r border-neutral-100 py-3 text-neutral-600 hover:bg-white hover:text-[#16422C] transition-colors"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                          {t('userExtra.lessorShop.askAboutSlot')}
                        </button>
                        <button
                          type="button"
                          onClick={() => onSelectCourtFromShop(listing, nextOpenSlot?.slotStart)}
                          className="py-3 text-[#16422C] hover:bg-[#E7F7D4]/50 transition-colors"
                        >
                          {t('userExtra.lessorShop.bookNowBtn')}
                        </button>
                      </div>
                    </ScrollReveal>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
};
