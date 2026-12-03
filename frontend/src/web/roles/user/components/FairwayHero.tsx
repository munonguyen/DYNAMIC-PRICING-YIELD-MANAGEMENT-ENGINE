import React, { useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type {
  AppPageId,
  PriceQuote,
  SportTypeItem,
} from '@shared/types/marketplace';
import { formatVnd } from '@shared/api/marketplaceApi';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import { CircleArrowButton, PillSelect } from '@shared/components/ui/FairwayControls';

interface FairwayHeroProps {
  sports: SportTypeItem[];
  totalOpenCourts?: number;
  onNavigate: (page: AppPageId) => void;
  onBrowseSportPage: (sportCode: string) => void;
  onQuickSearch?: (sportCode: string, city: string) => void;
  activeQuote: PriceQuote | null;
}

interface VideoSportChapter {
  sportCode: string;
  labelKey: string;
  thumb: string;
  priceHint: number;
  startSec: number;
  endSec: number;
}

const VIDEO_CHAPTERS: VideoSportChapter[] = [
  {
    sportCode: 'TENNIS',
    labelKey: 'hero.chapterTennis',
    thumb: '/images/sport-tennis-sunny.jpg',
    priceHint: 193_000,
    startSec: 0,
    endSec: 4.0,
  },
  {
    sportCode: 'FOOTBALL',
    labelKey: 'hero.chapterFootball',
    thumb: '/images/sport-football-pitch.jpg',
    priceHint: 450_000,
    startSec: 4.0,
    endSec: 8.5,
  },
  {
    sportCode: 'BASKETBALL',
    labelKey: 'hero.chapterBasketball',
    thumb: '/images/sport-basketball-ocean.jpg',
    priceHint: 350_000,
    startSec: 8.5,
    endSec: 12.25,
  },
  {
    sportCode: 'PICKLEBALL',
    labelKey: 'hero.chapterMulti',
    thumb: '/images/sport-complex-aerial.jpg',
    priceHint: 200_000,
    startSec: 12.25,
    endSec: 16.0,
  },
];

const BottomLeftCutoutFillet: React.FC<{ className: string }> = ({ className }) => (
  <svg
    width="26"
    height="26"
    viewBox="0 0 26 26"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    shapeRendering="geometricPrecision"
    className={`pointer-events-none absolute z-30 ${className}`}
    aria-hidden="true"
  >
    <path d="M0 0V26H26C11.6406 26 0 14.3594 0 0Z" fill="#FFFFFF" />
  </svg>
);

function shouldSkipAutoVideo(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as unknown as {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === 'slow-2g' || conn.effectiveType === '2g';
}

export const FairwayHero: React.FC<FairwayHeroProps> = ({
  sports,
  totalOpenCourts = 48,
  onBrowseSportPage,
  onQuickSearch,
  activeQuote,
}) => {
  const { t, i18n } = useTranslation();
  const isEnglish = (i18n.resolvedLanguage || i18n.language || 'vi').toLowerCase().startsWith('en');
  const chapterLabels = [
    t('hero.chapterTennis'),
    t('hero.chapterFootball'),
    t('hero.chapterBasketball'),
    t('hero.chapterMulti'),
  ];
  const prefersReduced = useReducedMotion();
  const heroContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const [chapterIdx, setChapterIdx] = useState<number>(0);
  const [videoReady, setVideoReady] = useState<boolean>(false);
  const [enableVideoStream, setEnableVideoStream] = useState<boolean>(false);
  const [now, setNow] = useState(() => new Date());
  const [cardsCrystallized, setCardsCrystallized] = useState<boolean>(false);

  const [quickSport, setQuickSport] = useState<string>('ALL');
  const [quickCity, setQuickCity] = useState<string>('ALL');

  useEffect(() => {
    if (prefersReduced || shouldSkipAutoVideo()) {
      setEnableVideoStream(false);
      return;
    }
    const raf = window.requestAnimationFrame(() => setEnableVideoStream(true));
    return () => window.cancelAnimationFrame(raf);
  }, [prefersReduced]);

  useEffect(() => {
    const t = window.setTimeout(() => setCardsCrystallized(true), prefersReduced ? 0 : 540);
    const clockInterval = window.setInterval(() => setNow(new Date()), 30_000);
    return () => {
      window.clearTimeout(t);
      window.clearInterval(clockInterval);
    };
  }, [prefersReduced]);

  useEffect(() => {
    const video = videoRef.current;
    const container = heroContainerRef.current;
    if (!video || !container || !enableVideoStream) return;

    let inViewport = true;

    const syncPlayback = () => {
      if (!video) return;
      if (inViewport && !document.hidden) {
        video.play().catch(() => {});
      } else {
        video.pause();
      }
    };

    const io = new IntersectionObserver(
      (entries) => {
        inViewport = entries[0]?.isIntersecting ?? false;
        syncPlayback();
      },
      { threshold: 0.08 }
    );

    io.observe(container);
    document.addEventListener('visibilitychange', syncPlayback);
    syncPlayback();

    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', syncPlayback);
    };
  }, [enableVideoStream]);

  const handleTimeUpdate = () => {
    const v = videoRef.current;
    if (!v) return;
    const t = v.currentTime;
    const found = VIDEO_CHAPTERS.findIndex((c) => t >= c.startSec && t < c.endSec);
    if (found !== -1 && found !== chapterIdx) {
      setChapterIdx(found);
    }
  };

  const seekToChapter = (idx: number) => {
    setChapterIdx(idx);
    const v = videoRef.current;
    if (v && enableVideoStream) {
      v.currentTime = VIDEO_CHAPTERS[idx].startSec + 0.15;
      v.play().catch(() => {});
    }
  };

  const currentChapter = VIDEO_CHAPTERS[chapterIdx];
  const nextChapter = VIDEO_CHAPTERS[(chapterIdx + 1) % VIDEO_CHAPTERS.length];

  const timeString = now.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
  const dateString = now.toLocaleDateString(isEnglish ? 'en-US' : 'vi-VN', {
    weekday: 'long',
    day: '2-digit',
    month: 'short',
  });

  const liveDisplayPrice = activeQuote?.currentPrice ?? currentChapter.priceHint;

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (onQuickSearch) {
      onQuickSearch(quickSport, quickCity);
    } else {
      onBrowseSportPage(quickSport);
    }
  };

  return (
    <section
      id="hero"
      className="bg-white px-2.5 pb-2 pt-18 sm:px-4 sm:pb-4 sm:pt-22 lg:px-5 lg:pb-5"
    >
      <div
        ref={heroContainerRef}
        className="relative mx-auto min-h-[540px] sm:min-h-[640px] lg:h-[calc(100vh-104px)] lg:min-h-[660px] lg:max-h-[870px] w-full max-w-[1440px] overflow-hidden rounded-[24px] sm:rounded-[34px] bg-[#0B2A1E] ring-1 ring-black/5"
      >
        {/* =================================================================== */}
        {/* 1. NATIVE 1080P DUAL-CODEC VIDEO + EDITORIAL ATMOSPHERIC SCRIM      */}
        {/* =================================================================== */}
        <div className="absolute inset-0 z-0">
          <img
            src="/videos/hero-poster.jpg"
            alt={t('hero.posterAlt')}
            fetchPriority="high"
            decoding="async"
            className="h-full w-full object-cover object-center"
          />

          {enableVideoStream && (
            <video
              ref={videoRef}
              poster="/videos/hero-poster.jpg"
              muted
              playsInline
              autoPlay
              loop
              preload="metadata"
              onCanPlay={() => setVideoReady(true)}
              onTimeUpdate={handleTimeUpdate}
              className={`absolute inset-0 h-full w-full object-cover object-center transition-opacity duration-700 ${
                videoReady ? 'opacity-100' : 'opacity-0'
              }`}
            >
              <source src="/videos/hero-multisport.webm" type="video/webm" />
              <source src="/videos/hero-multisport.mp4" type="video/mp4" />
            </video>
          )}

          {/* Multi-layer architectural contrast scrims */}
          <div
            className="absolute inset-x-0 top-0 h-52 bg-gradient-to-b from-[#061811]/78 via-[#082117]/38 to-transparent"
            aria-hidden="true"
          />
          <div
            className="absolute inset-0 bg-gradient-to-r from-[#061811]/35 via-black/15 to-[#061811]/62"
            aria-hidden="true"
          />
          <div
            className="absolute inset-x-0 bottom-0 h-56 bg-gradient-to-t from-[#05130D]/80 via-[#05130D]/28 to-transparent"
            aria-hidden="true"
          />
        </div>

        {/* =================================================================== */}
        {/* 2. HERO EDITORIAL STAGE + QUICK CONCIERGE + CORNER GLASS CARDS      */}
        {/* =================================================================== */}
        <div className="relative z-20 flex h-full flex-col justify-between gap-4 px-4 pb-4 pt-4 sm:gap-8 lg:gap-0 sm:px-10 sm:pb-8 sm:pt-9 lg:pt-10">
          {/* Top-Right Focal Content */}
          <div className="flex flex-col lg:items-end lg:pr-4">
            <div className="lg:w-[68%] xl:w-[63%]">
              {/* Live Telemetry + Video Chapter Switcher */}
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, delay: 0.1, ease: EXPO_EASE }}
                className="mb-3 flex flex-col items-start gap-2 sm:mb-4 sm:flex-row sm:flex-wrap sm:items-center"
              >
                <span className="inline-flex items-center gap-2 rounded-full border border-[#E7F7D4]/30 bg-[#0B2217]/75 px-3 py-1 text-[11px] font-semibold text-[#E7F7D4] backdrop-blur-md">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                  </span>
                  <span className="tabular-nums">{t('hero.openCourtsLive', { count: totalOpenCourts })}</span>
                </span>

                <div
                  role="tablist"
                  aria-label={t('hero.chapterTabAria')}
                  className="no-scrollbar flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-0.5 sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0"
                >
                  {VIDEO_CHAPTERS.map((c, idx) => {
                    const active = idx === chapterIdx;
                    const label = chapterLabels[idx] ?? t(c.labelKey);
                    return (
                      <button
                        key={c.sportCode}
                        role="tab"
                        aria-selected={active}
                        type="button"
                        onClick={() => seekToChapter(idx)}
                        className={`inline-flex min-h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full py-1 pl-1.5 pr-3 text-[11.5px] font-medium backdrop-blur-md sm:min-h-0 sm:gap-2 sm:py-1 sm:text-xs transition-all ${
                          active
                            ? 'bg-white text-[#0F172A] font-semibold shadow-sm'
                            : 'bg-white/14 text-white/90 border border-white/20 hover:bg-white/24'
                        }`}
                      >
                        <img
                          src={c.thumb}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          className="h-5 w-5 rounded-full object-cover"
                        />
                        <span className="text-left leading-none">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </motion.div>

              {/* Editorial Headline */}
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.72, delay: 0.18, ease: EXPO_EASE }}
                className="mt-2 sm:mt-5 select-none"
              >
                <div className="mb-1.5 flex items-center gap-2.5 sm:mb-2.5 sm:gap-3">
                  <span className="h-[2px] w-6 rounded-full bg-[#E7F7D4] sm:w-8" aria-hidden="true" />
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#E7F7D4] sm:text-[11px] sm:tracking-[0.22em]">
                    {t('hero.eyebrow')}
                  </span>
                </div>

                <h1 className="text-[26px] sm:text-[46px] lg:text-[54px] xl:text-[60px] font-semibold tracking-[-0.03em] leading-[1.13] text-white drop-shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
                  <span className="block">{t('hero.headlineLine1')}</span>
                  <span className="block text-[#E7F7D4]">{t('hero.headlineLine2')}</span>
                </h1>

                <p className="mt-2.5 max-w-xl text-[13px] leading-relaxed text-white/84 sm:mt-3.5 sm:text-sm">
                  {t('hero.subheadline')}
                </p>
              </motion.div>

              {/* Executive Quick-Search Concierge Bar */}
              <motion.form
                initial={prefersReduced ? false : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.72, delay: 0.26, ease: EXPO_EASE }}
                onSubmit={handleQuickSubmit}
                className="mt-4 grid grid-cols-1 divide-y divide-neutral-200/80 rounded-[22px] sm:mt-6 sm:flex sm:divide-y-0 sm:gap-2 sm:rounded-full border border-white/25 bg-white/96 p-2 shadow-[0_24px_60px_rgba(0,0,0,0.3)] backdrop-blur-2xl sm:flex-row sm:items-center max-w-2xl"
              >
                <div className="min-w-0 flex-1 px-2.5 py-1 sm:border-r sm:border-neutral-200/80 sm:px-3.5 sm:py-1.5">
                  <label
                    htmlFor="hero-quick-sport"
                    className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400"
                  >
                    {t('hero.sportLabel')}
                  </label>
                  <PillSelect
                    id="hero-quick-sport"
                    className="[&>button]:min-h-10 sm:[&>button]:min-h-0"
                    variant="hero"
                    menuAlign="left"
                    ariaLabel={t('hero.sportAria')}
                    value={quickSport}
                    onChange={setQuickSport}
                    options={[
                      { value: 'ALL', label: t('hero.allSportsOption') },
                      ...sports.map((s) => ({ value: s.code, label: s.name })),
                    ]}
                  />
                </div>

                <div className="min-w-0 flex-1 px-2.5 py-1 sm:px-3.5 sm:py-1.5">
                  <label
                    htmlFor="hero-quick-city"
                    className="block text-[10px] font-bold uppercase tracking-wider text-neutral-400"
                  >
                    {t('hero.cityLabel')}
                  </label>
                  <PillSelect
                    id="hero-quick-city"
                    className="[&>button]:min-h-10 sm:[&>button]:min-h-0"
                    variant="hero"
                    menuAlign="right"
                    ariaLabel={t('hero.cityAria')}
                    value={quickCity}
                    onChange={setQuickCity}
                    options={[
                      { value: 'ALL', label: t('hero.cityAll') },
                      { value: 'H\u00e0 N\u1ed9i', label: t('hero.cityHn') },
                      { value: 'TP. H\u1ed3 Ch\u00ed Minh', label: t('hero.cityHcm') },
                      { value: '\u0110\u00e0 N\u1eb5ng', label: t('hero.cityDn') },
                    ]}
                  />
                </div>

                <button
                  type="submit"
                  className="mt-1.5 inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-[#16422C] sm:mt-0 px-6 py-3 text-xs sm:text-[13px] font-bold text-[#E7F7D4] shadow-sm transition-all hover:bg-[#0F172A] hover:text-white"
                >
                  <span>{t('hero.searchCta')}</span>
                  <span aria-hidden="true">→</span>
                </button>
              </motion.form>
            </div>
          </div>

          {/* Bottom Row: Sport Summary Card + Next Video Chapter Card */}
          <div className="flex flex-col gap-3 sm:gap-4 sm:flex-row sm:items-end sm:justify-between sm:pl-14 lg:pl-16">
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.72, delay: 0.32, ease: EXPO_EASE }}
              className={`w-full rounded-[22px] p-4 sm:w-[312px] sm:rounded-[24px] sm:p-5 ring-1 ring-black/5 shadow-[0_20px_50px_rgba(0,0,0,0.22)] transition-colors duration-700 ${
                cardsCrystallized
                  ? 'bg-white/96 backdrop-blur-xl text-[#111827]'
                  : 'bg-white/60 backdrop-blur-xl text-[#111827]/80'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex -space-x-2.5">
                  {VIDEO_CHAPTERS.map((sp, i) => {
                    const chLabel = chapterLabels[i] ?? t(sp.labelKey);
                    return (
                      <img
                        key={sp.sportCode}
                        src={sp.thumb}
                        alt={chLabel}
                        title={chLabel}
                        loading="lazy"
                        decoding="async"
                        className="h-9 w-9 rounded-full object-cover ring-2 ring-white"
                      />
                    );
                  })}
                  <span className="inline-flex h-9 px-2.5 items-center justify-center rounded-full bg-[#E7F7D4] tabular-nums text-[11px] font-bold text-[#204E18] ring-2 ring-white">
                    {t('hero.partnersBadge')}
                  </span>
                </div>
                <span className="rounded-full bg-[#F4F8F4] px-2.5 py-0.5 text-[10px] font-bold text-[#16422C]">
                  KYC 100%
                </span>
              </div>

              <div className="mt-4 flex items-end justify-between gap-3">
                <div>
                  <div className="text-[14.5px] font-bold tracking-tight text-[#0F172A]">
                    {t('hero.ecosystemTitle', { count: sports.length })}
                  </div>
                  <div className="mt-0.5 text-[11.5px] text-neutral-500">
                    {t('hero.ecosystemSub')}
                  </div>
                </div>

                <CircleArrowButton
                  onClick={() => onBrowseSportPage('ALL')}
                  aria-label={t('hero.browseMultiAria')}
                />
              </div>
            </motion.div>

            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.74, delay: 0.38, ease: EXPO_EASE }}
              className={`hidden sm:block sm:w-[328px] rounded-[26px] p-3.5 ring-1 ring-black/5 shadow-[0_22px_54px_rgba(0,0,0,0.26)] transition-colors duration-700 ${
                cardsCrystallized
                  ? 'bg-white/96 backdrop-blur-xl text-[#111827]'
                  : 'bg-white/55 backdrop-blur-xl text-[#111827]/80'
              }`}
            >
              <div className="relative h-20 w-full overflow-hidden rounded-2xl bg-neutral-200 sm:h-28 sm:rounded-[18px]">
                <img
                  src={nextChapter.thumb}
                  alt={chapterLabels[(chapterIdx + 1) % VIDEO_CHAPTERS.length] ?? t(nextChapter.labelKey)}
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-cover transition-transform duration-500 hover:scale-105"
                />
                <span className="absolute left-2.5 top-2.5 hidden rounded-full sm:inline-flex bg-black/65 px-2.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-xs">
                  {t('hero.nextPrefix')}: {chapterLabels[(chapterIdx + 1) % VIDEO_CHAPTERS.length] ?? t(nextChapter.labelKey)}
                </span>
                <span className="absolute right-2.5 top-2.5 hidden rounded-full sm:inline-flex bg-white/95 px-2.5 py-0.5 tabular-nums text-[11px] font-bold text-[#16422C] shadow-xs">
                  {formatVnd(liveDisplayPrice)}{t('hero.perSlot')}
                </span>
              </div>

              <div className="flex min-w-0 items-center justify-between gap-2 sm:mt-3 sm:items-end sm:gap-3 sm:px-1 sm:pb-0.5">
                <div>
                  <div className="text-[14px] font-bold leading-snug text-[#0F172A]">
                    {t('hero.exploreChapter', {
                      label: (chapterLabels[(chapterIdx + 1) % VIDEO_CHAPTERS.length] ?? t(nextChapter.labelKey)).toLowerCase(),
                    })}
                  </div>
                  <div className="mt-0.5 text-[11px] text-neutral-500">
                    {t('hero.chapterHint')}
                  </div>
                </div>

                <CircleArrowButton
                  onClick={() => seekToChapter((chapterIdx + 1) % VIDEO_CHAPTERS.length)}
                  aria-label={t('hero.seekChapterAria', {
                    label: chapterLabels[(chapterIdx + 1) % VIDEO_CHAPTERS.length] ?? t(nextChapter.labelKey),
                  })}
                />
              </div>
            </motion.div>
          </div>
        </div>

        {/* 3. BOTTOM-LEFT VERTICAL WHITE CLOCK & DATE CUTOUT TAB */}
        <div className="hidden sm:flex absolute -bottom-px -left-px z-30 h-[256px] lg:h-[286px] w-[55px] lg:w-[63px] flex-col items-center justify-center rounded-tr-[26px] lg:rounded-tr-[30px] bg-white">
          <BottomLeftCutoutFillet className="left-0 -top-[25px]" />
          <BottomLeftCutoutFillet className="-right-[25px] bottom-0" />

          <div className="vertical-fairway-clock flex items-center gap-3.5 select-none">
            <span className="tabular-nums text-[16px] lg:text-[18px] font-medium tracking-tight text-[#111827]">
              {timeString}
            </span>
            <span className="text-[11.5px] lg:text-[12.5px] font-normal text-neutral-400 capitalize">
              {dateString}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
};
