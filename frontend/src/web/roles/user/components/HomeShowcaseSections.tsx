import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Pause, Play } from 'lucide-react';
import type {
  AppPageId,
  PublishedListing,
  SportTypeItem,
  VenueLocationInfo,
  VenueProviderInfo,
} from '@shared/types/marketplace';
import { formatSlotWindow, formatVnd } from '@shared/api/marketplaceApi';
import { EXPO_EASE, ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { AmbientVideoLayer } from '@shared/components/ui/AmbientVideoLayer';
import { CourtPlayBadges } from '@shared/components/court-discovery/CourtPlayBadges';

interface HomeShowcaseSectionsProps {
  sports: SportTypeItem[];
  listings?: PublishedListing[];
  locations: VenueLocationInfo[];
  onNavigate: (page: AppPageId) => void;
  onBrowseSportPage: (sportCode: string) => void;
  onBrowseVenueCourts: (venueName: string) => void;
  onSelectCourt?: (listing: PublishedListing, preferredSlotStart?: string) => void;
  onOpenLessorShop?: (providerId: string) => void;
}

interface SportSpotlightSpec {
  code: string;
  indexLabel: string;
  image: string;
  video: {
    webm: string;
    mp4: string;
    startSec?: number;
    endSec?: number;
  };
}

const SPORT_SPOTLIGHT_MEDIA: SportSpotlightSpec[] = [
  {
    code: 'FOOTBALL',
    indexLabel: '01',
    image: '/images/sport-football-pitch.jpg',
    video: {
      webm: '/videos/showcase-football.webm?v=2',
      mp4: '/videos/showcase-football.mp4?v=2',
    },
  },
  {
    code: 'PICKLEBALL',
    indexLabel: '02',
    image: '/images/court-pickleball-padel.jpg',
    video: {
      webm: '/videos/showcase-pickleball.webm?v=2',
      mp4: '/videos/showcase-pickleball.mp4?v=2',
    },
  },
  {
    code: 'BADMINTON',
    indexLabel: '03',
    image: '/images/court-badminton-arena.jpg',
    video: {
      webm: '/videos/showcase-badminton.webm?v=2',
      mp4: '/videos/showcase-badminton.mp4?v=2',
    },
  },
  {
    code: 'TENNIS',
    indexLabel: '04',
    image: '/images/sport-tennis-sunny.jpg',
    video: {
      webm: '/videos/showcase-tennis.webm?v=2',
      mp4: '/videos/showcase-tennis.mp4?v=2',
    },
  },
  {
    code: 'BASKETBALL',
    indexLabel: '05',
    image: '/images/sport-basketball-ocean.jpg',
    video: {
      webm: '/videos/showcase-basketball.webm?v=2',
      mp4: '/videos/showcase-basketball.mp4?v=2',
    },
  },
];

const STATUS_BADGE_CLASSES: Record<VenueLocationInfo['operationalStatus'], string> = {
  NORMAL: 'bg-[#E7F7D4] text-[#204E18]',
  WEATHER_WATCH: 'bg-amber-100 text-amber-900',
  PARTIAL_MAINTENANCE: 'bg-[#E6F1F8] text-[#0E4F7E]',
};

export const HomeShowcaseSections: React.FC<HomeShowcaseSectionsProps> = ({
  listings = [],
  locations,
  onNavigate,
  onBrowseSportPage,
  onBrowseVenueCourts,
  onSelectCourt,
  onOpenLessorShop,
}) => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const [activeSportIdx, setActiveSportIdx] = useState<number>(0);
  const [archPaused, setArchPaused] = useState(false);
  const [spotlightPaused, setSpotlightPaused] = useState(false);

  const sportSpotlights = useMemo(
    () =>
      SPORT_SPOTLIGHT_MEDIA.map((spec) => ({
        ...spec,
        name: t(`home.sports.${spec.code}.name`),
        shortTab: t(`home.sports.${spec.code}.shortTab`),
        tagline: t(`home.sports.${spec.code}.tagline`),
        standard: t(`home.sports.${spec.code}.standard`),
        surface: t(`home.sports.${spec.code}.surface`),
        lighting: t(`home.sports.${spec.code}.lighting`),
        proShopPerk: t(`home.sports.${spec.code}.proShopPerk`),
        priceFrom: t(`home.sports.${spec.code}.priceFrom`),
        highlights: [
          t(`home.sports.${spec.code}.h1`),
          t(`home.sports.${spec.code}.h2`),
          t(`home.sports.${spec.code}.h3`),
        ],
      })),
    [t]
  );

  const activeSpotlight = sportSpotlights[activeSportIdx];

  const featuredListings = useMemo(() => listings.slice(0, 3), [listings]);

  const verifiedProviders = useMemo<VenueProviderInfo[]>(() => {
    const map = new Map<string, VenueProviderInfo>();
    for (const l of listings) {
      if (l.provider && !map.has(l.provider.providerId)) {
        map.set(l.provider.providerId, l.provider);
      }
    }
    return Array.from(map.values()).slice(0, 4);
  }, [listings]);

  return (
    <div className="bg-white">
      {/* SECTION 01: EXECUTIVE TRUST & ESCROW INFRASTRUCTURE RIBBON */}
      <section className="border-b border-neutral-200/75 bg-[#FAFBFA]">
        <div className="mx-auto max-w-[1440px] px-4 py-5 sm:px-8">
          <ScrollReveal
            yOffset={14}
            className="flex flex-wrap items-center justify-between gap-4 text-xs"
          >
            <div className="flex items-center gap-2.5 text-neutral-500">
              <span className="inline-flex h-2 w-2 rounded-full bg-[#16422C]" />
              <span className="font-semibold uppercase tracking-[0.12em] text-[#0F172A]">
                {t('home.ribbonTitle')}
              </span>
            </div>

            <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-3">
              {(['payos', 'directPay', 'qrCheckin', 'pricelock', 'weather'] as const).map((key) => (
                <div
                  key={key}
                  className="flex min-w-0 flex-col items-start justify-center gap-0.5 rounded-xl border border-neutral-200/85 bg-white px-3 py-2.5 shadow-2xs sm:inline-flex sm:flex-row sm:items-center sm:gap-2 sm:rounded-full sm:px-3.5 sm:py-1.5"
                >
                  <span className="font-semibold text-[#0F172A]">
                    {t(`home.ribbonItems.${key}.label`)}
                  </span>
                  <span className="text-[10.5px] font-medium text-[#16422C]">
                    • {t(`home.ribbonItems.${key}.sub`)}
                  </span>
                </div>
              ))}
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* SECTION 02: ASYMMETRIC ARCHITECTURAL BENTO SHOWCASE */}
      <section className="mx-auto max-w-[1440px] px-4 py-10 sm:px-8 sm:py-22">
        <ScrollReveal className="flex flex-col gap-4 border-b border-neutral-200/80 pb-8 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#16422C]/20 bg-[#F4F8F4] px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#16422C]">
              {t('home.bentoBadge')}
            </span>
            <h2 className="mt-3 text-3xl sm:text-[42px] font-semibold tracking-[-0.03em] leading-[1.1] text-[#0F172A]">
              {t('home.bentoHeading')}
            </h2>
          </div>
          <p className="max-w-md text-xs sm:text-sm leading-relaxed text-neutral-500">
            {t('home.bentoSubheading')}
          </p>
        </ScrollReveal>

        <div className="mt-8 grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Bento Card 1 */}
          <ScrollReveal className="group relative overflow-hidden rounded-[24px] sm:rounded-[30px] bg-[#0B2217] text-white lg:col-span-7 min-h-[360px] flex flex-col justify-between p-5 sm:p-8 shadow-[0_24px_60px_rgba(11,34,23,0.16)]">
            <AmbientVideoLayer
              posterSrc="/videos/poster-architecture-live.jpg"
              alt={t('home.archImgAlt')}
              webmSrc="/videos/showcase-architecture.webm?v=2"
              mp4Src="/videos/showcase-architecture.mp4?v=2"
              paused={archPaused}
              className="transition-transform duration-700 ease-out group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#06150E]/92 via-[#092116]/45 to-black/25" />

            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
              <span className="rounded-full bg-white/15 px-3.5 py-1 text-[11px] font-semibold text-[#E7F7D4] backdrop-blur-md border border-white/15">
                {t('home.archBadge')}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setArchPaused((p) => !p)}
                  aria-label={archPaused ? t('home.archPlayAria') : t('home.archPauseAria')}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-black/50 sm:min-h-0 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md border border-white/20 hover:bg-black/75 transition cursor-pointer"
                >
                  {archPaused ? <Play className="h-3 w-3" /> : <Pause className="h-3 w-3" />}
                  {archPaused ? t('home.archPlayBtn') : t('home.archPauseBtn')}
                </button>
                <span className="rounded-full bg-[#E7F7D4] px-3 py-1 tabular-nums text-[11px] font-bold text-[#0B2217]">
                  {t('home.archHours')}
                </span>
              </div>
            </div>

            <div className="relative z-10 mt-16 space-y-5 sm:mt-28">
              <div className="max-w-xl">
                <h3 className="text-2xl sm:text-[28px] font-semibold tracking-tight leading-snug">
                  {t('home.archTitle')}
                </h3>
                <p className="mt-2 text-xs sm:text-sm leading-relaxed text-white/80">
                  {t('home.archDesc')}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {[
                  { num: t('home.archMetrics.courtsNum'), label: t('home.archMetrics.courtsLabel') },
                  { num: t('home.archMetrics.partnersNum'), label: t('home.archMetrics.partnersLabel') },
                  { num: t('home.archMetrics.quoteNum'), label: t('home.archMetrics.quoteLabel') },
                  { num: t('home.archMetrics.feeNum'), label: t('home.archMetrics.feeLabel') },
                ].map((m) => (
                  <div
                    key={m.label}
                    className="rounded-2xl border border-white/15 bg-white/10 px-3.5 py-3 backdrop-blur-md"
                  >
                    <div className="tabular-nums text-lg font-bold text-[#E7F7D4]">{m.num}</div>
                    <div className="mt-0.5 text-[11px] text-white/75">{m.label}</div>
                  </div>
                ))}
              </div>
            </div>
          </ScrollReveal>

          {/* Bento Card 2 */}
          <ScrollReveal
            delay={0.06}
            className="flex flex-col justify-between rounded-[24px] sm:rounded-[30px] border border-neutral-200/90 bg-[#F6F8F6] p-5 sm:p-8 lg:col-span-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-[#16422C] px-3 py-1 text-[10.5px] font-bold uppercase tracking-wider text-[#E7F7D4]">
                  {t('home.priceShieldBadge')}
                </span>
                <span className="tabular-nums text-xs font-semibold text-[#16422C]">
                  {t('home.priceShieldSave')}
                </span>
              </div>

              <h3 className="mt-4 text-xl sm:text-2xl font-semibold tracking-tight text-[#0F172A]">
                {t('home.priceShieldTitle')}
              </h3>
              <p className="mt-2 text-xs sm:text-[13px] leading-relaxed text-neutral-600">
                {t('home.priceShieldDesc')}
              </p>
            </div>

            <div className="mt-6 space-y-2.5">
              {[
                {
                  slot: t('home.priceTiers.morningSlot'),
                  tag: t('home.priceTiers.morningTag'),
                  price: t('home.priceTiers.morningPrice'),
                  tone: 'bg-white border-neutral-200/80 text-[#16422C]',
                },
                {
                  slot: t('home.priceTiers.afternoonSlot'),
                  tag: t('home.priceTiers.afternoonTag'),
                  price: t('home.priceTiers.afternoonPrice'),
                  tone: 'bg-white border-neutral-200/80 text-[#0F172A]',
                },
                {
                  slot: t('home.priceTiers.eveningSlot'),
                  tag: t('home.priceTiers.eveningTag'),
                  price: t('home.priceTiers.eveningPrice'),
                  tone: 'bg-[#16422C] border-[#16422C] text-[#E7F7D4]',
                },
              ].map((row) => (
                <div
                  key={row.slot}
                  className={`flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 rounded-2xl border px-3 py-3 text-xs sm:px-4 ${row.tone}`}
                >
                  <span className="font-medium">{row.slot}</span>
                  <div className="ml-auto flex flex-wrap items-center justify-end gap-x-2.5 gap-y-1">
                    <span className="opacity-80 text-[11px]">{row.tag}</span>
                    <strong className="tabular-nums text-sm">{row.price}</strong>
                  </div>
                </div>
              ))}
            </div>
          </ScrollReveal>

          {/* Bento Card 3 */}
          <ScrollReveal
            delay={0.04}
            className="flex flex-col justify-between rounded-[24px] sm:rounded-[30px] border border-[#0E4F7E]/20 bg-[#F4F8FB] p-5 sm:p-7 lg:col-span-5"
          >
            <div>
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#0E4F7E]">
                {t('home.escrowEyebrow')}
              </span>
              <h3 className="mt-2 text-xl font-semibold tracking-tight text-[#0F172A]">
                {t('home.escrowTitle')}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
                {t('home.escrowDesc')}
              </p>
            </div>

            <div className="mt-5 grid grid-cols-3 gap-2 text-center text-xs">
              <div className="min-w-0 rounded-2xl border border-[#0E4F7E]/15 bg-white px-2 py-3 sm:p-3.5">
                <div className="tabular-nums text-base font-extrabold text-[#16422C]">100%</div>
                <div className="mt-0.5 text-[10.5px] text-neutral-500">{t('home.escrowRule1')}</div>
              </div>
              <div className="min-w-0 rounded-2xl border border-[#0E4F7E]/15 bg-white px-2 py-3 sm:p-3.5">
                <div className="tabular-nums text-base font-extrabold text-[#0E4F7E]">50%</div>
                <div className="mt-0.5 text-[10.5px] text-neutral-500">{t('home.escrowRule2')}</div>
              </div>
              <div className="min-w-0 rounded-2xl bg-[#E7F7D4] px-2 py-3 text-[#204E18] sm:p-3.5">
                <div className="tabular-nums text-base font-extrabold">100%</div>
                <div className="mt-0.5 text-[10.5px] font-semibold">{t('home.escrowRule3')}</div>
              </div>
            </div>
          </ScrollReveal>

          {/* Bento Card 4 */}
          <ScrollReveal
            delay={0.08}
            className="flex flex-col justify-between rounded-[24px] sm:rounded-[30px] border border-neutral-200/90 bg-white p-5 sm:p-7 shadow-2xs lg:col-span-7"
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#16422C]">
                  {t('home.proShopEyebrow')}
                </span>
                <h3 className="mt-1 text-xl font-semibold tracking-tight text-[#0F172A]">
                  {t('home.proShopTitle')}
                </h3>
              </div>
              <ActionButton
                variant="outline"
                size="sm"
                arrow="right"
                onClick={() => onNavigate('courts')}
                className="min-h-11 w-full shrink-0 sm:w-auto sm:self-auto"
              >
                {t('home.proShopCta')}
              </ActionButton>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                {
                  img: '/images/services/service-water-drinks.jpg',
                  title: t('home.proShopItems.drinksTitle'),
                  price: t('home.proShopItems.drinksPrice'),
                  sub: t('home.proShopItems.drinksSub'),
                },
                {
                  img: '/images/services/service-pickleball-paddle.jpg',
                  title: t('home.proShopItems.gearTitle'),
                  price: t('home.proShopItems.gearPrice'),
                  sub: t('home.proShopItems.gearSub'),
                },
                {
                  img: '/images/services/service-referee.jpg',
                  title: t('home.proShopItems.refereeTitle'),
                  price: t('home.proShopItems.refereePrice'),
                  sub: t('home.proShopItems.refereeSub'),
                  videoWebm: '/videos/showcase-football.webm?v=2',
                  videoMp4: '/videos/showcase-football.mp4?v=2',
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="group flex items-center gap-3 sm:flex-col sm:items-stretch overflow-hidden rounded-2xl border border-neutral-200/80 bg-[#FAFAFA] p-2.5 transition-colors hover:bg-white"
                >
                  <div className="relative h-16 w-20 sm:h-28 sm:w-full shrink-0 overflow-hidden rounded-xl bg-neutral-200">
                    {'videoMp4' in item && item.videoMp4 ? (
                      <>
                        <AmbientVideoLayer
                          posterSrc={item.img}
                          alt={item.title}
                          webmSrc={item.videoWebm}
                          mp4Src={item.videoMp4}
                          className="transition-transform duration-500 group-hover:scale-105"
                        />
                        <span className="absolute bottom-1.5 left-1.5 z-10 inline-flex items-center gap-1 rounded-md bg-black/65 px-1.5 py-0.5 text-[9.5px] font-bold text-white backdrop-blur-xs">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#84CC16] animate-pulse" />
                          {t('home.proShopHighlightTag')}
                        </span>
                      </>
                    ) : (
                      <img
                        src={item.img}
                        alt={item.title}
                        loading="lazy"
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    )}
                  </div>
                  <div className="min-w-0 px-1 pt-1">
                    <div className="truncate text-xs font-bold text-[#0F172A]">{item.title}</div>
                    <div className="mt-0.5 text-[11px] text-neutral-500 truncate">{item.sub}</div>
                    <div className="mt-1 tabular-nums text-xs font-bold text-[#16422C]">
                      {item.price}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </ScrollReveal>
        </div>
      </section>

      {/* SECTION 03: LIVE FEATURED COURTS & VERIFIED LESSOR PROFILES */}
      {featuredListings.length > 0 && (
        <section className="bg-[#F5F7F5] py-10 sm:py-22">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-8 space-y-10">
            <ScrollReveal className="flex flex-col gap-4 border-b border-neutral-200/85 pb-7 sm:flex-row sm:items-end sm:justify-between">
              <div className="max-w-2xl">
                <span className="text-xs font-bold uppercase tracking-[0.12em] text-[#16422C]">
                  {t('home.featuredEyebrow')}
                </span>
                <h2 className="mt-2 text-3xl sm:text-[40px] font-semibold tracking-[-0.03em] leading-[1.12] text-[#0F172A]">
                  {t('home.featuredHeading')}
                </h2>
              </div>

              <ActionButton
                variant="forest"
                size="md"
                arrow="right"
                onClick={() => onNavigate('courts')}
                className="min-h-11 w-full sm:w-auto sm:self-auto"
              >
                {t('home.featuredViewAll', { count: listings.length })}
              </ActionButton>
            </ScrollReveal>

            <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3.5 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0 md:pb-0">
              {featuredListings.map((listing, idx) => {
                const maxAvail = Math.max(
                  0,
                  ...listing.upcomingSlots.map((s) => s.availableCourts)
                );
                const openSlot =
                  listing.upcomingSlots.find((s) => s.availableCourts > 0) ??
                  listing.upcomingSlots[0];
                return (
                  <ScrollReveal
                    key={listing.groupId}
                    delay={idx * 0.06}
                    className="group flex w-[82vw] max-w-[330px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[24px] border border-neutral-200/90 bg-white p-3.5 shadow-2xs transition-all duration-300 md:w-auto md:max-w-none md:rounded-[26px] hover:-translate-y-1 hover:border-[#16422C]/50 hover:shadow-[0_22px_50px_rgba(22,66,44,0.12)]"
                  >
                    <div>
                      <div
                        onClick={() =>
                          onSelectCourt
                            ? onSelectCourt(listing, openSlot?.slotStart)
                            : onNavigate('courts')
                        }
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            if (onSelectCourt) onSelectCourt(listing, openSlot?.slotStart);
                            else onNavigate('courts');
                          }
                        }}
                        className="relative h-52 w-full cursor-pointer overflow-hidden rounded-[20px] bg-neutral-200"
                      >
                        <img
                          src={listing.imageUrl || '/images/sport-complex-aerial.jpg'}
                          alt={listing.groupName}
                          loading="lazy"
                          className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                        />
                        <div className="absolute left-3 top-3 flex items-center gap-1.5">
                          <span className="rounded-full bg-white/95 px-3 py-1 text-[11px] font-semibold text-[#0F172A] shadow-2xs">
                            {listing.sportName}
                          </span>
                          <span className="rounded-full bg-[#16422C] px-2.5 py-1 tabular-nums text-[11px] font-semibold text-[#E7F7D4]">
                            {t('home.featuredAvail', { count: maxAvail })}
                          </span>
                        </div>
                        <div className="absolute bottom-0 right-0 rounded-tl-[16px] bg-white px-3.5 py-1.5 tabular-nums text-xs font-bold text-[#16422C]">
                          {t('home.featuredDeposit', { pct: listing.depositPercent })}
                        </div>
                      </div>

                      <div className="px-2 pt-4">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <button
                            type="button"
                            onClick={() =>
                              listing.provider && onOpenLessorShop
                                ? onOpenLessorShop(listing.provider.providerId)
                                : onNavigate('courts')
                            }
                            className="truncate font-semibold text-[#0E4F7E] hover:text-[#16422C] hover:underline"
                          >
                            {listing.provider?.providerName ?? listing.venueName} →
                          </button>
                          <span
                            className={`shrink-0 tabular-nums font-bold ${
                              (listing.reviewCount ?? 0) > 0 ? 'text-amber-600' : 'text-neutral-500'
                            }`}
                          >
                            ★ {(listing.avgRating ?? listing.rating ?? 0).toFixed(1)} ({listing.reviewCount ?? 0})
                          </span>
                        </div>

                        <h3 className="mt-1.5 line-clamp-2 text-[17px] font-semibold leading-snug text-[#0F172A]">
                          {listing.groupName}
                        </h3>
                        <p className="mt-1 truncate text-xs text-neutral-500">
                          {listing.district}, {listing.city} • {t('home.featuredPerSlot', { minutes: listing.slotMinutes })}
                        </p>
                        <CourtPlayBadges listing={listing} compact />

                        {openSlot && (
                          <div className="mt-3.5 flex items-center justify-between rounded-xl border border-neutral-200/80 bg-[#F8FAF8] px-3.5 py-2.5 text-xs">
                            <div>
                              <span className="text-[10.5px] text-neutral-400 block">
                                {t('home.featuredNextSlot')}
                              </span>
                              <span className="tabular-nums font-semibold text-[#0F172A]">
                                {formatSlotWindow(openSlot.slotStart, openSlot.slotEnd)}
                              </span>
                            </div>
                            <div className="text-right">
                              <span className="tabular-nums text-sm font-bold text-[#16422C] block">
                                {formatVnd(openSlot.currentDynamicPrice)}
                              </span>
                              <span className="text-[10px] font-medium text-[#0E4F7E]">
                                {t('home.featuredLock10m')}
                              </span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-neutral-100 px-2 pt-3">
                      <span className="tabular-nums text-xs text-neutral-500">
                        {t('home.featuredFrom')}{' '}
                        <strong className="text-[#0F172A]">{formatVnd(listing.minPrice)}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onSelectCourt
                            ? onSelectCourt(listing, openSlot?.slotStart)
                            : onNavigate('courts')
                        }
                        className="inline-flex min-h-11 items-center justify-end text-xs font-bold text-[#16422C] hover:underline sm:min-h-0"
                      >
                        {t('home.featuredChooseSlot')}
                      </button>
                    </div>
                  </ScrollReveal>
                );
              })}
            </div>

            {verifiedProviders.length > 0 && (
              <ScrollReveal className="rounded-[26px] border border-neutral-200/90 bg-white p-5 sm:p-6 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-neutral-100">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#0E4F7E]">
                      {t('home.partnersEyebrow')}
                    </span>
                    <h3 className="text-base sm:text-lg font-bold text-[#0F172A]">
                      {t('home.partnersHeading')}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('rankings')}
                    className="inline-flex min-h-11 items-center text-xs font-semibold text-[#16422C] hover:underline sm:min-h-0"
                  >
                    {t('home.partnersRankingsCta')}
                  </button>
                </div>

                <div className="no-scrollbar -mx-2 mt-4 flex snap-x snap-mandatory gap-2.5 overflow-x-auto px-2 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-3 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
                  {verifiedProviders.map((prov) => (
                    <button
                      key={prov.providerId}
                      type="button"
                      onClick={() =>
                        onOpenLessorShop ? onOpenLessorShop(prov.providerId) : onNavigate('courts')
                      }
                      className="group flex w-[72vw] max-w-[260px] shrink-0 snap-start items-center gap-3.5 rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-3.5 text-left transition-all sm:w-auto sm:max-w-none hover:border-[#16422C] hover:bg-white hover:shadow-sm"
                    >
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#16422C] text-xs font-bold text-[#E7F7D4]">
                        {prov.providerName
                          .split(' ')
                          .slice(0, 2)
                          .map((w) => w[0])
                          .join('')
                          .toUpperCase()}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold text-[#0F172A] group-hover:text-[#16422C]">
                          {prov.providerName}
                        </div>
                        <div className="mt-0.5 text-[11px] text-neutral-500 truncate">
                          {t('home.partnersStats', {
                            courts: prov.totalManagedCourts,
                            rate: prov.responseRatePct,
                            city: prov.city,
                          })}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </ScrollReveal>
            )}
          </div>
        </section>
      )}

      {/* SECTION 04: INTERACTIVE 5-SPORT TECHNICAL SPOTLIGHT */}
      <section className="mx-auto max-w-[1440px] px-4 py-10 sm:px-8 sm:py-22">
        <ScrollReveal className="flex flex-col gap-5 border-b border-neutral-200/80 pb-7 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="text-xs font-bold uppercase tracking-[0.12em] text-[#16422C]">
              {t('home.spotlightEyebrow')}
            </div>
            <h2 className="mt-2 text-3xl sm:text-[40px] font-semibold tracking-[-0.03em] leading-[1.12] text-[#0F172A]">
              {t('home.spotlightHeading')}
            </h2>
          </div>

          <div
            role="tablist"
            aria-label={t('home.spotlightTabAria')}
            className="no-scrollbar flex max-w-full flex-nowrap gap-1.5 overflow-x-auto rounded-2xl border border-neutral-200/80 bg-[#F3F4F6] p-1.5 sm:flex-wrap sm:rounded-full"
          >
            {sportSpotlights.map((item, idx) => {
              const active = idx === activeSportIdx;
              return (
                <button
                  key={item.code}
                  role="tab"
                  aria-selected={active}
                  type="button"
                  onClick={() => setActiveSportIdx(idx)}
                  className={`relative min-h-11 shrink-0 whitespace-nowrap rounded-full px-3.5 py-2 text-xs font-semibold transition-colors sm:min-h-0 sm:py-1.5 ${
                    active ? 'text-white' : 'text-neutral-600 hover:text-[#0F172A]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="home-sport-spotlight-pill"
                      transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-[#16422C]"
                    />
                  )}
                  <span className="relative z-10">
                    {item.indexLabel} • {item.shortTab}
                  </span>
                </button>
              );
            })}
          </div>
        </ScrollReveal>

        <div className="mt-8 grid grid-cols-1 items-stretch gap-7 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeSpotlight.code}
                initial={prefersReduced ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={prefersReduced ? undefined : { opacity: 0 }}
                transition={{ duration: 0.3, ease: EXPO_EASE }}
                className="group relative h-[320px] sm:h-[430px] w-full overflow-hidden rounded-[28px] bg-[#0F172A] shadow-[0_24px_60px_rgba(15,23,42,0.12)]"
              >
                <AmbientVideoLayer
                  posterSrc={activeSpotlight.image}
                  alt={activeSpotlight.name}
                  webmSrc={activeSpotlight.video.webm}
                  mp4Src={activeSpotlight.video.mp4}
                  startSec={activeSpotlight.video.startSec}
                  endSec={activeSpotlight.video.endSec}
                  paused={spotlightPaused}
                  className="transition-transform duration-700 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/15 to-transparent" />

                <div className="absolute left-5 top-5 right-5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-white/95 px-3.5 py-1 text-[11px] font-semibold text-[#0F172A] shadow-xs">
                      {activeSpotlight.standard}
                    </span>
                    <span className="rounded-full bg-[#E7F7D4] px-3.5 py-1 tabular-nums text-[11px] font-bold text-[#204E18]">
                      {activeSpotlight.priceFrom}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSpotlightPaused((p) => !p)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-slate-950/75 sm:min-h-0 px-3 py-1 text-[10.5px] font-semibold text-white backdrop-blur-md border border-white/15 hover:bg-slate-900 transition cursor-pointer"
                  >
                    {spotlightPaused ? (
                      <Play className="h-3 w-3 text-[#84CC16]" />
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#84CC16] animate-pulse" />
                    )}
                    {spotlightPaused
                      ? t('home.spotlightResume')
                      : t('home.spotlightReels', { shortTab: activeSpotlight.shortTab })}
                  </button>
                </div>

                <div className="absolute bottom-5 left-5 right-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div className="rounded-2xl bg-black/55 p-3.5 text-white backdrop-blur-md border border-white/15">
                    <div className="text-[10px] uppercase tracking-wider text-[#E7F7D4]">
                      {t('home.spotlightSurfaceLabel')}
                    </div>
                    <div className="mt-0.5 text-xs font-medium">{activeSpotlight.surface}</div>
                  </div>
                  <div className="rounded-2xl bg-black/55 p-3.5 text-white backdrop-blur-md border border-white/15">
                    <div className="text-[10px] uppercase tracking-wider text-[#E7F7D4]">
                      {t('home.spotlightLightingLabel')}
                    </div>
                    <div className="mt-0.5 text-xs font-medium">{activeSpotlight.lighting}</div>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="lg:col-span-5 flex flex-col justify-between rounded-[28px] border border-neutral-200/85 bg-[#FAFBF9] p-5 sm:p-8">
            <AnimatePresence mode="wait">
              <motion.div
                key={`detail-${activeSpotlight.code}`}
                initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0 }}
                transition={{ duration: 0.28, ease: EXPO_EASE }}
                className="space-y-5"
              >
                <div>
                  <span className="tabular-nums text-xs font-bold uppercase tracking-[0.14em] text-[#0E4F7E]">
                    {t('home.spotlightZone', { index: activeSpotlight.indexLabel })}
                  </span>
                  <h3 className="mt-1.5 text-2xl font-semibold tracking-tight text-[#0F172A]">
                    {activeSpotlight.name}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-neutral-600">
                    {activeSpotlight.tagline}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#16422C]/20 bg-white p-4 shadow-2xs">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                    {t('home.spotlightAddonTitle')}
                  </div>
                  <div className="mt-1 text-xs sm:text-[13px] font-medium text-[#0F172A]">
                    {activeSpotlight.proShopPerk}
                  </div>
                </div>

                <ul className="space-y-2.5 text-xs sm:text-[13px] text-neutral-700">
                  {activeSpotlight.highlights.map((hl) => (
                    <li key={hl} className="flex items-start gap-2.5">
                      <span
                        className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#16422C]"
                        aria-hidden="true"
                      />
                      <span>{hl}</span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            </AnimatePresence>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-200/80 pt-5">
              <span className="text-xs font-medium text-neutral-500">
                {t('home.spotlightAddonHint')}
              </span>
              <ActionButton
                variant="ink"
                size="md"
                arrow="right"
                onClick={() => onBrowseSportPage(activeSpotlight.code)}
              >
                {t('home.spotlightBookCta', { shortTab: activeSpotlight.shortTab })}
              </ActionButton>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 05: FLAGSHIP LOCATIONS & DUAL ECOSYSTEM FINALE */}
      <section className="bg-[#F6F8F6] py-10 sm:py-22">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-8 space-y-12">
          <ScrollReveal className="flex flex-col gap-4 border-b border-neutral-200/80 pb-7 sm:flex-row sm:items-end sm:justify-between">
            <div className="max-w-2xl">
              <span className="text-xs font-bold uppercase tracking-[0.12em] text-[#0E4F7E]">
                {t('home.locationsEyebrow')}
              </span>
              <h2 className="mt-1.5 text-3xl sm:text-[40px] font-semibold tracking-[-0.03em] leading-[1.12] text-[#0F172A]">
                {t('home.locationsHeading')}
              </h2>
            </div>

            <ActionButton
              variant="outline"
              size="md"
              arrow="right"
              onClick={() => onNavigate('announcements')}
              className="min-h-11 w-full sm:w-auto sm:self-auto"
            >
              {t('home.locationsCta')}
            </ActionButton>
          </ScrollReveal>

          <div className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3.5 overflow-x-auto px-4 pb-2 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-5 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-4">
            {locations.map((loc, idx) => {
              const badgeClass = STATUS_BADGE_CLASSES[loc.operationalStatus];
              return (
                <ScrollReveal
                  key={loc.locationId}
                  delay={idx * 0.05}
                  className="group flex w-[78vw] max-w-[300px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-[24px] border border-neutral-200/85 bg-white p-3 transition-all duration-300 sm:w-auto sm:max-w-none sm:rounded-[26px] hover:-translate-y-1 hover:shadow-[0_20px_48px_rgba(15,23,42,0.08)]"
                >
                  <div>
                    <div className="relative h-42 w-full overflow-hidden rounded-[18px]">
                      <img
                        src={loc.imageUrl}
                        alt={loc.venueName}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-105"
                      />
                      <span className="absolute left-2.5 top-2.5 rounded-full bg-black/65 px-2.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                        {loc.city} • {loc.district}
                      </span>
                    </div>

                    <div className="px-2 pt-3.5">
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${badgeClass}`}
                      >
                        {t(`home.locationStatus.${loc.operationalStatus}`)}
                      </span>
                      <h3 className="mt-2 text-[15px] font-semibold leading-snug text-[#0F172A]">
                        {loc.venueName}
                      </h3>
                      <p className="mt-1 text-xs text-neutral-500 line-clamp-1">{loc.address}</p>
                      <p className="mt-2 text-[11.5px] leading-relaxed text-neutral-600 line-clamp-2">
                        {loc.parkingNote}
                      </p>
                    </div>
                  </div>

                  <div className="mt-4 flex items-center justify-between border-t border-neutral-100 px-2 pt-3 text-xs">
                    <span className="tabular-nums text-[11px] text-neutral-500">
                      {loc.openHours}
                    </span>
                    <button
                      type="button"
                      onClick={() => onBrowseVenueCourts(loc.venueName)}
                      className="font-bold text-[#16422C] hover:underline"
                    >
                      {t('home.locationsBookCta')}
                    </button>
                  </div>
                </ScrollReveal>
              );
            })}
          </div>

          <ScrollReveal className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            <div className="relative overflow-hidden flex flex-col justify-between rounded-[24px] sm:rounded-[30px] bg-[#0B2217] p-7 sm:p-9 text-white shadow-[0_24px_60px_rgba(11,34,23,0.2)] lg:col-span-7">
              <AmbientVideoLayer
                posterSrc="/videos/poster-community-live.jpg"
                alt={t('home.finalePlayerAlt')}
                webmSrc="/videos/showcase-community.webm?v=2"
                mp4Src="/videos/showcase-community.mp4?v=2"
                videoOpacityClass="opacity-50"
              />
              <div className="absolute inset-0 bg-gradient-to-br from-[#0B2217]/95 via-[#123624]/82 to-[#16422C]/75" />
              <div className="relative z-10 space-y-3">
                <span className="inline-block rounded-full bg-[#E7F7D4] px-3 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[#0B2217]">
                  {t('home.finalePlayerBadge')}
                </span>
                <h3 className="text-2xl sm:text-3xl font-semibold tracking-tight leading-snug">
                  {t('home.finalePlayerTitle')}
                </h3>
                <p className="max-w-xl text-xs sm:text-sm leading-relaxed text-white/80">
                  {t('home.finalePlayerDesc')}
                </p>
              </div>

              <div className="relative z-10 mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('courts')}
                  className="rounded-full bg-[#E7F7D4] px-6 py-3 text-xs sm:text-[13px] font-bold text-[#0B2217] transition-colors hover:bg-white"
                >
                  {t('home.finalePlayerBookCta')}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('rankings')}
                  className="rounded-full border border-white/30 bg-white/10 px-5 py-3 text-xs sm:text-[13px] font-semibold text-white transition-colors hover:bg-white/20"
                >
                  {t('home.finalePlayerRankingsCta')}
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('news')}
                  className="rounded-full border border-white/20 px-5 py-3 text-xs sm:text-[13px] font-semibold text-white/85 transition-colors hover:text-white"
                >
                  {t('home.finalePlayerNewsCta')}
                </button>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-[24px] sm:rounded-[30px] border border-neutral-200/90 bg-white p-7 sm:p-9 shadow-xs lg:col-span-5">
              <div className="space-y-3">
                <span className="inline-block rounded-full bg-[#E6F1F8] px-3 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[#0E4F7E]">
                  {t('home.finalePartnerBadge')}
                </span>
                <h3 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#0F172A]">
                  {t('home.finalePartnerTitle')}
                </h3>
                <p className="text-xs sm:text-sm leading-relaxed text-neutral-600">
                  {t('home.finalePartnerDesc')}
                </p>
              </div>

              <div className="mt-7 flex flex-wrap items-center gap-3">
                <ActionButton
                  variant="ink"
                  size="md"
                  arrow="up-right"
                  onClick={() => onNavigate('governance')}
                >
                  {t('home.finalePartnerCta')}
                </ActionButton>
              </div>
            </div>
          </ScrollReveal>
        </div>
      </section>
    </div>
  );
};
