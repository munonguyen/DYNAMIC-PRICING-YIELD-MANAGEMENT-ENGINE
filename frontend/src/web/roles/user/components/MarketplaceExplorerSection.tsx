import { useNearbyCourts } from './nearby/useNearbyCourts';
import { NearbyControls, nearbyText } from './nearby/NearbyControls';
import { NearbyProximityStrip } from './nearby/NearbyProximityStrip';
import { formatNearbyDistance, mapsDirectionsUrl } from '@shared/api/nearbyCourtsApi';
import { COURT_FORMATS } from '@shared/data/courtFormats';
import {
  courtFormatLabel,
  formatsForSport,
  matchesCourtDiscovery,
  matchesDeclaredFormatQuery,
  sportFormatBriefLabel,
} from '@shared/utils/courtDiscovery';
import { CourtPlayBadges } from '@shared/components/court-discovery/CourtPlayBadges';
import { HourlyRentalSample } from '@shared/components/court-discovery/HourlyRentalSample';
import '@shared/i18n/courtDiscovery';
import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Users, ChevronDown, LayoutGrid, Wallet, Info, RotateCcw } from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import type {
  PriceQuote,
  PublishedListing,
  RoleCode,
  SportTypeItem,
  VenueAnnouncement,
  VenueLocationInfo,
} from '@shared/types/marketplace';
import { formatSlotWindow, formatVnd } from '@shared/api/marketplaceApi';
import { fetchPublishedListingsPage } from '@shared/api/paginationApi';
import { usePaginatedQuery } from '@shared/hooks/usePaginatedQuery';
import { EXPO_EASE, ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { ActionButton, PillSelect } from '@shared/components/ui/FairwayControls';
import { PaginationBar } from '@shared/components/ui/PaginationBar';
import { CourtDetailView } from './CourtDetailView';
import type { BookingCourtPickerControls } from './BookingCourtPicker';

const SPORT_FALLBACK_IMAGES: Record<string, string> = {
  PICKLEBALL: '/images/real-pickleball-outdoor.jpg',
  FOOTBALL: '/images/real-football-turf.jpg',
  BADMINTON: '/images/real-badminton-indoor.jpg',
  TENNIS: '/images/sport-tennis-sunny.jpg',
  BASKETBALL: '/images/real-basketball-indoor.jpg',
};

interface MarketplaceExplorerSectionProps {
  sports: SportTypeItem[];
  listings: PublishedListing[];
  locations: VenueLocationInfo[];
  announcements: VenueAnnouncement[];
  activeRole?: RoleCode;
  isAuthenticated?: boolean;
  selectedLocationId: string;
  onSelectLocationId: (id: string) => void;
  onOpenAnnouncementsPage: () => void;
  selectedSport: string;
  onSelectSport: (code: string) => void;
  checkinFilter: 'ALL' | 'QR_STAFF' | 'PIN_COUNTER' | 'QR_AND_PIN' | 'MANUAL';
  onChangeCheckinFilter: (mode: 'ALL' | 'QR_STAFF' | 'PIN_COUNTER' | 'QR_AND_PIN' | 'MANUAL') => void;
  activeListing: PublishedListing | null;
  activeSlotStart: string | null;
  activeQuote: PriceQuote | null;
  quoteLoading: boolean;
  countdownLabel: string;
  onSelectSlot: (listing: PublishedListing, slotStart: string, durationSlots?: number) => void;
  courtPicker: BookingCourtPickerControls;
  onProceedToHold: () => void;
  onOpenVenueChat: (listing: PublishedListing) => void;
  onOpenLessorShop?: (providerId: string) => void;
  requestedDetailGroupId?: string | null;
  onClearRequestedDetail?: () => void;
  selectedServiceQuantities?: Record<string, number>;
  onChangeServiceQuantity?: (serviceId: string, nextQty: number) => void;
  onClearServices?: () => void;
  onOpenManageServicesInternal?: () => void;
  onUploadCourtPhoto?: (
    groupId: string,
    file: File,
    caption: string,
    isCover: boolean
  ) => Promise<{ persistedToBackend: boolean }>;
  onSetCoverCourtPhoto?: (groupId: string, mediaId: string) => Promise<void>;
  onDeleteCourtPhoto?: (groupId: string, mediaId: string) => Promise<void>;
}

export const MarketplaceExplorerSection: React.FC<MarketplaceExplorerSectionProps> = ({
  sports,
  listings,
  locations,
  announcements,
  activeRole = 'USER',
  isAuthenticated = false,
  selectedLocationId,
  onSelectLocationId,
  onOpenAnnouncementsPage,
  selectedSport,
  onSelectSport,
  checkinFilter,
  onChangeCheckinFilter,
  activeListing,
  activeSlotStart,
  activeQuote,
  quoteLoading,
  countdownLabel,
  onSelectSlot,
  courtPicker,
  onProceedToHold,
  onOpenVenueChat,
  onOpenLessorShop,
  requestedDetailGroupId,
  onClearRequestedDetail,
  selectedServiceQuantities,
  onChangeServiceQuantity,
  onClearServices,
  onOpenManageServicesInternal,
  onUploadCourtPhoto,
  onSetCoverCourtPhoto,
  onDeleteCourtPhoto,
}) => {
  const { t, i18n } = useTranslation();
  const reducedMotion = useReducedMotion();
  const { t: dc } = useTranslation('courtDiscovery');
  const [formatFilter, setFormatFilter] = useState('ALL');
  const [playersFilter, setPlayersFilter] = useState('ALL');
  const [rentalFilter, setRentalFilter] = useState<'ALL' | 'FIXED_SLOT' | 'METERED'>('ALL');
  const availableFormats = COURT_FORMATS.filter(f => selectedSport === 'ALL' || f.sportCode === selectedSport);
  const availablePlayerCounts = Array.from(new Set(availableFormats.map(f => f.simultaneousPlayers))).sort((a, b) => a - b);
  const discoveryFilters = { formatCode: formatFilter === 'ALL' ? undefined : formatFilter, players: playersFilter === 'ALL' ? undefined : Number(playersFilter), rentalMode: rentalFilter === 'ALL' ? undefined : rentalFilter };
  useEffect(() => { setFormatFilter('ALL'); setPlayersFilter('ALL'); }, [selectedSport]);
  const currentLang = i18n.resolvedLanguage || i18n.language || 'vi';
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState<string>('');
  const [availabilityFilter, setAvailabilityFilter] = useState<'ALL' | 'AVAILABLE' | 'PLENTY'>('ALL');
  const [timePeriodFilter, setTimePeriodFilter] = useState<'ALL' | 'MORNING' | 'AFTERNOON' | 'EVENING'>('ALL');
  const [durationFilter, setDurationFilter] = useState<'ALL' | '60' | '90'>('ALL');
  const [sortBy, setSortBy] = useState<'RECOMMENDED' | 'PRICE_ASC' | 'CAPACITY_DESC'>('RECOMMENDED');
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [showCapacityGuide, setShowCapacityGuide] = useState(false);
  const activeAdvancedFilterCount = [
    formatFilter, playersFilter, rentalFilter, selectedLocationId,
    timePeriodFilter, durationFilter, checkinFilter,
  ].filter((value) => value !== 'ALL').length + (sortBy !== 'RECOMMENDED' ? 1 : 0);
  const [nearbyPage, setNearbyPage] = useState<number>(1);
  const [detailListingId, setDetailListingId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearchQuery(searchQuery.trim()), 220);
    return () => window.clearTimeout(timer);
  }, [searchQuery]);

  const selectedLocationObj = locations.find((loc) => loc.locationId === selectedLocationId) ?? null;
  // locationId is a UI identifier, not necessarily a tenant UUID; never send it as tenantId.
  const nearby = useNearbyCourts({ q: searchQuery.trim(), sport: selectedSport, ...discoveryFilters });
  const english = currentLang.toLowerCase().startsWith('en');
  const nt = nearbyText(english);
  const nearbyById = new Map((nearby.data?.hits ?? []).map(hit => [hit.court.groupId, hit]));
  const catalogueIds = new Set(listings.map(listing => listing.groupId));
  const unmatchedNearbyCount = nearby.data?.hits.filter(hit => !catalogueIds.has(hit.court.groupId)).length ?? 0;
  const localOnlyFiltersActive =
    selectedLocationId !== 'ALL' ||
    availabilityFilter !== 'ALL' ||
    timePeriodFilter !== 'ALL' ||
    durationFilter !== 'ALL' ||
    checkinFilter !== 'ALL' ||
    sortBy !== 'RECOMMENDED';
  const nearbyLocalFilters = localOnlyFiltersActive;

  const catalogueQuery = usePaginatedQuery<
    PublishedListing,
    {
      q: string;
      sport: string;
      formatCode?: string;
      players?: number;
      rentalMode?: 'FIXED_SLOT' | 'METERED';
    }
  >({
    enabled: !nearby.enabled,
    initialSize: 20,
    filters: {
      q: debouncedSearchQuery,
      sport: selectedSport,
      formatCode: discoveryFilters.formatCode,
      players: discoveryFilters.players,
      rentalMode: discoveryFilters.rentalMode,
    },
    fetcher: ({ page, size, filters, signal }) =>
      fetchPublishedListingsPage({
        page,
        size,
        q: filters.q || undefined,
        sport: filters.sport === 'ALL' ? undefined : filters.sport,
        formatCode: filters.formatCode,
        players: filters.players,
        rentalMode: filters.rentalMode,
        signal,
      }),
  });

  const NEARBY_PAGE_SIZE = 12;

  const contextualNotice =
    announcements.find((a) =>
      selectedLocationObj ? a.locationId === selectedLocationObj.locationId : a.pinned
    ) ?? announcements[0];

  const matchesSummaryFilters = (item: PublishedListing) => {
    const sum = item.slotSummary;
    const maxAvail = sum
      ? sum.maxAvailableCourts
      : Math.max(0, ...item.upcomingSlots.map((s) => s.availableCourts));
    const matchAvail =
      availabilityFilter === 'ALL'
        ? true
        : availabilityFilter === 'AVAILABLE'
          ? maxAvail > 0
          : maxAvail >= 3;
    const matchPeriod =
      timePeriodFilter === 'ALL'
        ? true
        : sum
          ? (timePeriodFilter === 'MORNING' && sum.morningOpenCount > 0) ||
          (timePeriodFilter === 'AFTERNOON' && sum.afternoonOpenCount > 0) ||
          (timePeriodFilter === 'EVENING' && sum.eveningOpenCount > 0)
          : item.upcomingSlots.some((s) => s.timePeriod === timePeriodFilter && s.availableCourts > 0);
    return matchAvail && matchPeriod;
  };

  const serverPageListings = catalogueQuery.items;

  const nearbyDiscoveryListings = listings.map((item) => {
    const hit = nearbyById.get(item.groupId)?.court;
    return hit?.playProfile ? { ...item, playProfile: hit.playProfile } : item;
  });

  const applyLocalPageFiltersAndSort = (source: PublishedListing[], isNearbyMode: boolean) =>
    source
      .filter((item) => {
        if (isNearbyMode && !nearbyById.has(item.groupId)) return false;
        const isBothMode = item.checkinMode === 'QR_AND_PIN';
        const isPinMode = item.checkinMode === 'PIN_COUNTER' || item.checkinMode === 'MANUAL';
        const matchCheckin =
          checkinFilter === 'ALL'
            ? true
            : checkinFilter === 'QR_AND_PIN'
              ? isBothMode
              : checkinFilter === 'QR_STAFF'
                ? item.checkinMode === 'QR_STAFF' || isBothMode
                : isPinMode || isBothMode;
        const matchLoc = !selectedLocationObj || item.venueName === selectedLocationObj.venueName;
        const matchDuration = durationFilter === 'ALL' || String(item.slotMinutes) === durationFilter;
        if (isNearbyMode) {
          const matchSport = selectedSport === 'ALL' || item.sportCode === selectedSport;
          const matchDiscovery = matchesCourtDiscovery(item, discoveryFilters);
          return matchSport && matchCheckin && matchLoc && matchDuration && matchDiscovery && matchesSummaryFilters(item);
        }
        return matchCheckin && matchLoc && matchDuration && matchesSummaryFilters(item);
      })
      .sort((a, b) => {
        if (sortBy === 'PRICE_ASC') return a.minPrice - b.minPrice;
        if (sortBy === 'CAPACITY_DESC') {
          const capA = a.slotSummary?.maxAvailableCourts ?? Math.max(0, ...a.upcomingSlots.map((s) => s.availableCourts));
          const capB = b.slotSummary?.maxAvailableCourts ?? Math.max(0, ...b.upcomingSlots.map((s) => s.availableCourts));
          return capB - capA;
        }
        if (isNearbyMode) {
          return (
            (nearbyById.get(a.groupId)?.distanceMeters ?? Infinity) -
              (nearbyById.get(b.groupId)?.distanceMeters ?? Infinity) ||
            a.groupId.localeCompare(b.groupId)
          );
        }
        return 0;
      });

  const filteredListings = nearby.enabled
    ? applyLocalPageFiltersAndSort(nearbyDiscoveryListings, true)
    : applyLocalPageFiltersAndSort(serverPageListings, false);

  const totalOpenCourts = filteredListings.reduce(
    (acc, item) =>
      acc +
      (item.slotSummary?.maxAvailableCourts ??
        Math.max(0, ...item.upcomingSlots.map((s) => s.availableCourts))),
    0
  );

  const nearbyTotalPages = Math.max(1, Math.ceil(filteredListings.length / NEARBY_PAGE_SIZE));
  const safeNearbyPage = Math.min(nearbyPage, nearbyTotalPages);
  const pagedListings = nearby.enabled
    ? filteredListings.slice(
        (safeNearbyPage - 1) * NEARBY_PAGE_SIZE,
        safeNearbyPage * NEARBY_PAGE_SIZE
      )
    : filteredListings;

  useEffect(() => {
    setNearbyPage(1);
  }, [searchQuery, selectedSport, selectedLocationId, availabilityFilter, timePeriodFilter, durationFilter, checkinFilter, sortBy, formatFilter, playersFilter, rentalFilter, nearby.data, nearby.enabled]);

  const hasActiveFilters =
    nearby.enabled || searchQuery.trim() !== '' ||
    selectedLocationId !== 'ALL' ||
    selectedSport !== 'ALL' ||
    availabilityFilter !== 'ALL' ||
    timePeriodFilter !== 'ALL' ||
    durationFilter !== 'ALL' ||
    checkinFilter !== 'ALL' || formatFilter !== 'ALL' || playersFilter !== 'ALL' || rentalFilter !== 'ALL';

  const resetAllFilters = () => {
    nearby.clear();
    setSearchQuery('');
    setFormatFilter('ALL'); setPlayersFilter('ALL'); setRentalFilter('ALL');
    onSelectLocationId('ALL');
    onSelectSport('ALL');
    setAvailabilityFilter('ALL');
    setTimePeriodFilter('ALL');
    setDurationFilter('ALL');
    onChangeCheckinFilter('ALL');
    setSortBy('RECOMMENDED');
  };

  const detailListing = detailListingId
    ? serverPageListings.find((l) => l.groupId === detailListingId) ??
      nearbyDiscoveryListings.find((l) => l.groupId === detailListingId) ??
      null
    : null;

  const snapViewportTop = () => {
    const html = document.documentElement;
    const prevBehavior = html.style.scrollBehavior;
    html.style.scrollBehavior = 'auto';
    window.scrollTo(0, 0);
    html.scrollTop = 0;
    document.body.scrollTop = 0;
    window.requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      html.scrollTop = 0;
      html.style.scrollBehavior = prevBehavior;
    });
  };

  useLayoutEffect(() => {
    if (!detailListingId) return;
    snapViewportTop();
    const timer = window.setTimeout(snapViewportTop, 60);
    return () => window.clearTimeout(timer);
  }, [detailListingId]);

  useEffect(() => {
    if (!requestedDetailGroupId) return;
    const matched = listings.find((l) => l.groupId === requestedDetailGroupId);
    if (matched) {
      setDetailListingId(matched.groupId);
      onClearRequestedDetail?.();
    }
  }, [requestedDetailGroupId, listings, onClearRequestedDetail]);

  const openDetail = (listing: PublishedListing, preferredSlotStart?: string) => {
    snapViewportTop();
    setDetailListingId(listing.groupId);
    const chosenSlot =
      (preferredSlotStart &&
        listing.upcomingSlots.find((s) => s.slotStart === preferredSlotStart)) ||
      listing.upcomingSlots.find((s) => s.availableCourts > 0) ||
      listing.upcomingSlots[0];
    if (
      chosenSlot &&
      (preferredSlotStart || !activeListing || activeListing.groupId !== listing.groupId)
    ) {
      onSelectSlot(listing, chosenSlot.slotStart);
    }
  };

  return (
    <section
      id="marketplace"
      style={{ overflowAnchor: 'none' }}
      className={detailListing ? 'bg-white pt-3 pb-16 sm:pt-10 sm:pb-24' : 'bg-white pt-3 pb-16 sm:pt-10 sm:pb-16'}
    >
      <div className="mx-auto max-w-[1400px] px-3.5 sm:px-8">
        {detailListing ? (
          <CourtDetailView
            listing={detailListing}
            activeRole={activeRole}
            isAuthenticated={isAuthenticated}
            activeSlotStart={activeSlotStart}
            activeQuote={activeQuote}
            quoteLoading={quoteLoading}
            countdownLabel={countdownLabel}
            onBack={() => {
              setDetailListingId(null);
              snapViewportTop();
            }}
            onSelectSlot={onSelectSlot}
            courtPicker={courtPicker}
            onProceedToHold={onProceedToHold}
            onOpenVenueChat={onOpenVenueChat}
            onOpenLessorShop={onOpenLessorShop}
            selectedServiceQuantities={selectedServiceQuantities}
            onChangeServiceQuantity={onChangeServiceQuantity}
            onClearServices={onClearServices}
            onOpenManageServicesInternal={onOpenManageServicesInternal}
            onUploadCourtPhoto={onUploadCourtPhoto}
            onSetCoverCourtPhoto={onSetCoverCourtPhoto}
            onDeleteCourtPhoto={onDeleteCourtPhoto}
            onFilterByProvider={(venueName) => {
              const found = locations.find((l) => l.venueName === venueName);
              if (found) onSelectLocationId(found.locationId);
              setDetailListingId(null);
              snapViewportTop();
            }}
          />
        ) : (
          <>
            {contextualNotice && (
              <div className="mb-4 flex flex-col justify-between gap-2 sm:mb-6 sm:gap-3 rounded-2xl border border-amber-200/90 bg-amber-50/75 px-4 py-3.5 sm:flex-row sm:items-center text-xs">
                <div className="min-w-0">
                  <span className="mr-2 inline-block rounded-full bg-amber-200/80 px-2.5 py-0.5 text-[10px] font-bold text-amber-950">
                    {t('marketplace.noticePrefix', { venue: contextualNotice.venueName })}
                  </span>
                  <strong className="text-[#0F172A]">{contextualNotice.title}</strong>
                  <span className="hidden xl:inline text-neutral-600">
                    {' '}
                    — {contextualNotice.effectiveWindow}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onOpenAnnouncementsPage}
                  className="inline-flex min-h-11 shrink-0 items-center font-semibold text-[#16422C] hover:underline text-left sm:min-h-0"
                >
                  {t('marketplace.noticeViewBtn')}
                </button>
              </div>
            )}

            <ScrollReveal className="flex flex-col gap-2.5 border-b border-neutral-200/80 pb-3 sm:gap-4 sm:pb-7 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl">
                <div className="text-[10px] font-semibold uppercase tracking-[0.08em] text-[#16422C] sm:text-xs sm:tracking-[0.12em]">
                  {t('marketplace.eyebrow')}
                </div>
                <h2 className="mt-1 text-pretty text-[22px] font-semibold leading-[1.18] tracking-[-0.028em] text-[#0F172A] sm:mt-2 sm:text-[40px] sm:leading-[1.12]">
                  {t('marketplace.heading')}
                </h2>
                <p className="mt-2 hidden text-[13px] leading-relaxed text-neutral-500 sm:block sm:mt-2.5 sm:text-[15px]">
                  {t('marketplace.subheading')}
                </p>
              </div>

              <div className="shrink-0 rounded-xl border border-[#16422C]/20 bg-[#F4F8F4] px-3 py-2 text-[11px] sm:rounded-2xl sm:px-4 sm:py-3 sm:text-xs">
                <span className="font-semibold text-[#16422C]">{t('marketplace.guaranteeTitle')}</span>
                <span className="mt-0.5 hidden text-neutral-600 sm:block">{t('marketplace.guaranteeSub')}</span>
                <span className="text-neutral-600 sm:hidden"> · {t('marketplace.guaranteeSub')}</span>
              </div>
            </ScrollReveal>

            <ScrollReveal
              delay={0.04}
              className="mt-3 min-w-0 space-y-2.5 rounded-[22px] sm:space-y-4 border border-neutral-200/90 bg-[#F7F8F7] p-2.5 sm:mt-7 sm:rounded-[28px] sm:p-6"
            >
              <NearbyControls nearby={{ ...nearby, scan: () => { setSortBy('RECOMMENDED'); nearby.scan(); } }} english={english} visibleCount={filteredListings.length}
                unmatchedCount={unmatchedNearbyCount} localFilters={nearbyLocalFilters} />
              {nearby.enabled && nearby.data && nearby.data.hits.length > 0 && (
                <NearbyProximityStrip
                  hits={nearby.data.hits}
                  listingsByGroupId={new Map(listings.map((item) => [item.groupId, item]))}
                  english={english}
                  onOpenListing={(item) => setDetailListingId(item.groupId)}
                />
              )}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-center">
                <div className="relative min-w-0 lg:col-span-5">
                  <svg
                    viewBox="0 0 20 20"
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    aria-hidden="true"
                  >
                    <circle cx="9" cy="9" r="6" />
                    <path d="M13.5 13.5L17 17" strokeLinecap="round" />
                  </svg>
                  <input
                    type="search"
                    aria-label={t('marketplace.searchAria')}
                    placeholder={t('marketplace.searchPlaceholder')}
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="min-h-11 w-full rounded-full border border-neutral-200/90 bg-white py-2.5 pl-10 pr-4 text-sm sm:text-[13px] text-[#0F172A] placeholder:text-neutral-400 focus:border-[#16422C] focus:outline-none"
                  />
                  {!nearby.enabled && catalogueQuery.data && (debouncedSearchQuery || selectedSport !== 'ALL' || formatFilter !== 'ALL' || playersFilter !== 'ALL' || rentalFilter !== 'ALL') && (
                    <div className="mt-1.5 flex items-center gap-1.5 px-2 text-[10.5px] font-semibold text-[#16422C]">
                      <span>{t('marketplace.liveData')}</span>
                      <span className="text-neutral-400">•</span>
                      <span className="tabular-nums">
                        {catalogueQuery.totalElements} {t('marketplace.groupsUnit')}
                      </span>
                    </div>
                  )}
                </div>

                <div className="lg:col-span-7 flex flex-wrap items-center gap-1.5 sm:gap-2 lg:justify-end">
                  <span className="hidden sm:inline text-[11px] font-semibold uppercase tracking-wider text-neutral-500 mr-1">
                    {t('marketplace.availLabel')}
                  </span>
                  <div className="grid w-full grid-cols-3 gap-1 rounded-full border border-neutral-200/90 bg-white p-1 sm:inline-flex sm:w-auto sm:flex-wrap sm:items-center">
                    {[
                      { id: 'ALL' as const, label: t('marketplace.availAll') },
                      { id: 'AVAILABLE' as const, label: t('marketplace.availOpen') },
                      { id: 'PLENTY' as const, label: t('marketplace.availPlenty') },
                    ].map((opt) => {
                      const active = availabilityFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAvailabilityFilter(opt.id)}
                          aria-pressed={active}
                          className={`min-h-9 rounded-full px-2 py-1.5 text-[11px] font-semibold leading-tight transition-colors sm:min-h-0 sm:px-3.5 sm:py-1.5 sm:text-xs ${active
                            ? 'bg-[#16422C] text-white shadow-xs'
                            : 'text-neutral-600 hover:text-[#0F172A]'
                            }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="no-scrollbar flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto border-t border-neutral-200/70 pt-2.5 pb-0.5 sm:flex-wrap sm:gap-2 sm:overflow-visible sm:pt-4 sm:pb-0">
                <span className="mr-1 hidden text-[11px] font-semibold uppercase tracking-wider text-neutral-500 sm:inline">
                  {t('marketplace.sportLabel')}
                </span>
                {[{ code: 'ALL', name: t('marketplace.sportAll', { count: listings.length }) }, ...sports].map((sp) => {
                  const active = selectedSport === sp.code;
                  return (
                    <button
                      key={sp.code}
                      type="button"
                      onClick={() => onSelectSport(sp.code)}
                      data-sport-filter={sp.code}
                      aria-pressed={active}
                      className={`relative min-h-9 shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors sm:min-h-0 sm:px-3.5 ${active
                        ? 'bg-[#0F172A] text-white font-semibold'
                        : 'border border-neutral-200 bg-white text-neutral-700 hover:border-[#16422C]'
                        }`}
                    >
                      {active && !reducedMotion && (
                        <motion.span
                          layoutId="daylight-sport-pill"
                          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                          className="absolute inset-0 rounded-full bg-[#0F172A]"
                        />
                      )}
                      <span className="relative z-10">{sp.name}</span>
                    </button>
                  );
                })}
              </div>

              {/* Per-Sport Player Capacity & Format Quick Bar */}
              <div className="border-t border-neutral-200/70 pt-2.5 sm:pt-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#16422C]">
                    <Users className="h-3.5 w-3.5 shrink-0" />
                    {dc('classificationBarLabel')}
                  </span>
                  <button
                    type="button"
                    aria-expanded={showCapacityGuide}
                    onClick={() => setShowCapacityGuide((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-full border border-[#DCE7E0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#16422C] hover:bg-[#F4F8F4] transition-colors"
                  >
                    <span>{showCapacityGuide ? dc('classificationGuideHide') : dc('classificationGuideToggle')}</span>
                    <ChevronDown className={`h-3 w-3 transition-transform ${showCapacityGuide ? 'rotate-180' : ''}`} />
                  </button>
                </div>

                <div className="no-scrollbar flex min-w-0 flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
                  {selectedSport !== 'ALL' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setFormatFilter('ALL');
                          setPlayersFilter('ALL');
                        }}
                        className={`min-h-9 sm:min-h-0 shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${formatFilter === 'ALL' && playersFilter === 'ALL'
                          ? 'bg-[#16422C] text-white font-semibold'
                          : 'border border-neutral-200 bg-white text-neutral-700 hover:border-[#16422C]'
                          }`}
                      >
                        {dc('allFormats')}
                      </button>
                      {formatsForSport(selectedSport).map((f) => {
                        const active = formatFilter === f.code;
                        return (
                          <button
                            key={f.code}
                            type="button"
                            onClick={() => {
                              if (active) {
                                setFormatFilter('ALL');
                                setPlayersFilter('ALL');
                              } else {
                                setFormatFilter(f.code);
                                setPlayersFilter(String(f.simultaneousPlayers));
                              }
                            }}
                            aria-pressed={active}
                            className={`min-h-9 sm:min-h-0 shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs transition-colors ${active
                              ? 'bg-[#16422C] text-white font-semibold shadow-2xs'
                              : 'border border-[#DCE7E0] bg-[#F4F8F4]/75 text-[#16422C] hover:border-[#16422C]'
                              }`}
                          >
                            {courtFormatLabel(f, currentLang)} · {dc('playersOption', { count: f.simultaneousPlayers })}
                          </button>
                        );
                      })}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setFormatFilter('ALL');
                          setPlayersFilter('ALL');
                        }}
                        className={`min-h-9 sm:min-h-0 shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${playersFilter === 'ALL' && formatFilter === 'ALL'
                          ? 'bg-[#16422C] text-white font-semibold'
                          : 'border border-neutral-200 bg-white text-neutral-700 hover:border-[#16422C]'
                          }`}
                      >
                        {dc('allPlayers')}
                      </button>
                      {availablePlayerCounts.map((n) => {
                        const active = playersFilter === String(n) && formatFilter === 'ALL';
                        return (
                          <button
                            key={n}
                            type="button"
                            onClick={() => {
                              setFormatFilter('ALL');
                              setPlayersFilter((prev) => (prev === String(n) ? 'ALL' : String(n)));
                            }}
                            aria-pressed={active}
                            className={`min-h-9 sm:min-h-0 shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-xs transition-colors ${active
                              ? 'bg-[#16422C] text-white font-semibold shadow-2xs'
                              : 'border border-[#DCE7E0] bg-[#F4F8F4]/75 text-[#16422C] hover:border-[#16422C]'
                              }`}
                          >
                            {dc('playersOption', { count: n })}
                          </button>
                        );
                      })}
                    </>
                  )}
                </div>

                {showCapacityGuide && (
                  <div className="rounded-2xl border border-[#DCE7E0] bg-[#F8FBF9] p-3.5 text-xs space-y-2.5">
                    <p className="font-semibold text-[#16422C]">{dc('classificationGuideTitle')}</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                      {(['FOOTBALL', 'PICKLEBALL', 'BADMINTON', 'TENNIS', 'BASKETBALL'] as const).map((code) => {
                        const spName =
                          sports.find((s) => s.code === code)?.name ?? code;
                        const sportFormats = formatsForSport(code);
                        return (
                          <div
                            key={code}
                            className="rounded-xl border border-neutral-200/80 bg-white p-2.5 space-y-1.5"
                          >
                            <div className="text-[11px] font-bold uppercase tracking-wide text-[#0F172A]">
                              {spName}
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {sportFormats.map((f) => (
                                <button
                                  key={f.code}
                                  type="button"
                                  onClick={() => {
                                    if (selectedSport !== code) onSelectSport(code);
                                    window.setTimeout(() => {
                                      setFormatFilter(f.code);
                                      setPlayersFilter(String(f.simultaneousPlayers));
                                    }, 0);
                                  }}
                                  className="rounded-lg border border-[#DCE7E0] bg-[#F4F8F4] px-2 py-1 text-[10.5px] font-medium text-[#16422C] hover:bg-[#E7F7D4] transition-colors text-left"
                                >
                                  {sportFormatBriefLabel(f, currentLang)}
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              <button
                type="button"
                aria-expanded={showAdvancedFilters}
                aria-controls="court-advanced-filters"
                onClick={() => setShowAdvancedFilters((visible) => !visible)}
                className="flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-white px-3.5 text-sm font-semibold text-[#16422C] lg:hidden"
              >
                <span className="flex items-center gap-2">
                  {t('marketplace.moreFilters', { defaultValue: currentLang.toLowerCase().startsWith('en') ? 'More filters' : 'Bộ lọc chi tiết' })}
                  {activeAdvancedFilterCount > 0 && <span className="rounded-full bg-[#E7F7D4] px-2 py-0.5 text-xs tabular-nums">{activeAdvancedFilterCount}</span>}
                </span>
                <span aria-hidden="true" className="text-lg leading-none">{showAdvancedFilters ? '−' : '+'}</span>
              </button>

              <div id="court-advanced-filters" className={`${showAdvancedFilters ? 'block' : 'hidden'} min-w-0 space-y-4 lg:block`}>
                <div className="grid min-w-0 gap-3 border-t border-neutral-200/70 pt-4 sm:grid-cols-3">
                  <div className="min-w-0">
                    <span className="mb-1.5 block text-[11px] font-bold tracking-wide text-[#16422C]">
                      {dc('formatFilter')}
                    </span>
                    <PillSelect
                      variant="field"
                      menuAlign="full"
                      ariaLabel={dc('formatFilter')}
                      icon={<LayoutGrid className="h-3.5 w-3.5" />}
                      active={formatFilter !== 'ALL'}
                      value={formatFilter}
                      onChange={(code) => {
                        setFormatFilter(code);
                        if (code !== 'ALL') {
                          const f = COURT_FORMATS.find((item) => item.code === code);
                          if (f) setPlayersFilter(String(f.simultaneousPlayers));
                        }
                      }}
                      options={[
                        { value: 'ALL', label: dc('allFormats') },
                        ...availableFormats.map((f) => ({
                          value: f.code,
                          label: `${courtFormatLabel(f, currentLang)} · ${dc('playersOption', { count: f.simultaneousPlayers })}`,
                        })),
                      ]}
                    />
                  </div>

                  <div className="min-w-0">
                    <span className="mb-1.5 block text-[11px] font-bold tracking-wide text-[#16422C]">
                      {dc('playersFilter')}
                    </span>
                    <PillSelect
                      variant="field"
                      menuAlign="full"
                      ariaLabel={dc('playersFilter')}
                      icon={<Users className="h-3.5 w-3.5" />}
                      active={playersFilter !== 'ALL'}
                      value={playersFilter}
                      onChange={(val) => {
                        setPlayersFilter(val);
                        setFormatFilter('ALL');
                      }}
                      options={[
                        { value: 'ALL', label: dc('allPlayers') },
                        ...availablePlayerCounts.map((n) => ({
                          value: String(n),
                          label: dc('playersOption', { count: n }),
                        })),
                      ]}
                    />
                  </div>

                  <div className="min-w-0">
                    <span className="mb-1.5 block text-[11px] font-bold tracking-wide text-[#16422C]">
                      {dc('rentalFilter')}
                    </span>
                    <PillSelect
                      variant="field"
                      menuAlign="full"
                      ariaLabel={dc('rentalFilter')}
                      icon={<Wallet className="h-3.5 w-3.5" />}
                      active={rentalFilter !== 'ALL'}
                      value={rentalFilter}
                      onChange={(val) => setRentalFilter(val as typeof rentalFilter)}
                      options={[
                        { value: 'ALL', label: dc('allRentals') },
                        { value: 'FIXED_SLOT', label: dc('fixedSlot') },
                        { value: 'METERED', label: dc('metered') },
                      ]}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 sm:col-span-3">
                    <p className="flex items-start gap-1.5 text-[11px] font-normal leading-relaxed text-neutral-500">
                      <Info aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#5D7B6A]" />
                      <span>{dc('filterHint')} {dc('playersHelp')}</span>
                    </p>
                    {(formatFilter !== 'ALL' || playersFilter !== 'ALL' || rentalFilter !== 'ALL') && (
                      <button
                        type="button"
                        onClick={() => {
                          setFormatFilter('ALL');
                          setPlayersFilter('ALL');
                          setRentalFilter('ALL');
                        }}
                        className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[#D4E3D8] bg-[#F3F8F5] px-2.5 py-1 text-[11px] font-semibold text-[#16422C] transition-colors hover:bg-[#E6F2EA]"
                      >
                        <RotateCcw aria-hidden="true" className="h-3 w-3" />
                        <span>{currentLang.toLowerCase().startsWith('en') ? 'Reset filters' : 'Đặt lại'}</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-neutral-200/70 pt-4">
                  <div className="grid w-full min-w-0 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center">
                    <PillSelect
                      prefix={t('marketplace.locPrefix')}
                      menuAlign="full"
                      active={selectedLocationId !== 'ALL'}
                      className="w-full min-w-0 [&>button]:min-h-11 [&>button]:w-full sm:w-auto sm:[&>button]:min-h-0"
                      ariaLabel={t('marketplace.locAria')}
                      value={selectedLocationId}
                      onChange={onSelectLocationId}
                      options={[
                        { value: 'ALL', label: t('marketplace.locAll', { count: locations.length }) },
                        ...locations.map((loc) => ({
                          value: loc.locationId,
                          label: `${loc.city} — ${loc.district}`,
                        })),
                      ]}
                    />

                    <PillSelect
                      prefix={t('marketplace.periodPrefix')}
                      menuAlign="full"
                      active={timePeriodFilter !== 'ALL'}
                      className="w-full min-w-0 [&>button]:min-h-11 [&>button]:w-full sm:w-auto sm:[&>button]:min-h-0"
                      ariaLabel={t('marketplace.periodAria')}
                      value={timePeriodFilter}
                      onChange={(v) => setTimePeriodFilter(v as typeof timePeriodFilter)}
                      options={[
                        { value: 'ALL', label: t('marketplace.periodAll') },
                        { value: 'MORNING', label: t('marketplace.periodMorning') },
                        { value: 'AFTERNOON', label: t('marketplace.periodAfternoon') },
                        { value: 'EVENING', label: t('marketplace.periodEvening') },
                      ]}
                    />

                    <PillSelect
                      prefix={t('marketplace.durationPrefix')}
                      menuAlign="full"
                      active={durationFilter !== 'ALL'}
                      className="w-full min-w-0 [&>button]:min-h-11 [&>button]:w-full sm:w-auto sm:[&>button]:min-h-0"
                      ariaLabel={t('marketplace.durationAria')}
                      value={durationFilter}
                      onChange={(v) => setDurationFilter(v as typeof durationFilter)}
                      options={[
                        { value: 'ALL', label: t('marketplace.durationAll') },
                        { value: '60', label: t('marketplace.duration60') },
                        { value: '90', label: t('marketplace.duration90') },
                      ]}
                    />

                    <PillSelect
                      prefix={t('marketplace.checkinPrefix')}
                      menuAlign="full"
                      className="w-full min-w-0 [&>button]:min-h-11 [&>button]:w-full sm:w-auto sm:[&>button]:min-h-0"
                      ariaLabel={t('marketplace.checkinAria')}
                      value={checkinFilter}
                      onChange={(v) => onChangeCheckinFilter(v as typeof checkinFilter)}
                      options={[
                        { value: 'ALL', label: t('marketplace.checkinAll') },
                        { value: 'QR_STAFF', label: t('marketplace.checkinQr') },
                        { value: 'PIN_COUNTER', label: t('marketplace.checkinPin') },
                        { value: 'QR_AND_PIN', label: t('marketplace.checkinBoth') },
                      ]}
                    />
                  </div>

                  <PillSelect
                    id="listing-sort"
                    prefix={t('marketplace.sortPrefix')}
                    menuAlign="full"
                    className="w-full min-w-0 [&>button]:min-h-11 [&>button]:w-full sm:w-auto sm:[&>button]:min-h-0"
                    ariaLabel={t('marketplace.sortAria')}
                    value={sortBy}
                    onChange={(val) => setSortBy(val as typeof sortBy)}
                    options={[
                      { value: 'RECOMMENDED', label: nearby.enabled ? (english ? 'Nearest first' : 'Gần nhất trước') : t('marketplace.sortRecommended') },
                      { value: 'PRICE_ASC', label: t('marketplace.sortPriceAsc') },
                      { value: 'CAPACITY_DESC', label: t('marketplace.sortCapacityDesc') },
                    ]}
                  />
                </div>

              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                <div className="text-neutral-600">
                  {t('marketplace.summaryShowing')}{' '}
                  <strong className="tabular-nums text-[#0F172A]">
                    {nearby.enabled ? filteredListings.length : catalogueQuery.totalElements}
                  </strong>{' '}
                  {t('marketplace.summaryGroups')}{' '}
                  <strong className="tabular-nums text-[#16422C]">{totalOpenCourts}</strong>{' '}
                  {t('marketplace.summaryCourts')}
                  {!nearby.enabled && (
                    <span className="ml-1 text-neutral-500">
                      ({english ? 'open courts on this page' : 'sân trống trên trang này'})
                    </span>
                  )}
                </div>

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="inline-flex min-h-11 items-center font-semibold text-[#0E4F7E] hover:underline sm:min-h-0"
                  >
                    {t('marketplace.resetFilters')}
                  </button>
                )}
              </div>

              {!nearby.enabled && localOnlyFiltersActive && (
                <p
                  role="status"
                  className="rounded-xl border border-amber-200/80 bg-amber-50/75 px-3.5 py-2 text-[11px] font-medium text-amber-900"
                >
                  {english
                    ? `Location, availability, time period, duration, check-in, and sort filters apply to the loaded page (${filteredListings.length}/${serverPageListings.length} groups). Search, sport, format, players, and rental mode filter globally (${catalogueQuery.totalElements} total).`
                    : `Bộ lọc địa điểm, tình trạng trống, khung giờ, thời lượng, check-in và sắp xếp đang áp dụng trên trang hiện tại (${filteredListings.length}/${serverPageListings.length} cụm sân). Tìm kiếm, môn, thể thức, số người và hình thức thuê lọc toàn danh mục (${catalogueQuery.totalElements} cụm sân).`}
                </p>
              )}
            </ScrollReveal>

            {!nearby.enabled && <HourlyRentalSample />}
            {nearby.enabled && nearby.data && nearby.hasMore && (
              <div className="mt-5 flex flex-col items-center gap-2">
                <button type="button" data-testid="nearby-load-more" onClick={() => void nearby.loadMore()} disabled={nearby.loadingMore}
                  className="min-h-11 rounded-xl border border-[#16422C]/30 bg-white px-5 text-sm font-semibold text-[#16422C] disabled:opacity-60">{nearby.loadingMore ? nt.loadingMore : nt.more}</button>
                {nearby.moreError && <p role="alert" className="text-xs text-amber-800">{english ? 'Could not load the next page. The current results remain available; try again.' : 'Chưa tải được trang tiếp theo. Kết quả hiện tại vẫn được giữ; hãy thử lại.'}</p>}
              </div>
            )}
            {rentalFilter === 'METERED' && !catalogueQuery.loading && filteredListings.length === 0 && <p className="mt-4 text-xs text-neutral-600" role="status">{dc('noMetered')}</p>}

            {!nearby.enabled && catalogueQuery.loading ? (
              <div role="status" className="mt-6 rounded-[24px] border border-neutral-200 bg-[#F8F9FA] px-5 py-12 text-center text-sm text-neutral-500">
                {english ? 'Loading courts…' : 'Đang tải danh sách sân…'}
              </div>
            ) : !nearby.enabled && catalogueQuery.errorMessage && serverPageListings.length === 0 ? (
              <div role="alert" className="mt-6 rounded-[24px] border border-rose-200 bg-rose-50 px-5 py-8 text-center space-y-3">
                <div className="text-sm font-semibold text-rose-900">
                  {english ? 'Unable to load courts from server' : 'Không thể tải danh sách sân từ máy chủ'}
                </div>
                <p className="text-xs text-rose-800">{catalogueQuery.errorMessage}</p>
                <ActionButton variant="outline" size="sm" onClick={catalogueQuery.refresh}>
                  {english ? 'Retry' : 'Thử lại'}
                </ActionButton>
              </div>
            ) : filteredListings.length === 0 ? (
              <div className="mt-6 rounded-[24px] border border-neutral-200 bg-[#F8F9FA] px-5 py-8 text-center sm:mt-8 sm:rounded-[28px] sm:p-12">
                <div className="text-base font-semibold text-[#0F172A]">
                  {nearby.enabled ? (nearby.phase === 'loading' || nearby.phase === 'locating' ? nt.loading : nearby.error ? (english ? 'Nearby results could not be confirmed' : 'Chưa xác nhận được sân gần bạn') : (english ? 'No matching nearby court in the loaded results' : 'Chưa có sân phù hợp trong kết quả gần bạn đã tải')) : t('marketplace.emptyTitle')}
                </div>
                <p className="mt-1.5 text-xs text-neutral-500">{nearby.enabled ? (english ? 'Review the search status above, change the radius or load more results.' : 'Xem trạng thái tìm kiếm phía trên, đổi bán kính hoặc tải thêm kết quả.') : t('marketplace.emptySub')}</p>
                <ActionButton variant="ink" size="md" onClick={resetAllFilters} className="mt-5">
                  {t('marketplace.emptyCta')}
                </ActionButton>
              </div>
            ) : (
              <>
                <div className="mt-6 grid min-w-0 grid-cols-1 gap-4 sm:mt-8 sm:gap-6 md:grid-cols-2 lg:grid-cols-3">
                  {pagedListings.map((listing, idx) => {
                    const summary = listing.slotSummary;
                    const maxAvailable =
                      summary?.maxAvailableCourts ??
                      Math.max(0, ...listing.upcomingSlots.map((s) => s.availableCourts));
                    const isAllSoldOut = maxAvailable === 0;
                    const galleryCount = listing.galleryImages?.length ?? 1;
                    const ratingVal = listing.avgRating ?? listing.rating ?? 0;
                    const reviewsCnt = listing.reviewCount ?? 0;
                    const nextOpen =
                      summary?.nextSlotStart && summary?.nextSlotEnd
                        ? {
                          slotStart: summary.nextSlotStart,
                          slotEnd: summary.nextSlotEnd,
                          availableCourts: summary.nextSlotAvailable,
                          totalCapacity: listing.totalUnits ?? summary.maxAvailableCourts,
                          currentDynamicPrice: summary.nextSlotPrice ?? listing.basePrice,
                        }
                        : listing.upcomingSlots.find((s) => s.availableCourts > 0) ??
                        listing.upcomingSlots[0] ??
                        null;

                    return (
                      <ScrollReveal
                        key={listing.groupId}
                        delay={Math.min(idx * 0.03, 0.16)}
                        className="group flex min-w-0 flex-col justify-between rounded-[26px] border border-neutral-200/80 bg-[#F7F8F7] p-3.5 transition-all duration-300 hover:bg-white hover:border-transparent hover:ring-2 hover:ring-[#16422C] hover:shadow-[0_22px_54px_rgba(22,66,44,0.12)]"
                      >
                        <div>
                          <div
                            onClick={() => openDetail(listing, nextOpen?.slotStart)}
                            role="button"
                            tabIndex={0}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') openDetail(listing, nextOpen?.slotStart);
                            }}
                            className="relative h-52 w-full cursor-pointer overflow-hidden rounded-[20px] bg-neutral-200"
                          >
                            <img
                              src={listing.imageUrl || SPORT_FALLBACK_IMAGES[listing.sportCode] || '/images/sport-tennis-sunny.jpg'}
                              alt={listing.groupName}
                              loading="lazy"
                              decoding="async"
                              className={`h-full w-full object-cover transition-transform duration-700 group-hover:scale-105 ${isAllSoldOut ? 'grayscale-[30%] opacity-85' : ''
                                }`}
                            />
                            <div className="absolute left-3 right-3 top-3 flex flex-wrap items-start gap-1.5 pr-14">
                              <span className="rounded-full bg-white/95 px-3 py-1 text-[11px] font-semibold text-[#0F172A] shadow-xs">
                                {listing.sportName}
                              </span>
                              <span
                                className={`rounded-full px-2.5 py-1 tabular-nums text-[11px] font-semibold ${isAllSoldOut
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-[#16422C] text-[#E7F7D4]'
                                  }`}
                              >
                                {isAllSoldOut
                                  ? t('marketplace.soldOutToday')
                                  : t('marketplace.maxOpenCourts', { count: maxAvailable })}
                              </span>
                            </div>

                            <span className="absolute right-3 top-3 rounded-full bg-black/60 px-2.5 py-1 tabular-nums text-[10px] font-medium text-white backdrop-blur-xs">
                              {t('marketplace.photoCount', { count: galleryCount })}
                            </span>

                            <div className="absolute bottom-0 right-0 rounded-tl-[16px] bg-white px-3.5 py-1.5 tabular-nums text-xs font-semibold text-[#16422C]">
                              {t('marketplace.depositPct', { pct: listing.depositPercent })}
                            </div>
                          </div>

                          <div className="px-2 pt-4">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenLessorShop?.(listing.tenantId)
                                }
                                className="truncate text-left font-semibold text-[#0E4F7E] hover:text-[#16422C] hover:underline"
                              >
                                {listing.provider?.providerName ?? listing.venueName}
                              </button>
                              <span
                                title={
                                  reviewsCnt > 0
                                    ? t('marketplace.ratingTitle', {
                                      rating: ratingVal.toFixed(1),
                                      count: reviewsCnt,
                                    })
                                    : t('marketplace.noRatingsTitle')
                                }
                                className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 tabular-nums font-bold ${reviewsCnt > 0
                                  ? 'bg-amber-50 text-amber-700 border border-amber-200/70'
                                  : 'bg-neutral-100 text-neutral-500 border border-neutral-200/70'
                                  }`}
                              >
                                <span className={reviewsCnt > 0 ? 'text-amber-500' : 'text-neutral-400'}>★</span>
                                {ratingVal.toFixed(1)}
                                <span className="font-medium opacity-80">({reviewsCnt})</span>
                              </span>
                            </div>

                            <button
                              type="button"
                              onClick={() => openDetail(listing, nextOpen?.slotStart)}
                              className="mt-1.5 min-h-11 w-full text-left sm:min-h-0 sm:line-clamp-1 text-[16.5px] font-semibold leading-snug tracking-[-0.015em] text-[#0F172A] hover:text-[#16422C]"
                            >
                              {listing.groupName}
                            </button>

                            <p className="mt-1 truncate text-xs text-neutral-500">
                              {[listing.district, listing.city].filter(Boolean).join(', ') ||
                                t('marketplace.defaultCountry')}{' '}
                              • {listing.venueAddress}
                            </p>

                            {nearby.enabled && nearbyById.has(listing.groupId) && (() => {
                              const hit = nearbyById.get(listing.groupId)!;
                              const distance = formatNearbyDistance(hit.distanceMeters, english);
                              return <div data-testid="nearby-court-distance" className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                                <span className="rounded-full bg-[#E7F7D4] px-2.5 py-1 font-semibold tabular-nums text-[#16422C]">{nt.distance} {distance}</span>
                                <a data-testid="nearby-directions" href={mapsDirectionsUrl(hit.latitude, hit.longitude)} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
                                  aria-label={`${nt.directions}: ${listing.venueName}`} className="inline-flex min-h-11 items-center gap-1 font-semibold text-[#0E4F7E] hover:underline">{nt.directions} <span aria-hidden="true">↗</span></a>
                              </div>;
                            })()}
                            <CourtPlayBadges listing={listing} />

                            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs border border-neutral-200/70">
                              <span className="text-neutral-500">
                                {t('marketplace.from')}{' '}
                                <strong className="tabular-nums text-[#0F172A]">
                                  {formatVnd(listing.rentalMode === 'METERED' && listing.meteredHourlyRateVnd ? listing.meteredHourlyRateVnd : summary?.lowestUpcomingPrice ?? listing.minPrice)}
                                </strong>
                                {listing.rentalMode === 'METERED' ? dc('rateHour') : `/${listing.slotMinutes}${t('marketplace.minuteUnit')}`}
                              </span>
                              <span className="tabular-nums text-[10.5px] font-semibold text-[#16422C]">
                                {t('marketplace.maxDuration', { hours: listing.maxDurationHours ?? 5 })} ·{' '}
                                {listing.allowNextMonthBooking
                                  ? t('marketplace.allowNextMonth')
                                  : t('marketplace.maxAdvance', { days: listing.maxAdvanceDays ?? 3 })}
                              </span>
                            </div>

                            <div className="mt-2.5 rounded-2xl border border-neutral-200/80 bg-white p-3 space-y-2">
                              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 text-[11px]">
                                <span className="font-bold text-[#0F172A]">
                                  {t('marketplace.open48h', {
                                    count:
                                      summary?.openSlotCount ??
                                      listing.upcomingSlots.filter((s) => s.availableCourts > 0).length,
                                  })}
                                </span>
                                <div className="flex items-center gap-1 tabular-nums text-[10px]">
                                  {(
                                    [
                                      { label: t('marketplace.morningShort'), cnt: summary?.morningOpenCount ?? 0 },
                                      { label: t('marketplace.afternoonShort'), cnt: summary?.afternoonOpenCount ?? 0 },
                                      { label: t('marketplace.eveningShort'), cnt: summary?.eveningOpenCount ?? 0 },
                                    ] as const
                                  ).map((p) => (
                                    <span
                                      key={p.label}
                                      className={`rounded-md px-1.5 py-0.5 font-semibold ${p.cnt > 0
                                        ? 'bg-[#E7F7D4] text-[#16422C]'
                                        : 'bg-neutral-100 text-neutral-400'
                                        }`}
                                    >
                                      {p.label} {p.cnt}
                                    </span>
                                  ))}
                                </div>
                              </div>

                              {nextOpen ? (
                                <button
                                  type="button"
                                  onClick={() => openDetail(listing, nextOpen.slotStart)}
                                  className="flex w-full cursor-pointer items-center justify-between rounded-xl border border-[#16422C]/20 bg-[#F4F8F4] px-3 py-2 text-left transition hover:bg-[#16422C] hover:text-white group/next"
                                >
                                  <div className="min-w-0">
                                    <div className="text-[10px] font-medium text-neutral-500 group-hover/next:text-white/80">
                                      {t('marketplace.nextOpenSlot')}
                                    </div>
                                    <div className="truncate tabular-nums text-xs font-bold text-[#0F172A] group-hover/next:text-white">
                                      {formatSlotWindow(nextOpen.slotStart, nextOpen.slotEnd)}
                                    </div>
                                  </div>
                                  <div className="text-right shrink-0">
                                    <div className="tabular-nums text-xs font-bold text-[#16422C] group-hover/next:text-[#E7F7D4]">
                                      {formatVnd(nextOpen.currentDynamicPrice)}
                                    </div>
                                    <div className="text-[10px] font-medium text-[#0E4F7E] group-hover/next:text-white/90">
                                      {t('marketplace.courtsLeftArrow', { count: nextOpen.availableCourts })}
                                    </div>
                                  </div>
                                </button>
                              ) : (
                                <div className="rounded-xl bg-neutral-50 px-3 py-2 text-center text-[11px] text-neutral-500">
                                  {t('marketplace.noSlotsToday')}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="mt-3 flex items-center justify-between gap-2 border-t border-neutral-200/70 px-2 pt-3">
                          <button
                            type="button"
                            onClick={() => onOpenVenueChat(listing)}
                            className="cursor-pointer text-[11.5px] font-medium text-neutral-500 hover:text-[#16422C]"
                          >
                            {t('marketplace.chatLessor')}
                          </button>
                          <button
                            type="button"
                            onClick={() => openDetail(listing, nextOpen?.slotStart)}
                            className="cursor-pointer rounded-full bg-[#16422C] px-3.5 py-1.5 text-[11.5px] font-bold text-white transition hover:bg-[#0F172A]"
                          >
                            {t('marketplace.pickSlotCourt')}
                          </button>
                        </div>
                      </ScrollReveal>
                    );
                  })}
                </div>

                {!nearby.enabled ? (
                  <PaginationBar
                    className="mt-8"
                    page={catalogueQuery.page}
                    size={catalogueQuery.size}
                    totalElements={catalogueQuery.totalElements}
                    totalPages={catalogueQuery.totalPages}
                    itemCount={serverPageListings.length}
                    hasNext={catalogueQuery.hasNext}
                    hasPrevious={catalogueQuery.hasPrevious}
                    loading={catalogueQuery.isFetching}
                    error={catalogueQuery.errorMessage}
                    onRetry={catalogueQuery.refresh}
                    onPageChange={catalogueQuery.setPage}
                    onSizeChange={catalogueQuery.setSize}
                    itemLabel={t('marketplace.groupsUnit')}
                  />
                ) : nearbyTotalPages > 1 ? (
                  <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] px-4 py-3 text-xs">
                    <span className="text-neutral-600 tabular-nums">
                      {t('marketplace.pagePrefix')} <strong>{safeNearbyPage}</strong> / {nearbyTotalPages} •{' '}
                      {t('marketplace.showingPrefix')} <strong>{pagedListings.length}</strong> /{' '}
                      {filteredListings.length} {t('marketplace.groupsUnit')}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={safeNearbyPage <= 1}
                        onClick={() => setNearbyPage((p) => Math.max(1, p - 1))}
                        className="cursor-pointer rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 font-semibold text-[#0F172A] disabled:opacity-40"
                      >
                        {t('marketplace.prevPage')}
                      </button>
                      <button
                        type="button"
                        disabled={safeNearbyPage >= nearbyTotalPages}
                        onClick={() => setNearbyPage((p) => Math.min(nearbyTotalPages, p + 1))}
                        className="cursor-pointer rounded-full border border-[#16422C] bg-[#16422C] px-3.5 py-1.5 font-semibold text-white disabled:opacity-40"
                      >
                        {t('marketplace.nextPage')}
                      </button>
                    </div>
                  </div>
                ) : null}
              </>
            )}

            {activeQuote && activeListing && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, ease: EXPO_EASE }}
                role="status"
                aria-live="polite"
                className="mt-8 flex flex-col justify-between gap-4 rounded-[24px] border border-[#16422C]/25 bg-[#F4F8F4] p-4 sm:p-5 lg:flex-row lg:items-center"
              >
                <div className="flex items-center gap-4">
                  <img
                    src={activeListing.imageUrl || '/images/sport-football-pitch.jpg'}
                    alt={activeListing.groupName}
                    className="h-14 w-18 shrink-0 rounded-2xl object-cover"
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-[#16422C]">
                        {quoteLoading ? t('marketplace.updatingLock') : t('marketplace.lockSuccess')}
                      </span>
                      <span className="rounded-full bg-[#E7F7D4] px-2.5 py-0.5 tabular-nums text-[11px] font-semibold text-[#204E18]">
                        {t('marketplace.holdCountdown', { time: countdownLabel })}
                      </span>
                    </div>
                    <p className="mt-0.5 text-sm text-[#0F172A]">
                      <strong>{activeListing.groupName}</strong> • {t('marketplace.totalSlotPrice')}{' '}
                      <strong className="tabular-nums text-[#16422C]">
                        {formatVnd(activeQuote.currentPrice)}
                      </strong>{' '}
                      • {t('marketplace.depositLabel', { pct: activeListing.depositPercent })}{' '}
                      <strong className="tabular-nums">
                        {formatVnd(
                          Math.floor((activeQuote.currentPrice * activeListing.depositPercent) / 100)
                        )}
                      </strong>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <ActionButton
                    variant="outline"
                    size="md"
                    onClick={() => openDetail(activeListing)}
                  >
                    {t('marketplace.viewCourtDetail')}
                  </ActionButton>
                  <ActionButton
                    variant="ink"
                    size="md"
                    arrow="right"
                    onClick={onProceedToHold}
                  >
                    {isAuthenticated ? t('marketplace.continueCheckout') : t('marketplace.loginToBook')}
                  </ActionButton>
                </div>
              </motion.div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
