import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  Building2,
  CalendarCheck2,
  Clock3,
  Crown,
  Flame,
  Medal,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Star,
  Trophy,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type {
  AuthSession,
  CourtRatingSummaries,
  PublicRankings,
  RankingPeriod,
  RankingPlayer,
  RankingVenue,
} from '@shared/types/marketplace';
import { computeMaskedPlayerHandle } from '@shared/utils/rankingUtils';
import {
  AnimatedStatNumber,
  AthleteAvatar,
  ChallengerSilhouetteAvatar,
  PLAYER_TIERS,
  getPlayerTier,
  getVenueShowcaseImage,
  type PlayerTierKey,
} from '../components/RankingsAvatarArtwork';
import {
  SeasonRewardsRail,
  VerticalVideoPosterRail,
} from '../components/RankingsSideRails';

interface RankingsPageProps {
  session?: AuthSession | null;
  onBrowseVenueCourts: (venueName: string) => void;
  onBrowseCourts?: () => void;
  onOpenLogin?: () => void;
}

const PERIOD_KEYS: RankingPeriod[] = ['WEEK', 'MONTH', 'ALL_TIME'];
const HERO_STADIUM_IMAGE = '/images/rankings/hero-stadium-bg.jpg';

type RankedPlayer = RankingPlayer & { rank: number; isMe: boolean };
type RankedVenue = RankingVenue & {
  rank: number;
  rating: { count: number; value: number | null };
};

function venueRating(venue: RankingVenue, ratings: CourtRatingSummaries | null) {
  let count = 0;
  let score = 0;
  for (const groupId of venue.groupIds) {
    const rating = ratings?.[groupId];
    if (!rating || rating.totalCount <= 0 || !Number.isFinite(rating.avgRating)) continue;
    count += rating.totalCount;
    score += rating.avgRating * rating.totalCount;
  }
  return { count, value: count > 0 ? score / count : null };
}

function formatCheckInRate(checkIns: number, bookings: number): number {
  if (bookings <= 0) return checkIns > 0 ? 100 : 0;
  return Math.min(100, Math.round((checkIns / bookings) * 100));
}

function getRateBarColor(rate: number): string {
  if (rate >= 85) return 'bg-gradient-to-r from-[#16422C] to-[#1E6B43]';
  if (rate >= 60) return 'bg-gradient-to-r from-[#D97706] to-[#F59E0B]';
  return 'bg-[#64748B]';
}

function getRankBadgeStyle(rank: number): string {
  if (rank === 1) return 'border-[#FCD34D] bg-gradient-to-b from-[#FEF3C7] to-[#FDE68A]/80 text-[#92400E]';
  if (rank === 2) return 'border-[#CBD5E1] bg-gradient-to-b from-[#F8FAFC] to-[#E2E8F0] text-[#334155]';
  if (rank === 3) return 'border-[#FDBA74] bg-gradient-to-b from-[#FFF7ED] to-[#FED7AA]/85 text-[#9A3412]';
  return 'border-[#E2ECE3] bg-[#F5F8F5] text-[#3F5D4E]';
}

function getMedalStripeColor(rank: number): string {
  if (rank === 1) return 'bg-gradient-to-b from-[#FBBF24] to-[#D97706]';
  if (rank === 2) return 'bg-gradient-to-b from-[#94A3B8] to-[#64748B]';
  if (rank === 3) return 'bg-gradient-to-b from-[#FB923C] to-[#C2410C]';
  return '';
}

function TierIcon({ tierKey, size = 11 }: { tierKey: PlayerTierKey; size?: number }) {
  if (tierKey === 'legend') return <Crown size={size} aria-hidden="true" />;
  if (tierKey === 'pro') return <Flame size={size} aria-hidden="true" />;
  if (tierKey === 'rising') return <Zap size={size} aria-hidden="true" />;
  return <Shield size={size} aria-hidden="true" />;
}

function PodiumRankBadge({ rank }: { rank: 1 | 2 | 3 }) {
  const styles =
    rank === 1
      ? 'bg-gradient-to-b from-[#FBBF24] to-[#D97706] text-white border-white shadow-[0_4px_14px_rgba(217,119,6,0.42)]'
      : rank === 2
        ? 'bg-gradient-to-b from-[#94A3B8] to-[#475569] text-white border-white shadow-xs'
        : 'bg-gradient-to-b from-[#EA580C] to-[#C2410C] text-white border-white shadow-xs';
  return (
    <span
      className={`absolute -bottom-2.5 left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 rounded-full border-2 px-2.5 py-0.5 text-[11px] font-extrabold tabular-nums ${styles}`}
    >
      #{rank}
    </span>
  );
}

