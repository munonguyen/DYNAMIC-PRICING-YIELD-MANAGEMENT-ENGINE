import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowUpRight,
  Award,
  CheckCircle2,
  Crown,
  Gift,
  Medal,
  Pause,
  Play,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Trophy,
} from 'lucide-react';

const TROPHY_IMAGE = '/images/rankings/trophy-showcase.jpg';

interface SeasonRewardsRailProps {
  activePeriodLabel: string;
  onBrowseCourts?: () => void;
}

/** Left Sticky Rail: Championship Season Rewards, Prize Ladder & Fair-Play Rules. */
export function SeasonRewardsRail({
  activePeriodLabel,
  onBrowseCourts,
}: SeasonRewardsRailProps) {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();

  const rewardTiers = [
    {
      rank: '#1',
      title: t('userExtra.rankings.rewards.rank1Title'),
      desc: t('userExtra.rankings.rewards.rank1Desc'),
      icon: Crown,
      cardClass:
        'border-[#FCD34D] bg-gradient-to-br from-[#FFFDF4] via-[#FEF9E3] to-[#FEF3C7]/75 shadow-[0_6px_18px_rgba(245,158,11,0.12)]',
      badgeClass: 'bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-white shadow-xs',
      titleClass: 'text-[#78350F]',
    },
    {
      rank: '#2',
      title: t('userExtra.rankings.rewards.rank2Title'),
      desc: t('userExtra.rankings.rewards.rank2Desc'),
      icon: Medal,
      cardClass: 'border-[#CBD5E1] bg-gradient-to-br from-white to-[#F1F5F9]/80',
      badgeClass: 'bg-gradient-to-b from-[#94A3B8] to-[#475569] text-white',
      titleClass: 'text-[#1E293B]',
    },
    {
      rank: '#3',
      title: t('userExtra.rankings.rewards.rank3Title'),
      desc: t('userExtra.rankings.rewards.rank3Desc'),
      icon: Award,
      cardClass: 'border-[#FDBA74] bg-gradient-to-br from-white to-[#FFF7ED]/85',
      badgeClass: 'bg-gradient-to-b from-[#FB923C] to-[#C2410C] text-white',
      titleClass: 'text-[#7C2D12]',
    },
    {
      rank: 'TOP 10',
      title: t('userExtra.rankings.rewards.top10Title'),
      desc: t('userExtra.rankings.rewards.top10Desc'),
      icon: Gift,
      cardClass: 'border-[#D5E4D8] bg-[#F7FBF8]',
      badgeClass: 'bg-[#16422C] text-[#E7F7D4]',
      titleClass: 'text-[#16422C]',
    },
  ];

  return (
    <motion.aside
      aria-label={t('userExtra.rankings.rewards.eyebrow')}
      initial={prefersReduced ? false : { opacity: 0, x: -16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-4 xl:sticky xl:top-28"
    >
      {/* Sculpted Trophy Showcase Card */}
      <div className="overflow-hidden rounded-[26px] border border-[#D4E3D7] bg-white shadow-[0_14px_34px_rgba(15,36,26,0.06)]">
        <div className="relative h-44 w-full overflow-hidden bg-[#0B1F15]">
          <img
            src={TROPHY_IMAGE}
            alt={t('userExtra.rankings.rewards.title')}
            className="h-full w-full object-cover object-center"
          />
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-t from-[#081A11] via-[#0B2418]/35 to-transparent"
          />
          <div className="absolute left-3.5 top-3 inline-flex items-center gap-1.5 rounded-full border border-[#FDE68A]/40 bg-black/45 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#FDE68A] backdrop-blur-sm">
            <Trophy size={11} aria-hidden="true" />
            <span>{t('userExtra.rankings.rewards.eyebrow')}</span>
          </div>
          <div className="absolute inset-x-3.5 bottom-3 text-white">
            <p className="text-[10.5px] font-semibold uppercase tracking-wider text-[#BFE5CB]">
              {activePeriodLabel}
            </p>
            <h2 className="text-base font-extrabold leading-tight tracking-tight text-white">
              {t('userExtra.rankings.rewards.title')}
            </h2>
          </div>
        </div>

        {/* Reward Tiers Stack */}
        <div className="space-y-2.5 p-3.5">
          <p className="px-0.5 text-[11.5px] leading-relaxed text-[#5B7065]">
            {t('userExtra.rankings.rewards.subtitle')}
          </p>

          {rewardTiers.map((tier, idx) => {
            const Icon = tier.icon;
            return (
              <motion.div
                key={tier.rank}
                initial={prefersReduced ? false : { opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.08 + idx * 0.06 }}
                className={`rounded-2xl border p-3 transition-shadow hover:shadow-xs ${tier.cardClass}`}
              >
                <div className="flex items-start gap-2.5">
                  <span
                    className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${tier.badgeClass}`}
                  >
                    <Icon size={15} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className={`text-xs font-extrabold ${tier.titleClass}`}>
                        {tier.title}
                      </span>
                      <span className="shrink-0 rounded-md bg-white/85 px-1.5 py-0.5 text-[9.5px] font-black tabular-nums text-[#334155] ring-1 ring-black/5">
                        {tier.rank}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-snug text-[#475569]">
                      {tier.desc}
                    </p>
                  </div>
                </div>
              </motion.div>
            );
          })}

          {/* Fair-Play Verification Box */}
          <div className="rounded-2xl border border-[#DDE9E0] bg-[#F4F9F5] p-3">
            <div className="flex items-center gap-1.5 text-[11.5px] font-extrabold text-[#16422C]">
              <ShieldCheck size={14} aria-hidden="true" />
              <span>{t('userExtra.rankings.rewards.ruleTitle')}</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-[#4E685A]">
              {t('userExtra.rankings.rewards.ruleDesc')}
            </p>
          </div>

          {onBrowseCourts && (
            <button
              type="button"
              onClick={onBrowseCourts}
              className="inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#16422C] px-4 py-2.5 text-xs font-extrabold text-[#E7F7D4] shadow-xs transition-colors hover:bg-[#0E2B1D]"
            >
              <Sparkles size={13} aria-hidden="true" />
              <span>{t('userExtra.rankings.rewards.cta')}</span>
            </button>
          )}
        </div>
      </div>
    </motion.aside>
  );
}

/* ============================================================================
 * Right Sticky Rail: Vertical 9:16 Sports Video Poster with Multi-Reel Controls
 * ============================================================================ */
interface VerticalVideoPosterRailProps {
  leaderName?: string | null;
  leaderCheckIns?: number;
  totalCheckIns: number;
  onBrowseCourts?: () => void;
}

interface PosterReel {
  id: string;
  tagKey: string;
  titleKey: string;
  subKey: string;
  poster: string;
  videoMp4: string;
  videoWebm: string;
}

const POSTER_REELS: readonly PosterReel[] = [
  {
    id: 'pickleball',
    tagKey: 'userExtra.rankings.poster.reel1Tag',
    titleKey: 'userExtra.rankings.poster.reel1Title',
    subKey: 'userExtra.rankings.poster.reel1Sub',
    poster: '/images/rankings/venue-outdoor-court.jpg',
    videoMp4: '/videos/showcase-pickleball.mp4',
    videoWebm: '/videos/showcase-pickleball.webm',
  },
  {
    id: 'badminton',
    tagKey: 'userExtra.rankings.poster.reel2Tag',
    titleKey: 'userExtra.rankings.poster.reel2Title',
    subKey: 'userExtra.rankings.poster.reel2Sub',
    poster: '/images/rankings/venue-indoor-court.jpg',
    videoMp4: '/videos/showcase-badminton.mp4',
    videoWebm: '/videos/showcase-badminton.webm',
  },
  {
    id: 'multisport',
    tagKey: 'userExtra.rankings.poster.reel3Tag',
    titleKey: 'userExtra.rankings.poster.reel3Title',
    subKey: 'userExtra.rankings.poster.reel3Sub',
    poster: '/images/rankings/hero-stadium-bg.jpg',
    videoMp4: '/videos/hero-multisport.mp4',
    videoWebm: '/videos/hero-multisport.webm',
  },
] as const;

export function VerticalVideoPosterRail({
  leaderName,
  leaderCheckIns,
  totalCheckIns,
  onBrowseCourts,
}: VerticalVideoPosterRailProps) {
  const { t, i18n } = useTranslation();
  const prefersReduced = useReducedMotion();
  const locale = i18n.resolvedLanguage?.toLowerCase().startsWith('en') ? 'en-US' : 'vi-VN';
  const numbers = new Intl.NumberFormat(locale);

  const [reelIndex, setReelIndex] = useState(0);
  const [playing, setPlaying] = useState(!prefersReduced);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  const currentReel = POSTER_REELS[reelIndex];

  // Auto-advance reel every 9s while playing (respecting prefers-reduced-motion)
  useEffect(() => {
    if (!playing || prefersReduced) return;
    const timer = window.setInterval(() => {
      setReelIndex((idx) => (idx + 1) % POSTER_REELS.length);
    }, 9_000);
    return () => window.clearInterval(timer);
  }, [playing, prefersReduced]);

  // Sync HTML5 video play/pause cleanly
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (playing && !prefersReduced) {
      void video.play().catch(() => {
        // Fallback smoothly to poster image if browser blocks autoplay
      });
    } else {
      video.pause();
    }
  }, [playing, prefersReduced, reelIndex]);

  const togglePlayback = () => setPlaying((p) => !p);
  const nextReel = () => setReelIndex((idx) => (idx + 1) % POSTER_REELS.length);

  return (
    <motion.aside
      aria-label={t('userExtra.rankings.poster.liveTag')}
      initial={prefersReduced ? false : { opacity: 0, x: 16 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: 0.48, ease: [0.16, 1, 0.3, 1] }}
      className="space-y-3.5 xl:sticky xl:top-28"
    >
      {/* 9:16 Vertical Cinema Video Poster */}
      <div className="group relative aspect-[9/16] w-full overflow-hidden rounded-[28px] border border-[#1B4A32]/35 bg-[#081A11] shadow-[0_24px_54px_rgba(11,36,24,0.28)]">
        {/* Background Poster & Real Looping Sports Video */}
        <AnimatePresence mode="wait">
          <motion.div
            key={currentReel.id}
            initial={prefersReduced ? false : { opacity: 0.25, scale: 1.05 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={prefersReduced ? undefined : { opacity: 0.25 }}
            transition={{ duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0"
          >
            <img
              src={currentReel.poster}
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover object-center"
            />
            {!prefersReduced && (
              <video
                ref={videoRef}
                key={currentReel.videoMp4}
                autoPlay={playing}
                muted
                loop
                playsInline
                poster={currentReel.poster}
                className="absolute inset-0 h-full w-full object-cover object-center opacity-90"
              >
                <source src={currentReel.videoWebm} type="video/webm" />
                <source src={currentReel.videoMp4} type="video/mp4" />
              </video>
            )}
          </motion.div>
        </AnimatePresence>

        {/* Cinematic Dark Emerald Top & Bottom Vignettes */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#07180F]/85 via-transparent via-45% to-[#07180F]/95"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 top-1/3 h-36 w-36 rounded-full bg-[#FBBF24]/18 blur-3xl"
        />

        {/* Top Story Progress Bars + Broadcast Controls */}
        <div className="relative z-10 flex flex-col gap-2.5 p-3.5">
          <div className="grid grid-cols-3 gap-1.5">
            {POSTER_REELS.map((reel, idx) => {
              const isPast = idx < reelIndex;
              const isCurrent = idx === reelIndex;
              return (
                <button
                  key={reel.id}
                  type="button"
                  aria-label={t(reel.tagKey)}
                  onClick={() => setReelIndex(idx)}
                  className="h-1.5 w-full cursor-pointer overflow-hidden rounded-full bg-white/25"
                >
                  <span
                    className={`block h-full rounded-full ${
                      isPast
                        ? 'w-full bg-[#E7F7D4]'
                        : isCurrent
                          ? 'w-full bg-gradient-to-r from-[#FDE047] to-[#E7F7D4]'
                          : 'w-0'
                    }`}
                  />
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/45 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-[#E7F7D4] backdrop-blur-md">
              <span className="h-1.5 w-1.5 rounded-full bg-[#4ADE80] animate-pulse motion-reduce:animate-none" />
              <span>{t('userExtra.rankings.poster.liveTag')}</span>
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={togglePlayback}
                aria-label={
                  playing
                    ? t('userExtra.rankings.poster.pauseAria')
                    : t('userExtra.rankings.poster.playAria')
                }
                className="grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-white/25"
              >
                {playing ? (
                  <Pause size={13} aria-hidden="true" />
                ) : (
                  <Play size={13} aria-hidden="true" className="translate-x-[0.5px]" />
                )}
              </button>
              <button
                type="button"
                onClick={nextReel}
                aria-label={t('userExtra.rankings.poster.nextAria')}
                className="grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-white/20 bg-black/45 text-white backdrop-blur-md transition-colors hover:bg-white/25"
              >
                <SkipForward size={13} aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Editorial Poster Typography & Live Leader Ticker */}
        <div className="absolute inset-x-0 bottom-0 z-10 p-4 text-white">
          <span className="inline-flex items-center gap-1 rounded-full border border-[#FDE68A]/40 bg-[#F59E0B]/25 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#FEF08A] backdrop-blur-sm">
            <Sparkles size={10} aria-hidden="true" />
            <span>{t(currentReel.tagKey)}</span>
          </span>

          <h3 className="mt-2.5 text-lg font-black leading-snug tracking-tight text-white drop-shadow-xs">
            {t(currentReel.titleKey)}
          </h3>
          <p className="mt-1 text-xs leading-relaxed text-[#D8EDE0]">
            {t(currentReel.subKey)}
          </p>

          {/* Live Leader Mini Ticker inside Poster */}
          <div className="mt-3.5 rounded-2xl border border-white/15 bg-black/45 p-2.5 backdrop-blur-md">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1 font-semibold text-[#BFE5CB]">
                <CheckCircle2 size={12} className="text-[#4ADE80]" aria-hidden="true" />
                {t('userExtra.rankings.poster.leadingNow')}
              </span>
              <span className="font-extrabold tabular-nums text-[#FDE68A]">
                {numbers.format(leaderCheckIns ?? totalCheckIns)} check-in
              </span>
            </div>
            {leaderName && (
              <p className="mt-0.5 truncate text-xs font-extrabold text-white">
                #1 · {leaderName}
              </p>
            )}
          </div>

          {onBrowseCourts && (
            <button
              type="button"
              onClick={onBrowseCourts}
              className="mt-3 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-1.5 rounded-full bg-gradient-to-r from-[#E7F7D4] to-[#C6F1A4] px-4 py-2 text-xs font-extrabold text-[#0B2418] shadow-[0_8px_22px_rgba(0,0,0,0.28)] transition-colors hover:from-white hover:to-[#E7F7D4]"
            >
              <span>{t('userExtra.rankings.poster.cta')}</span>
              <ArrowUpRight size={14} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Compact 3-Reel Thumbnail Strip below the Vertical Video Poster */}
      <div className="rounded-2xl border border-[#DCE7DE] bg-white p-2.5 shadow-2xs">
        <p className="mb-2 px-1 text-[10.5px] font-bold uppercase tracking-wider text-[#5B7065]">
          {t('userExtra.rankings.poster.switchReelLabel')}
        </p>
        <div className="grid grid-cols-3 gap-2">
          {POSTER_REELS.map((reel, idx) => {
            const active = idx === reelIndex;
            return (
              <button
                key={reel.id}
                type="button"
                aria-pressed={active}
                onClick={() => setReelIndex(idx)}
                className={`group relative overflow-hidden rounded-xl border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[#16422C] ring-2 ring-[#16422C]/25'
                    : 'border-[#DCE7DE] opacity-80 hover:opacity-100'
                }`}
              >
                <div className="relative aspect-[3/4] w-full overflow-hidden bg-[#0E2B1D]">
                  <img
                    src={reel.poster}
                    alt={t(reel.tagKey)}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none"
                  />
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/15 to-transparent"
                  />
                  <span className="absolute inset-x-1 bottom-1 truncate text-center text-[10px] font-bold text-white">
                    {t(reel.tagKey)}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </motion.aside>
  );
}