/** Visual Championship Leaderboard for ArenaPulse Web (/rankings) with arena photography, illustrated avatars, tiers & Framer Motion. */
export function RankingsPage({
  session,
  onBrowseVenueCourts,
  onBrowseCourts,
  onOpenLogin,
}: RankingsPageProps) {
  const { t, i18n } = useTranslation();
  const prefersReduced = useReducedMotion();
  const locale = i18n.resolvedLanguage?.toLowerCase().startsWith('en') ? 'en-US' : 'vi-VN';
  const numbers = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const dateFmt = useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'Asia/Ho_Chi_Minh' }),
    [locale]
  );
  const ratingNumber = useMemo(
    () => new Intl.NumberFormat(locale, { minimumFractionDigits: 1, maximumFractionDigits: 2 }),
    [locale]
  );
  const periods = useMemo(
    () => PERIOD_KEYS.map((key) => ({ key, label: t(`userExtra.rankings.periods.${key}`) })),
    [t]
  );

  const [period, setPeriod] = useState<RankingPeriod>('MONTH');
  const [tab, setTab] = useState<'PLAYERS' | 'VENUES'>('PLAYERS');
  const [search, setSearch] = useState('');
  const [snapshot, setSnapshot] = useState<PublicRankings | null>(null);
  const [ratings, setRatings] = useState<CourtRatingSummaries | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const userSelectedPeriod = useRef(false);
  const autoFallbackDone = useRef(false);

  const handleSelectPeriod = (nextPeriod: RankingPeriod) => {
    userSelectedPeriod.current = true;
    setPeriod(nextPeriod);
  };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    marketplaceApi
      .getPublicRankings(period, controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        const isEmpty = result.players.length === 0 && result.venues.length === 0;
        if (
          isEmpty &&
          period === 'MONTH' &&
          !userSelectedPeriod.current &&
          !autoFallbackDone.current
        ) {
          autoFallbackDone.current = true;
          setPeriod('ALL_TIME');
          return;
        }
        setSnapshot(result);
        setLoading(false);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setError(t('userExtra.rankings.loadError'));
        setLoading(false);
      });
    return () => controller.abort();
  }, [period, refresh, t]);

  useEffect(() => {
    const controller = new AbortController();
    marketplaceApi
      .getCourtRatingSummaries(controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setRatings(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRatings(null);
      });
    return () => controller.abort();
  }, [refresh]);

  const myMaskedHandle = useMemo(
    () => computeMaskedPlayerHandle(session?.userId, session?.username),
    [session?.userId, session?.username]
  );

  const rankedPlayers = useMemo<RankedPlayer[]>(
    () =>
      (snapshot?.players ?? []).map((player, index) => ({
        ...player,
        rank: index + 1,
        isMe: Boolean(myMaskedHandle && player.name === myMaskedHandle),
      })),
    [myMaskedHandle, snapshot?.players]
  );

  const rankedVenues = useMemo<RankedVenue[]>(
    () =>
      (snapshot?.venues ?? [])
        .map((venue) => ({ ...venue, rating: venueRating(venue, ratings) }))
        .sort(
          (a, b) =>
            b.checkIns - a.checkIns ||
            (b.rating.value ?? -1) - (a.rating.value ?? -1) ||
            b.bookings - a.bookings ||
            a.venueId.localeCompare(b.venueId)
        )
        .map((venue, index) => ({ ...venue, rank: index + 1 })),
    [ratings, snapshot?.venues]
  );

  const playerTab = tab === 'PLAYERS';
  const query = search.trim().toLocaleLowerCase(locale);
  const filteredPlayers = useMemo(
    () => rankedPlayers.filter((p) => p.name.toLocaleLowerCase(locale).includes(query)),
    [locale, query, rankedPlayers]
  );
  const filteredVenues = useMemo(
    () => rankedVenues.filter((v) => v.name.toLocaleLowerCase(locale).includes(query)),
    [locale, query, rankedVenues]
  );

  const activeSourceList = playerTab ? rankedPlayers : rankedVenues;
  const filteredCount = playerTab ? filteredPlayers.length : filteredVenues.length;
  const totalCheckIns = useMemo(
    () => activeSourceList.reduce((acc, item) => acc + item.checkIns, 0),
    [activeSourceList]
  );
  const totalHours = useMemo(() => {
    const mins = rankedPlayers.reduce((acc, p) => acc + p.minutes, 0);
    return Math.round(mins / 6) / 10;
  }, [rankedPlayers]);
  const totalVenueBookings = useMemo(
    () => rankedVenues.reduce((acc, v) => acc + v.bookings, 0),
    [rankedVenues]
  );

  const myPlayerEntry = useMemo(
    () => rankedPlayers.find((p) => p.isMe) ?? null,
    [rankedPlayers]
  );

  const highlightedTierKey: PlayerTierKey | null = useMemo(() => {
    if (myPlayerEntry) return getPlayerTier(myPlayerEntry.checkIns).key;
    if (rankedPlayers[0]) return getPlayerTier(rankedPlayers[0].checkIns).key;
    return null;
  }, [myPlayerEntry, rankedPlayers]);

  const myGapInfo = useMemo(() => {
    if (!myPlayerEntry) return null;
    if (myPlayerEntry.rank === 1) {
      return { isLeader: true as const, needed: 0, targetRank: 1 };
    }
    const ahead = rankedPlayers[myPlayerEntry.rank - 2];
    if (!ahead) return null;
    const needed = Math.max(1, ahead.checkIns - myPlayerEntry.checkIns + 1);
    return { isLeader: false as const, needed, targetRank: ahead.rank };
  }, [myPlayerEntry, rankedPlayers]);

  const top3Slots = useMemo(() => {
    const source = playerTab ? rankedPlayers : rankedVenues;
    if (source.length === 0) return [];
    const order: Array<{ rank: 1 | 2 | 3; item: RankedPlayer | RankedVenue | null }> = [
      { rank: 2, item: source[1] ?? null },
      { rank: 1, item: source[0] ?? null },
      { rank: 3, item: source[2] ?? null },
    ];
    return order;
  }, [playerTab, rankedPlayers, rankedVenues]);

  const activePeriodLabel = t(`userExtra.rankings.periods.${period}`);
  const searchPlaceholder = `${(playerTab
    ? t('userExtra.rankings.searchPlayerPlaceholder')
    : t('userExtra.rankings.searchVenuePlaceholder')
  ).replace(/[.…]+$/, '')}…`;

  const renderPodiumCard = (
    rank: 1 | 2 | 3,
    item: RankedPlayer | RankedVenue | null,
    mobileOrderClass: string
  ) => {
    const isFirst = rank === 1;
    const enterDelay = prefersReduced ? 0 : rank === 1 ? 0.2 : rank === 2 ? 0.06 : 0.13;

    const plinthConfig =
      rank === 1
        ? {
            height: 'h-10 sm:h-13',
            bg: 'bg-gradient-to-b from-[#FEF3C7] via-[#FDE68A]/85 to-[#FCD34D]/60 border-t-2 border-[#F59E0B]',
            numColor: 'text-[#92400E]',
          }
        : rank === 2
          ? {
              height: 'h-8 sm:h-10',
              bg: 'bg-gradient-to-b from-[#F1F5F9] to-[#E2E8F0]/90 border-t-2 border-[#94A3B8]',
              numColor: 'text-[#475569]',
            }
          : {
              height: 'h-7 sm:h-8',
              bg: 'bg-gradient-to-b from-[#FFEDD5] to-[#FED7AA]/85 border-t-2 border-[#D97706]',
              numColor: 'text-[#9A3412]',
            };

    if (!item) {
      const openRank = rank === 2 ? 2 : 3;
      return (
        <motion.div
          key={`open-${tab}-${period}-${rank}`}
          initial={prefersReduced ? false : { opacity: 0, y: 22 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, delay: enterDelay, ease: [0.16, 1, 0.3, 1] }}
          className={`group flex min-w-0 flex-col justify-between overflow-hidden rounded-[24px] border border-dashed border-[#C7D9CB] bg-gradient-to-b from-white/95 to-[#F4F8F5]/90 text-center transition-colors hover:border-[#16422C]/45 ${mobileOrderClass}`}
        >
          <div className="flex flex-1 flex-col items-center justify-center px-3 py-5 sm:px-4 sm:py-6">
            <div className="relative">
              <ChallengerSilhouetteAvatar rank={openRank} />
              <PodiumRankBadge rank={openRank} />
            </div>

            <p className="mt-4 text-xs font-extrabold text-[#334155] sm:text-sm">
              {t('userExtra.rankings.awaitingRankSlot', { rank })}
            </p>
            <p className="mt-1 line-clamp-2 max-w-[190px] text-[11px] leading-snug text-[#64748B]">
              {t('userExtra.rankings.openChallengerHint')}
            </p>

            {onBrowseCourts && (
              <button
                type="button"
                onClick={onBrowseCourts}
                className="mt-3 inline-flex min-h-9 items-center gap-1 rounded-full border border-[#C6DBC9] bg-white px-3.5 py-1.5 text-[11px] font-bold text-[#16422C] shadow-xs transition-colors hover:bg-[#16422C] hover:text-white"
              >
                <Sparkles size={11} aria-hidden="true" />
                <span>{t('userExtra.rankings.claimSpotCta')}</span>
              </button>
            )}
          </div>
          <div
            aria-hidden="true"
            className={`flex items-center justify-center text-xs font-black tabular-nums opacity-70 ${plinthConfig.height} ${plinthConfig.bg} ${plinthConfig.numColor}`}
          >
            #{rank}
          </div>
        </motion.div>
      );
    }

    const isVenue = !playerTab;
    const venueItem = isVenue ? (item as RankedVenue) : null;
    const playerItem = !isVenue ? (item as RankedPlayer) : null;
    const rate = formatCheckInRate(item.checkIns, item.bookings);
    const tier = playerItem ? getPlayerTier(playerItem.checkIns) : null;
    const avgHoursPerCheckIn =
      playerItem && playerItem.checkIns > 0
        ? Math.round((playerItem.minutes / playerItem.checkIns / 60) * 10) / 10
        : null;

    const ringClass = isFirst
      ? 'ring-4 ring-[#F59E0B] shadow-[0_14px_30px_rgba(245,158,11,0.32)]'
      : rank === 2
        ? 'ring-3 ring-[#94A3B8] shadow-[0_10px_22px_rgba(100,116,139,0.2)]'
        : 'ring-3 ring-[#D97706] shadow-[0_10px_22px_rgba(217,119,6,0.2)]';

    const cardBorderBg = isFirst
      ? 'border-[#FCD34D] bg-gradient-to-b from-[#FFFDF5] via-[#FFFBEB] to-[#FEF6D6] shadow-[0_20px_44px_rgba(245,158,11,0.16)]'
      : 'border-[#D7E6DA] bg-white shadow-[0_8px_22px_rgba(15,23,42,0.05)]';

    const venueCover = venueItem ? getVenueShowcaseImage(venueItem.venueId || venueItem.name) : null;

    const innerContent = (
      <>
        {/* Venue Photo Header Banner when on Venues tab */}
        {venueItem && venueCover && (
          <div className="relative h-24 w-full overflow-hidden sm:h-28">
            <img
              src={venueCover}
              alt={venueItem.name}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-black/60 via-black/15 to-transparent"
            />
            {isFirst && (
              <span className="absolute left-3 top-2.5 inline-flex items-center gap-1 rounded-full border border-[#FDE68A]/60 bg-[#0F2C1E]/85 px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#FDE68A] backdrop-blur-xs">
                <Crown size={11} aria-hidden="true" />
                <span>{t('userExtra.rankings.leadingCrownLabel')}</span>
              </span>
            )}
            <span
              className={`absolute right-3 top-2.5 inline-flex items-center rounded-full border border-white/80 px-2.5 py-0.5 text-[11px] font-black tabular-nums shadow-sm ${
                rank === 1
                  ? 'bg-[#F59E0B] text-white'
                  : rank === 2
                    ? 'bg-[#475569] text-white'
                    : 'bg-[#C2410C] text-white'
              }`}
            >
              #{rank}
            </span>
          </div>
        )}

        <div
          className={`relative flex flex-1 flex-col items-center px-3 text-center sm:px-4 ${
            venueItem
              ? 'pb-4 pt-3.5'
              : isFirst
                ? 'pb-4 pt-5 sm:pt-6'
                : 'pb-3.5 pt-4 sm:pt-5'
          }`}
        >
          {/* Floating Gold Crown + Athlete Avatar on Players tab */}
          {!venueItem && (
            <>
              {isFirst && (
                <motion.span
                  animate={prefersReduced ? undefined : { y: [0, -3, 0] }}
                  transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                  className="mb-2.5 inline-flex items-center gap-1 rounded-full border border-[#FDE68A] bg-gradient-to-r from-[#FEF3C7] to-[#FDE68A]/75 px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#92400E] shadow-xs"
                >
                  <Crown size={11} aria-hidden="true" />
                  <span>{t('userExtra.rankings.leadingCrownLabel')}</span>
                </motion.span>
              )}

              <div className="relative">
                <div className={`rounded-full p-0.5 ${ringClass}`}>
                  <AthleteAvatar
                    seed={item.name}
                    sizeClass={
                      isFirst
                        ? 'h-17 w-17 sm:h-20 sm:w-20'
                        : 'h-14 w-14 sm:h-16 sm:w-16'
                    }
                  />
                </div>
                <PodiumRankBadge rank={rank} />
              </div>
            </>
          )}

          <p
            className={`line-clamp-2 min-h-[2.4em] w-full break-words text-sm font-extrabold leading-snug text-[#0F172A] sm:text-[15px] ${
              venueItem ? 'mt-0.5' : 'mt-4'
            }`}
          >
            {item.name}
          </p>

          {/* Competitive Tier Pill for Players */}
          {tier && (
            <span
              className={`mt-1.5 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${tier.badgeClass}`}
            >
              <TierIcon tierKey={tier.key} size={10} />
              <span>{t(`userExtra.rankings.tiers.${tier.key}`)}</span>
            </span>
          )}

          <div className="mt-2.5 inline-flex items-center gap-1.5 rounded-full bg-[#16422C]/9 px-3 py-1 text-xs font-extrabold tabular-nums text-[#16422C]">
            <CalendarCheck2 size={12} aria-hidden="true" />
            <span>
              {t('userExtra.rankings.checkInsShort', {
                count: numbers.format(item.checkIns),
              })}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-[11px] font-medium tabular-nums text-[#5B7065]">
            {playerItem ? (
              <>
                <span className="inline-flex items-center gap-1">
                  <Clock3 size={11} aria-hidden="true" />
                  {t('userExtra.rankings.hoursUnit', {
                    value: numbers.format(Math.round(playerItem.minutes / 6) / 10),
                  })}
                </span>
                {avgHoursPerCheckIn != null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {t('userExtra.rankings.avgSessionUnit', {
                        value: numbers.format(avgHoursPerCheckIn),
                      })}
                    </span>
                  </>
                )}
              </>
            ) : venueItem?.rating.value != null ? (
              <span className="inline-flex items-center gap-1 font-semibold text-[#B45309]">
                <Star size={11} className="fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
                {ratingNumber.format(venueItem.rating.value)} ({numbers.format(venueItem.rating.count)})
              </span>
            ) : (
              <span>
                {t('userExtra.rankings.bookingsShort', {
                  count: numbers.format(item.bookings),
                })}
              </span>
            )}
          </div>

          {/* Mini Check-in Consistency Pill */}
          <div className="mt-2.5 w-full max-w-[160px]">
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E6EFE8]">
              <motion.div
                initial={prefersReduced ? false : { scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.65, delay: enterDelay + 0.15, ease: [0.16, 1, 0.3, 1] }}
                style={{ width: `${rate}%`, transformOrigin: 'left center' }}
                className={`h-full rounded-full ${getRateBarColor(rate)}`}
              />
            </div>
            <p className="mt-1 text-[10px] font-semibold tabular-nums text-[#4E695B]">
              {t('userExtra.rankings.checkInRate', { rate })}
            </p>
          </div>
        </div>

        {/* Stepped Metallic Pedestal Plinth */}
        <div
          aria-hidden="true"
          className={`flex items-center justify-center gap-1 text-sm font-black tracking-tight tabular-nums ${plinthConfig.height} ${plinthConfig.bg} ${plinthConfig.numColor}`}
        >
          {isFirst && <Trophy size={14} aria-hidden="true" />}
          <span>#{rank}</span>
        </div>
      </>
    );

    if (venueItem) {
      return (
        <motion.button
          key={`${tab}-${period}-${venueItem.venueId}`}
          type="button"
          onClick={() => onBrowseVenueCourts(venueItem.name)}
          initial={prefersReduced ? false : { opacity: 0, y: 28, scale: isFirst ? 0.96 : 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={
            prefersReduced
              ? { duration: 0 }
              : { type: 'spring', stiffness: 230, damping: 24, delay: enterDelay }
          }
          className={`group flex min-w-0 flex-col justify-between overflow-hidden rounded-[24px] border text-center transition-transform transition-shadow transition-colors duration-200 hover:-translate-y-1 hover:border-[#16422C]/45 hover:shadow-lg motion-reduce:transition-none motion-reduce:hover:translate-y-0 ${cardBorderBg} ${mobileOrderClass}`}
        >
          {innerContent}
        </motion.button>
      );
    }

    return (
      <motion.div
        key={`${tab}-${period}-${rank}-${item.name}`}
        initial={prefersReduced ? false : { opacity: 0, y: 28, scale: isFirst ? 0.96 : 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={
          prefersReduced
            ? { duration: 0 }
            : { type: 'spring', stiffness: 230, damping: 24, delay: enterDelay }
        }
        className={`flex min-w-0 flex-col justify-between overflow-hidden rounded-[24px] border text-center ${cardBorderBg} ${mobileOrderClass}`}
      >
        {innerContent}
      </motion.div>
    );
  };

  const activeLeader = playerTab ? rankedPlayers[0] : rankedVenues[0];

  return (
    <div className="mx-auto min-h-[70vh] w-full max-w-[1480px] px-4 pb-28 pt-28 sm:px-6 sm:pt-32 md:pb-20">
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[272px_minmax(0,1fr)_278px] xl:items-start">
        {/* LEFT RAIL: Championship Season Rewards & Trophy Showcase */}
        <div className="order-2 xl:order-1">
          <SeasonRewardsRail
            activePeriodLabel={activePeriodLabel}
            onBrowseCourts={onBrowseCourts}
          />
        </div>

        {/* CENTER STAGE: Hero, Podium, Personal Telemetry, Season Tiers & Leaderboard */}
        <div className="order-1 min-w-0 xl:order-2">
          {/* 1. Photographic Stadium Emerald Hero + Sliding Period Controls + Count-up Glass KPIs */}
      <motion.header
        initial={prefersReduced ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
        className="relative overflow-hidden rounded-[32px] bg-[#0B2418] px-5 py-6 text-white shadow-[0_24px_54px_rgba(11,36,24,0.28)] sm:px-8 sm:py-9"
      >
        {/* Full-bleed Arena Stadium Photography */}
        <img
          src={HERO_STADIUM_IMAGE}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-50"
        />
        {/* Lush Directional Emerald Vignette for Effortless Readability */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#071A11]/92 via-[#0F3120]/76 to-[#14422C]/72"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#071A11]/80 via-transparent to-[#071A11]/45"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-52 w-52 rounded-full bg-[#FBBF24]/18 blur-3xl"
        />

        <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1.22fr)_minmax(0,0.98fr)] lg:items-center">
          {/* Left: Championship Title & Sliding Period Switcher */}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-black/30 px-3 py-1 text-[11px] font-semibold tracking-wide text-[#D6F5B8] backdrop-blur-sm">
                <span className="relative flex h-2 w-2" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#86EFAC] opacity-75 motion-reduce:animate-none" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[#4ADE80]" />
                </span>
                <Trophy size={12} className="text-[#FBBF24]" aria-hidden="true" />
                <span>{t('userExtra.rankings.title')}</span>
              </span>

              {snapshot && (
                <span className="rounded-full bg-black/25 px-2.5 py-1 text-[11px] font-medium tabular-nums text-[#D4ECDC] backdrop-blur-xs">
                  {snapshot.period === 'ALL_TIME'
                    ? `${t('userExtra.rankings.untilPrefix')} `
                    : `${dateFmt.format(new Date(snapshot.since))} – `}
                  {dateFmt.format(new Date(snapshot.until))} · {t('userExtra.rankings.vietnamTime')}
                </span>
              )}
            </div>

            <div className="mt-4 flex items-center gap-4">
              <motion.div
                animate={prefersReduced ? undefined : { y: [0, -4, 0] }}
                transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#FDE68A]/50 bg-gradient-to-b from-[#FEF08A] via-[#FBBF24] to-[#D97706] text-[#451A03] shadow-[0_12px_28px_rgba(245,158,11,0.44)] sm:h-16 sm:w-16"
              >
                <Award size={30} strokeWidth={2.2} aria-hidden="true" />
              </motion.div>
              <div className="min-w-0">
                <h1 className="text-2xl font-extrabold tracking-tight text-white drop-shadow-xs sm:text-[30px] sm:leading-tight">
                  {t('userExtra.rankings.heroResultsTitle', { period: activePeriodLabel })}
                </h1>
                <p className="mt-1 text-xs text-[#D7EEE0] sm:text-sm">
                  {t('userExtra.rankings.subtitle')}
                </p>
              </div>
            </div>

            {/* Unified Sliding Period Segmented Control + Refresh */}
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              <div
                role="group"
                aria-label={t('userExtra.rankings.allRankingTitle')}
                className="grid w-full grid-cols-3 rounded-full border border-white/20 bg-black/35 p-1 backdrop-blur-md sm:inline-flex sm:w-auto"
              >
                {periods.map(({ key, label }) => {
                  const active = period === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectPeriod(key)}
                      className={`relative min-h-10 rounded-full px-2 py-1.5 text-[11px] font-bold transition-colors sm:min-h-9 sm:px-4 sm:text-xs ${
                        active ? 'text-[#0B2418]' : 'text-[#D6EBDD] hover:text-white'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="rankings-period-indicator"
                          transition={
                            prefersReduced
                              ? { duration: 0 }
                              : { type: 'spring', stiffness: 420, damping: 32 }
                          }
                          className="absolute inset-0 rounded-full bg-[#E7F7D4] shadow-sm"
                        />
                      )}
                      <span className="relative z-10">{label}</span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setRefresh((v) => v + 1)}
                disabled={loading}
                aria-label={t('userExtra.rankings.refreshBtn')}
                className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-full border border-white/25 bg-black/25 px-4 py-2 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/20 disabled:opacity-60 sm:min-h-10 sm:w-auto"
              >
                <RefreshCw
                  size={13}
                  aria-hidden="true"
                  className={loading ? 'animate-spin motion-reduce:animate-none' : ''}
                />
                <span>{t('userExtra.rankings.refreshBtn')}</span>
              </button>
            </div>
          </div>

          {/* Right: 3 Frosted Glass Animated KPI Telemetry Cards */}
          <div className="grid grid-cols-3 gap-2.5 sm:gap-3" aria-live="polite">
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.08 }}
              className="rounded-2xl border border-white/18 bg-black/30 p-3.5 backdrop-blur-md sm:p-4"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FEF3C7]/20 text-[#FCD34D]">
                <CalendarCheck2 size={17} aria-hidden="true" />
              </div>
              <p className="mt-3 text-xl font-extrabold tracking-tight tabular-nums text-white sm:text-2xl">
                <AnimatedStatNumber value={totalCheckIns} formatter={numbers} />
              </p>
              <p className="mt-0.5 text-[11px] font-medium leading-tight text-[#D2EAD9]">
                {t('userExtra.rankings.statTotalCheckIns')}
              </p>
            </motion.div>

            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.14 }}
              className="rounded-2xl border border-white/18 bg-black/30 p-3.5 backdrop-blur-md sm:p-4"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#E7F7D4]/20 text-[#BBF7D0]">
                {playerTab ? (
                  <Users size={17} aria-hidden="true" />
                ) : (
                  <Building2 size={17} aria-hidden="true" />
                )}
              </div>
              <p className="mt-3 text-xl font-extrabold tracking-tight tabular-nums text-white sm:text-2xl">
                <AnimatedStatNumber value={activeSourceList.length} formatter={numbers} />
              </p>
              <p className="mt-0.5 text-[11px] font-medium leading-tight text-[#D2EAD9]">
                {t(
                  playerTab
                    ? 'userExtra.rankings.statActivePlayers'
                    : 'userExtra.rankings.statActiveVenues'
                )}
              </p>
            </motion.div>

            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.2 }}
              className="rounded-2xl border border-white/18 bg-black/30 p-3.5 backdrop-blur-md sm:p-4"
            >
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15 text-[#E7F7D4]">
                {playerTab ? (
                  <Clock3 size={17} aria-hidden="true" />
                ) : (
                  <Flame size={17} aria-hidden="true" />
                )}
              </div>
              <p className="mt-3 text-xl font-extrabold tracking-tight tabular-nums text-white sm:text-2xl">
                <AnimatedStatNumber
                  value={playerTab ? totalHours : totalVenueBookings}
                  formatter={numbers}
                />
              </p>
              <p className="mt-0.5 text-[11px] font-medium leading-tight text-[#D2EAD9]">
                {t(
                  playerTab
                    ? 'userExtra.rankings.statTotalHours'
                    : 'userExtra.rankings.statTotalBookings'
                )}
              </p>
            </motion.div>
          </div>
        </div>
      </motion.header>

      {/* 2. Top 3 Architectural Championship Podium */}
      <section aria-labelledby="top-ranking-heading" className="mt-7">
        <div className="mb-3.5 flex flex-col gap-3 px-0.5 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h2
              id="top-ranking-heading"
              className="text-lg font-extrabold tracking-tight text-[#0F172A] sm:text-xl"
            >
              {t('userExtra.rankings.topRankingTitle')}
            </h2>
            <p className="mt-0.5 text-xs text-[#64748B] sm:text-[13px]">
              {t('userExtra.rankings.topRankingSubtitle')}
            </p>
          </div>

          {/* Animated Sliding Scope Pill Switcher */}
          <div className="grid w-full grid-cols-2 rounded-full border border-[#D4E3D7] bg-[#F2F7F3] p-1 sm:inline-flex sm:w-auto">
            {(['PLAYERS', 'VENUES'] as const).map((scopeKey) => {
              const isActive = tab === scopeKey;
              const isPlayers = scopeKey === 'PLAYERS';
              const count = isPlayers ? rankedPlayers.length : rankedVenues.length;
              return (
                <button
                  key={scopeKey}
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => setTab(scopeKey)}
                  className={`relative inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold transition-colors sm:min-h-9 sm:py-1.5 ${
                    isActive ? 'text-white' : 'text-[#3C6050] hover:text-[#16422C]'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="rankings-scope-indicator"
                      transition={
                        prefersReduced
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 420, damping: 32 }
                      }
                      className="absolute inset-0 rounded-full bg-[#16422C] shadow-xs"
                    />
                  )}
                  <span className="relative z-10 inline-flex items-center gap-1.5">
                    {isPlayers ? (
                      <Users size={13} aria-hidden="true" />
                    ) : (
                      <Building2 size={13} aria-hidden="true" />
                    )}
                    <span>
                      {t(isPlayers ? 'userExtra.rankings.playersTab' : 'userExtra.rankings.venuesTab')}
                    </span>
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-extrabold tabular-nums ${
                        isActive ? 'bg-white/20 text-[#E7F7D4]' : 'bg-[#E1ECE3] text-[#355645]'
                      }`}
                    >
                      {numbers.format(count)}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {loading && !snapshot ? (
          <div className="grid grid-cols-2 gap-3 rounded-[28px] border border-[#E2ECE3] bg-white p-4 sm:grid-cols-3 sm:items-end sm:gap-5 sm:p-6">
            {[2, 1, 3].map((slot) => (
              <div
                key={slot}
                className={`flex min-w-0 animate-pulse flex-col items-center gap-3 rounded-[24px] bg-[#F5F8F6] px-3 py-6 ${
                  slot === 1 ? 'col-span-2 h-72 sm:col-span-1 sm:h-80' : 'h-60 sm:h-68'
                }`}
              >
                <div className="h-16 w-16 rounded-full bg-[#DCE8DE]" />
                <div className="h-3.5 w-24 rounded bg-[#DCE8DE]" />
                <div className="h-3 w-16 rounded bg-[#DCE8DE]" />
              </div>
            ))}
          </div>
        ) : top3Slots.length === 0 ? (
          <div className="rounded-[28px] border border-[#DCE8DE] bg-gradient-to-b from-white to-[#F7FAF7] px-6 py-10 text-center shadow-xs">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-[#DCE8DE] bg-[#F0F7F2] text-[#16422C]">
              <Trophy size={26} aria-hidden="true" />
            </div>
            <p className="mt-4 text-base font-bold text-[#0F172A]">
              {error || t('userExtra.rankings.noActivity')}
            </p>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#64748B] sm:text-sm">
              {t('userExtra.rankings.emptyPeriodHint')}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              {period !== 'ALL_TIME' && (
                <button
                  type="button"
                  onClick={() => handleSelectPeriod('ALL_TIME')}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#CBE0CE] bg-[#F1F8F2] px-5 py-2 text-xs font-bold text-[#16422C] transition-colors hover:bg-[#E4F2E8]"
                >
                  {t('userExtra.rankings.viewAllTimeCta')}
                </button>
              )}
              {onBrowseCourts && (
                <button
                  type="button"
                  onClick={onBrowseCourts}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#16422C] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#0E2B1D]"
                >
                  <span>{t('userExtra.rankings.bookNowCta')}</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="relative overflow-hidden rounded-[28px] border border-[#D8E6DB] bg-gradient-to-b from-white via-[#F9FCF9] to-[#EFF6F1] p-3.5 shadow-[0_12px_32px_rgba(15,23,42,0.05)] sm:p-6">
            {/* Ambient Championship Spotlight */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-0 h-52 w-80 -translate-x-1/2 rounded-full bg-[#FDE68A]/30 blur-3xl"
            />
            <AnimatePresence mode="wait">
              <motion.div
                key={`podium-${tab}-${period}`}
                initial={prefersReduced ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={prefersReduced ? undefined : { opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="relative grid grid-cols-2 items-stretch gap-3 sm:grid-cols-3 sm:items-end sm:gap-5"
              >
                {top3Slots.map(({ rank, item }) => {
                  const orderClass =
                    rank === 1
                      ? 'order-1 col-span-2 sm:order-2 sm:col-span-1 sm:min-h-[336px]'
                      : rank === 2
                        ? 'order-2 sm:order-1 sm:min-h-[294px]'
                        : 'order-3 sm:order-3 sm:min-h-[274px]';
                  return renderPodiumCard(rank, item, orderClass);
                })}
              </motion.div>
            </AnimatePresence>
          </div>
        )}
      </section>

      {/* 3. Personal Rank Telemetry / Leading Venue Spotlight Strip */}
      <motion.section
        aria-labelledby="my-ranking-heading"
        initial={prefersReduced ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, delay: 0.12 }}
        className="mt-6"
      >
        <div className="mb-2 flex items-center justify-between px-0.5">
          <h2
            id="my-ranking-heading"
            className="text-base font-extrabold tracking-tight text-[#0F172A] sm:text-lg"
          >
            {playerTab
              ? t('userExtra.rankings.myRankingTitle')
              : t('userExtra.rankings.leadingVenueTitle')}
          </h2>
        </div>

        <div className="relative overflow-hidden rounded-2xl border border-[#245A3E] bg-gradient-to-r from-[#0F2F1F] via-[#16422C] to-[#1D5438] px-4 py-4 text-white shadow-[0_14px_30px_rgba(15,47,31,0.22)] sm:px-6">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-[#A2F9A0]/15 blur-xl"
          />

          <div className="relative flex flex-wrap items-center justify-between gap-3.5">
            {playerTab ? (
              session ? (
                myPlayerEntry ? (
                  <>
                    <div className="flex min-w-0 flex-1 items-center gap-3.5">
                      <span className="inline-flex h-10 min-w-[2.75rem] shrink-0 items-center justify-center rounded-xl border border-[#FDE68A]/35 bg-[#F59E0B]/20 px-2.5 text-sm font-black tabular-nums text-[#FDE68A]">
                        #{myPlayerEntry.rank}
                      </span>
                      <div className="shrink-0 rounded-full ring-2 ring-[#E7F7D4]/55">
                        <AthleteAvatar
                          seed={myPlayerEntry.name}
                          sizeClass="h-11 w-11"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-bold text-white sm:text-base">
                            {session.fullName || myPlayerEntry.name}
                          </span>
                          <span className="shrink-0 whitespace-nowrap rounded-full bg-[#E7F7D4] px-2 py-0.5 text-[10px] font-extrabold text-[#16422C]">
                            {t('userExtra.rankings.youBadge')}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-xs text-[#C7E4D1]">
                          {myGapInfo
                            ? myGapInfo.isLeader
                              ? t('userExtra.rankings.holdingTopSpot')
                              : t('userExtra.rankings.gapToNextRank', {
                                  count: numbers.format(myGapInfo.needed),
                                  rank: myGapInfo.targetRank,
                                })
                            : myPlayerEntry.name}
                        </p>
                      </div>
                    </div>

                    <div className="ml-auto flex shrink-0 items-center gap-4 tabular-nums">
                      <div className="text-right">
                        <p className="text-sm font-extrabold text-[#E7F7D4] sm:text-base">
                          {t('userExtra.rankings.checkInsShort', {
                            count: numbers.format(myPlayerEntry.checkIns),
                          })}
                        </p>
                        <p className="text-[11px] text-[#C7E4D1]">
                          {t('userExtra.rankings.hoursUnit', {
                            value: numbers.format(Math.round(myPlayerEntry.minutes / 6) / 10),
                          })}
                        </p>
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="inline-flex h-10 min-w-[2.75rem] shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 px-2 text-xs font-extrabold text-[#E7F7D4]">
                        #—
                      </span>
                      <div className="shrink-0 rounded-full ring-2 ring-white/25">
                        <AthleteAvatar
                          seed={session.username}
                          sizeClass="h-10 w-10"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-white">
                          {session.fullName || session.username}
                        </p>
                        <p className="text-xs text-[#C7E4D1]">
                          {t('userExtra.rankings.myRankUnranked')}
                        </p>
                      </div>
                    </div>
                    {onBrowseCourts && (
                      <button
                        type="button"
                        onClick={onBrowseCourts}
                        className="ml-auto inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#E7F7D4] px-4 py-2 text-xs font-extrabold text-[#16422C] transition-colors hover:bg-white sm:w-auto"
                      >
                        <span>{t('userExtra.rankings.bookNowCta')}</span>
                        <ArrowRight size={13} aria-hidden="true" />
                      </button>
                    )}
                  </>
                )
              ) : (
                <>
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <span className="inline-flex h-10 min-w-[2.75rem] shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 px-2 text-sm font-extrabold text-[#E7F7D4]">
                      #?
                    </span>
                    <p className="min-w-0 flex-1 text-xs font-medium leading-snug text-[#E6F4EA] sm:text-sm">
                      {t('userExtra.rankings.myRankGuest')}
                    </p>
                  </div>
                  {onOpenLogin && (
                    <button
                      type="button"
                      onClick={onOpenLogin}
                      className="ml-auto inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#E7F7D4] px-4 py-2 text-xs font-extrabold text-[#16422C] transition-colors hover:bg-white sm:w-auto"
                    >
                      <span>{t('userExtra.rankings.signInCta')}</span>
                      <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  )}
                </>
              )
            ) : rankedVenues[0] ? (
              <>
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <img
                    src={getVenueShowcaseImage(rankedVenues[0].venueId || rankedVenues[0].name)}
                    alt={rankedVenues[0].name}
                    loading="lazy"
                    className="h-12 w-16 shrink-0 rounded-xl border border-white/25 object-cover shadow-xs"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex shrink-0 items-center rounded-md bg-gradient-to-b from-[#FDE047] to-[#F59E0B] px-1.5 py-0.5 text-[10px] font-black text-[#451A03]">
                        #1
                      </span>
                      <p className="truncate text-sm font-bold text-white sm:text-base">
                        {rankedVenues[0].name}
                      </p>
                    </div>
                    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs tabular-nums text-[#C7E4D1]">
                      <span>
                        {t('userExtra.rankings.checkInsShort', {
                          count: numbers.format(rankedVenues[0].checkIns),
                        })}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {t('userExtra.rankings.bookingsShort', {
                          count: numbers.format(rankedVenues[0].bookings),
                        })}
                      </span>
                      {rankedVenues[0].rating.value != null && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 font-semibold text-[#FDE68A]">
                            <Star size={11} className="fill-[#FBBF24] text-[#FBBF24]" aria-hidden="true" />
                            {ratingNumber.format(rankedVenues[0].rating.value)}
                          </span>
                        </>
                      )}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onBrowseVenueCourts(rankedVenues[0].name)}
                  className="ml-auto inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#E7F7D4] px-4 py-2 text-xs font-extrabold text-[#16422C] transition-colors hover:bg-white sm:w-auto"
                >
                  <span>{t('userExtra.rankings.viewVenueCta')}</span>
                  <ArrowUpRight size={13} aria-hidden="true" />
                </button>
              </>
            ) : (
              <>
                <p className="text-xs text-[#E6F4EA] sm:text-sm">
                  {t('userExtra.rankings.noActivity')}
                </p>
                {onBrowseCourts && (
                  <button
                    type="button"
                    onClick={onBrowseCourts}
                    className="ml-auto inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#E7F7D4] px-4 py-2 text-xs font-extrabold text-[#16422C] transition-colors hover:bg-white sm:w-auto"
                  >
                    <span>{t('userExtra.rankings.bookNowCta')}</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </motion.section>

      {/* 4. Season Competitive Tiers Showcase (on Players tab) */}
      {playerTab && (
        <motion.section
          aria-labelledby="season-tiers-heading"
          initial={prefersReduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.16 }}
          className="mt-6 rounded-2xl border border-[#E1EBE3] bg-gradient-to-r from-[#F9FCF9] via-white to-[#FCFBF6] p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2
                id="season-tiers-heading"
                className="text-sm font-extrabold tracking-tight text-[#0F172A] sm:text-[15px]"
              >
                {t('userExtra.rankings.tiersGuideTitle')}
              </h2>
              <p className="text-xs text-[#64748B]">
                {t('userExtra.rankings.tiersGuideSubtitle')}
              </p>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {[...PLAYER_TIERS].reverse().map((tier) => {
              const isHighlighted = highlightedTierKey === tier.key;
              return (
                <div
                  key={tier.key}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 transition-colors ${
                    isHighlighted
                      ? 'border-[#16422C]/40 bg-white shadow-xs ring-1 ring-[#16422C]/15'
                      : 'border-[#E6EFE8] bg-white/80'
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${tier.badgeClass}`}
                  >
                    <TierIcon tierKey={tier.key} size={15} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-extrabold text-[#0F172A]">
                      {t(`userExtra.rankings.tiers.${tier.key}`)}
                    </p>
                    <p className="text-[11px] font-medium tabular-nums text-[#64748B]">
                      {t('userExtra.rankings.tierRequirement', {
                        count: numbers.format(tier.minCheckIns),
                      })}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </motion.section>
      )}

      {/* 5. Full Leaderboard Table / Animated Cards */}
      <section aria-label={t('userExtra.rankings.sectionAria')} className="mt-7">
        <div className="mb-3.5 flex flex-col gap-3 px-0.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-extrabold tracking-tight text-[#0F172A] sm:text-xl">
              {t('userExtra.rankings.allRankingTitle')}
            </h2>
            <span className="rounded-full border border-[#DCE8DE] bg-[#F4F8F5] px-2.5 py-0.5 text-xs font-bold tabular-nums text-[#3D5E4C]">
              {t('userExtra.rankings.resultsCount', { count: numbers.format(filteredCount) })}
            </span>
          </div>

          <div className="relative w-full sm:max-w-xs">
            <Search
              size={15}
              aria-hidden="true"
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]"
            />
            <input
              type="search"
              name="rankings-search"
              autoComplete="off"
              aria-label={t('userExtra.rankings.searchAria')}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={searchPlaceholder}
              className="min-h-11 w-full rounded-full border border-[#D4E3D7] bg-white py-2 pl-10 pr-10 text-sm text-[#0F172A] placeholder:text-[#94A3B8] transition-colors focus:border-[#16422C]"
            />
            {search && (
              <button
                type="button"
                aria-label={t('userExtra.rankings.clearSearch')}
                onClick={() => setSearch('')}
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              >
                <X size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Desktop Column Headers */}
        {!loading && filteredCount > 0 && (
          <div
            aria-hidden="true"
            className="mb-2 hidden grid-cols-[4rem_minmax(0,1.45fr)_minmax(0,0.85fr)_9rem] items-center gap-4 px-5 text-[11px] font-bold uppercase tracking-wider text-[#64748B] sm:grid"
          >
            <span>{t('userExtra.rankings.colRank')}</span>
            <span>
              {playerTab ? t('userExtra.rankings.colPlayer') : t('userExtra.rankings.colVenue')}
            </span>
            <span>{t('userExtra.rankings.colConsistency')}</span>
            <span className="text-right">{t('userExtra.rankings.colPerformance')}</span>
          </div>
        )}

        {/* Ranked List */}
        {loading && !snapshot ? (
          <div className="space-y-2.5">
            {[1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="h-[76px] animate-pulse rounded-2xl border border-[#E5ECE6] bg-white"
              />
            ))}
          </div>
        ) : filteredCount === 0 ? (
          <div
            className="rounded-2xl border border-[#E5ECE6] bg-white px-5 py-10 text-center"
            role={error ? 'alert' : 'status'}
          >
            <p className="text-sm font-semibold text-[#476455]">
              {error ||
                (query ? t('userExtra.rankings.noResults') : t('userExtra.rankings.noActivity'))}
            </p>
            {query && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="mt-3 inline-flex min-h-10 items-center gap-1.5 rounded-full border border-[#D4E3D7] bg-[#F5F9F6] px-4 py-1.5 text-xs font-bold text-[#16422C] transition-colors hover:bg-[#E7F2EA]"
              >
                <X size={12} aria-hidden="true" />
                <span>{t('userExtra.rankings.clearSearch')}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {playerTab
              ? filteredPlayers.map((player, index) => {
                  const rate = formatCheckInRate(player.checkIns, player.bookings);
                  const stripeColor = getMedalStripeColor(player.rank);
                  const tier = getPlayerTier(player.checkIns);
                  const rowDelay = prefersReduced ? 0 : Math.min(index * 0.045, 0.32);

                  return (
                    <motion.div
                      key={`${period}-${player.name}`}
                      initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.34, delay: rowDelay, ease: [0.16, 1, 0.3, 1] }}
                      className={`relative grid grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 overflow-hidden rounded-2xl border px-3.5 py-3.5 transition-colors sm:grid-cols-[4rem_minmax(0,1.45fr)_minmax(0,0.85fr)_9rem] sm:gap-4 sm:px-5 ${
                        player.isMe
                          ? 'border-[#16422C]/45 bg-[#F1F9F3] shadow-xs'
                          : 'border-[#E2ECE4] bg-white hover:border-[#BFD6C3]'
                      }`}
                    >
                      {stripeColor && (
                        <span
                          aria-hidden="true"
                          className={`absolute inset-y-2.5 left-0 w-1 rounded-r-full ${stripeColor}`}
                        />
                      )}

                      <div className="flex items-center">
                        <span
                          className={`inline-flex h-9 min-w-[2.5rem] items-center justify-center gap-1 rounded-xl border px-2 text-xs font-extrabold tabular-nums ${getRankBadgeStyle(player.rank)}`}
                        >
                          {player.rank === 1 && <Crown size={11} aria-hidden="true" />}
                          #{player.rank}
                        </span>
                      </div>

                      <div className="flex min-w-0 items-center gap-3">
                        <div className="shrink-0 rounded-full ring-2 ring-[#E4EFE6]">
                          <AthleteAvatar
                            seed={player.name}
                            sizeClass="h-11 w-11"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-bold text-[#0F172A]">
                              {player.name}
                            </span>
                            {player.isMe && (
                              <span className="shrink-0 whitespace-nowrap rounded-full bg-[#16422C] px-2 py-0.5 text-[10px] font-bold text-white">
                                {t('userExtra.rankings.youBadge')}
                              </span>
                            )}
                            <span
                              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold ${tier.badgeClass}`}
                            >
                              <TierIcon tierKey={tier.key} size={9} />
                              <span>{t(`userExtra.rankings.tiers.${tier.key}`)}</span>
                            </span>
                          </div>
                          <p className="mt-0.5 text-xs tabular-nums text-[#64748B]">
                            {t('userExtra.rankings.bookingsShort', {
                              count: numbers.format(player.bookings),
                            })}
                          </p>
                        </div>
                      </div>

                      <div className="col-span-2 min-w-0 sm:col-span-1">
                        <div className="flex items-center justify-between text-[11px] tabular-nums">
                          <span className="font-semibold text-[#334155]">
                            {t('userExtra.rankings.checkInRate', { rate })}
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#EDF3EE]">
                          <motion.div
                            initial={prefersReduced ? false : { scaleX: 0 }}
                            animate={{ scaleX: 1 }}
                            transition={{ duration: 0.55, delay: rowDelay + 0.1, ease: [0.16, 1, 0.3, 1] }}
                            style={{ width: `${rate}%`, transformOrigin: 'left center' }}
                            className={`h-full rounded-full ${getRateBarColor(rate)}`}
                          />
                        </div>
                      </div>

                      <div className="col-span-2 flex items-baseline justify-between border-t border-[#EEF4EF] pt-2 tabular-nums sm:col-span-1 sm:block sm:border-t-0 sm:pt-0 sm:text-right">
                        <p className="text-sm font-extrabold text-[#16422C]">
                          {t('userExtra.rankings.checkInsShort', {
                            count: numbers.format(player.checkIns),
                          })}
                        </p>
                        <p className="text-xs font-medium text-[#64748B] sm:mt-0.5">
                          {t('userExtra.rankings.hoursUnit', {
                            value: numbers.format(Math.round(player.minutes / 6) / 10),
                          })}
                        </p>
                      </div>
                    </motion.div>
                  );
                })
              : filteredVenues.map((venue, index) => {
                  const rate = formatCheckInRate(venue.checkIns, venue.bookings);
                  const stripeColor = getMedalStripeColor(venue.rank);
                  const rowDelay = prefersReduced ? 0 : Math.min(index * 0.045, 0.32);

                  return (
                    <motion.button
                      key={`${period}-${venue.venueId}`}
                      type="button"
                      onClick={() => onBrowseVenueCourts(venue.name)}
                      initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.34, delay: rowDelay, ease: [0.16, 1, 0.3, 1] }}
                      className="group relative grid w-full grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2.5 overflow-hidden rounded-2xl border border-[#E2ECE4] bg-white px-3.5 py-3.5 text-left transition-transform transition-colors transition-shadow duration-200 hover:-translate-y-0.5 hover:border-[#16422C]/45 hover:shadow-md motion-reduce:transition-none motion-reduce:hover:translate-y-0 sm:grid-cols-[4rem_minmax(0,1.45fr)_minmax(0,0.85fr)_9rem] sm:gap-4 sm:px-5"
                    >
                      {stripeColor && (
                        <span
                          aria-hidden="true"
                          className={`absolute inset-y-2.5 left-0 w-1 rounded-r-full ${stripeColor}`}
                        />
                      )}

                      <div className="flex items-center">
                        <span
                          className={`inline-flex h-9 min-w-[2.5rem] items-center justify-center gap-1 rounded-xl border px-2 text-xs font-extrabold tabular-nums ${getRankBadgeStyle(venue.rank)}`}
                        >
                          {venue.rank === 1 && <Crown size={11} aria-hidden="true" />}
                          #{venue.rank}
                        </span>
                      </div>

                      <div className="flex min-w-0 items-center gap-3">
                        <img
                          src={getVenueShowcaseImage(venue.venueId || venue.name)}
                          alt={venue.name}
                          loading="lazy"
                          className="h-11 w-14 shrink-0 rounded-xl border border-[#DCE8DE] object-cover transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <span className="truncate text-sm font-bold text-[#0F172A] transition-colors group-hover:text-[#16422C]">
                              {venue.name}
                            </span>
                            <ArrowUpRight
                              size={14}
                              aria-hidden="true"
                              className="shrink-0 text-[#16422C] transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 motion-reduce:transition-none"
                            />
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs tabular-nums text-[#64748B]">
                            <span>
                              {t('userExtra.rankings.bookingsShort', {
                                count: numbers.format(venue.bookings),
                              })}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-0.5 font-semibold text-[#B45309]">
                              <Star
                                size={11}
                                className="fill-[#F59E0B] text-[#F59E0B]"
                                aria-hidden="true"
                              />
                              {venue.rating.value == null
                                ? t('userExtra.rankings.noRatingData')
                                : t('userExtra.rankings.ratingValue', {
                                    rating: ratingNumber.format(venue.rating.value),
                                    count: numbers.format(venue.rating.count),
                                  })}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="col-span-2 min-w-0 sm:col-span-1">
                        <div className="flex items-center justify-between text-[11px] tabular-nums">
                          <span className="font-semibold text-[#334155]">
                            {t('userExtra.rankings.checkInRate', { rate })}
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#EDF3EE]">
                          <motion.div
                            initial={prefersReduced ? false : { scaleX: 0 }}
                            animate={{ scaleX: 1 }}
                            transition={{ duration: 0.55, delay: rowDelay + 0.1, ease: [0.16, 1, 0.3, 1] }}
                            style={{ width: `${rate}%`, transformOrigin: 'left center' }}
                            className={`h-full rounded-full ${getRateBarColor(rate)}`}
                          />
                        </div>
                      </div>

                      <div className="col-span-2 flex items-baseline justify-between border-t border-[#EEF4EF] pt-2 tabular-nums sm:col-span-1 sm:block sm:border-t-0 sm:pt-0 sm:text-right">
                        <p className="text-sm font-extrabold text-[#16422C]">
                          {t('userExtra.rankings.checkInsShort', {
                            count: numbers.format(venue.checkIns),
                          })}
                        </p>
                        <p className="text-xs font-semibold text-[#476455] sm:mt-0.5">
                          {t('userExtra.rankings.viewVenueCta')}
                        </p>
                      </div>
                    </motion.button>
                  );
                })}
          </div>
        )}

        {/* 6. Warm Championship Milestone Callout */}
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4, delay: 0.2 }}
          className="mt-6 flex flex-wrap items-center justify-between gap-3.5 rounded-2xl border border-[#F3D2A2] bg-gradient-to-r from-[#FFF7EB] via-[#FFF3DE] to-[#FEF1D6] px-4 py-4 text-[#7C3F10] sm:px-6"
        >
          <div className="flex min-w-0 flex-1 items-start gap-3">
            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FDE68A] text-[#92400E] shadow-xs">
              <Medal size={18} aria-hidden="true" />
            </span>
            <p className="text-xs font-semibold leading-relaxed sm:text-[13px]">
              {t('userExtra.rankings.milestoneBanner')}
            </p>
          </div>
          {onBrowseCourts && (
            <button
              type="button"
              onClick={onBrowseCourts}
              className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-[#92400E] px-5 py-2 text-xs font-extrabold text-white shadow-xs transition-colors hover:bg-[#78350F] sm:w-auto"
            >
              <Sparkles size={13} aria-hidden="true" />
              <span>{t('userExtra.rankings.bookNowCta')}</span>
            </button>
          )}
        </motion.div>
      </section>
        </div>

        {/* RIGHT RAIL: Vertical 9:16 Sports Video Poster & Highlight Reels */}
        <div className="order-3 xl:order-3">
          <VerticalVideoPosterRail
            leaderName={activeLeader?.name ?? null}
            leaderCheckIns={activeLeader?.checkIns}
            totalCheckIns={totalCheckIns}
            onBrowseCourts={onBrowseCourts}
          />
        </div>
      </div>
    </div>
  );
}
