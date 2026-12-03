import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  ArrowUpRight,
  Award,
  Building2,
  CalendarCheck2,
  Crown,
  Medal,
  RefreshCw,
  Search,
  Sparkles,
  Star,
  Trophy,
  Users,
  X,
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
import {
  computeMaskedPlayerHandle,
  getRankingAvatarTone,
  getRankingInitials,
} from '@shared/utils/rankingUtils';

interface RankingsPageProps {
  session?: AuthSession | null;
  onBrowseVenueCourts: (venueName: string) => void;
  onBrowseCourts?: () => void;
  onOpenLogin?: () => void;
}

const PERIOD_KEYS: RankingPeriod[] = ['WEEK', 'MONTH', 'ALL_TIME'];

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

function PodiumRankBadge({ rank }: { rank: 1 | 2 | 3 }) {
  const styles =
    rank === 1
      ? 'bg-[#F59E0B] text-white border-white'
      : rank === 2
        ? 'bg-[#64748B] text-white border-white'
        : 'bg-[#D97706] text-white border-white';
  return (
    <span
      className={`absolute -bottom-2 left-1/2 -translate-x-1/2 inline-flex items-center gap-0.5 rounded-full border-2 px-2 py-0.5 text-[10px] font-extrabold shadow-xs ${styles}`}
    >
      #{rank}
    </span>
  );
}

/** Redesigned responsive Web Leaderboard inspired by modern mobile-first podium & ranking cards. */
export function RankingsPage({
  session,
  onBrowseVenueCourts,
  onBrowseCourts,
  onOpenLogin,
}: RankingsPageProps) {
  const { t, i18n } = useTranslation();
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

  const myPlayerEntry = useMemo(
    () => rankedPlayers.find((p) => p.isMe) ?? null,
    [rankedPlayers]
  );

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

  return (
    <div className="mx-auto min-h-[70vh] w-full max-w-[960px] px-4 pb-28 pt-24 sm:px-6 sm:pt-28 md:pb-20">
      {/* 1. Curved Brand Emerald Leaderboard Hero */}
      <header className="relative overflow-hidden rounded-[28px] bg-gradient-to-br from-[#0E2B1D] via-[#16422C] to-[#1E563A] px-5 pb-7 pt-5 text-white shadow-[0_18px_42px_rgba(14,43,29,0.22)] sm:px-8 sm:pb-8 sm:pt-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#A2F9A0]/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-16 -left-10 h-44 w-44 rounded-full bg-[#FBBF24]/10"
        />

        <div className="relative flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-semibold text-[#D6F5B8]">
            <Trophy size={13} className="text-[#FBBF24]" aria-hidden="true" />
            <span>{t('userExtra.rankings.title')}</span>
          </div>

          <button
            type="button"
            onClick={() => setRefresh((v) => v + 1)}
            disabled={loading}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20 disabled:opacity-60"
          >
            <RefreshCw
              size={13}
              aria-hidden="true"
              className={loading ? 'animate-spin' : ''}
            />
            <span>{t('userExtra.rankings.refreshBtn')}</span>
          </button>
        </div>

        <div className="relative mt-5 flex flex-col items-center text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-[#FDE68A]/35 bg-gradient-to-b from-[#FDE047] to-[#F59E0B] text-[#451A03] shadow-[0_8px_22px_rgba(245,158,11,0.38)]">
            <Award size={30} strokeWidth={2.25} aria-hidden="true" />
          </div>

          <h1 className="mt-3 text-xl font-bold tracking-tight text-white sm:text-2xl">
            {t('userExtra.rankings.heroResultsTitle', { period: activePeriodLabel })}
          </h1>
          <p className="mt-1 text-xs text-[#CBE6D4] sm:text-sm">
            {t('userExtra.rankings.subtitle')}
          </p>

          {/* Compact Stat Pills (like reference Image 2) */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FEF3C7] px-3 py-1 text-xs font-bold text-[#92400E] tabular-nums shadow-xs">
              <CalendarCheck2 size={13} aria-hidden="true" />
              {t('userExtra.rankings.totalCheckInsChip', {
                count: numbers.format(totalCheckIns),
              })}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3 py-1 text-xs font-bold text-[#16422C] tabular-nums shadow-xs">
              {playerTab ? (
                <Users size={13} aria-hidden="true" />
              ) : (
                <Building2 size={13} aria-hidden="true" />
              )}
              {t(
                playerTab
                  ? 'userExtra.rankings.activePlayersChip'
                  : 'userExtra.rankings.activeVenuesChip',
                { count: numbers.format(activeSourceList.length) }
              )}
            </span>
          </div>

          {snapshot && (
            <p className="mt-3 text-[11px] tabular-nums text-[#B7DAC3]">
              {snapshot.period === 'ALL_TIME'
                ? `${t('userExtra.rankings.untilPrefix')} `
                : `${dateFmt.format(new Date(snapshot.since))} – `}
              {dateFmt.format(new Date(snapshot.until))} · {t('userExtra.rankings.vietnamTime')}
            </p>
          )}
        </div>
      </header>

      {/* 2. Top Ranking (Top 3 Podium) */}
      <section aria-labelledby="top-ranking-heading" className="mt-6">
        <div className="mb-3 flex flex-col gap-2.5 px-1 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            <h2
              id="top-ranking-heading"
              className="text-base font-bold tracking-tight text-[#0F172A] sm:text-lg"
            >
              {t('userExtra.rankings.topRankingTitle')}
            </h2>
            <p className="text-xs text-[#64748B]">{t('userExtra.rankings.topRankingSubtitle')}</p>
          </div>

          {/* Quick Scope Pill Switcher */}
          <div className="grid w-full grid-cols-2 rounded-full border border-[#DCE8DE] bg-[#F4F8F4] p-1 sm:inline-flex sm:w-auto sm:self-auto">
            <button
              type="button"
              aria-pressed={playerTab}
              onClick={() => setTab('PLAYERS')}
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition sm:min-h-0 sm:py-1 ${
                playerTab
                  ? 'bg-[#16422C] text-white shadow-xs'
                  : 'text-[#3C6050] hover:text-[#16422C]'
              }`}
            >
              <Users size={13} aria-hidden="true" />
              <span>{t('userExtra.rankings.playersTab')}</span>
            </button>
            <button
              type="button"
              aria-pressed={!playerTab}
              onClick={() => setTab('VENUES')}
              className={`inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold transition sm:min-h-0 sm:py-1 ${
                !playerTab
                  ? 'bg-[#16422C] text-white shadow-xs'
                  : 'text-[#3C6050] hover:text-[#16422C]'
              }`}
            >
              <Building2 size={13} aria-hidden="true" />
              <span>{t('userExtra.rankings.venuesTab')}</span>
            </button>
          </div>
        </div>

        {loading && !snapshot ? (
          <div className="grid grid-cols-3 gap-2 rounded-3xl border border-[#E2ECE3] bg-white p-3 sm:gap-4 sm:p-6">
            {[1, 2, 3].map((slot) => (
              <div
                key={slot}
                className="flex min-w-0 animate-pulse flex-col items-center gap-2.5 rounded-2xl bg-[#F8FAF8] px-2 py-4 sm:p-4"
              >
                <div className="h-14 w-14 rounded-full bg-[#E2ECE3]" />
                <div className="h-3 w-full max-w-20 rounded bg-[#E2ECE3]" />
                <div className="h-3 w-14 rounded bg-[#E2ECE3]" />
              </div>
            ))}
          </div>
        ) : top3Slots.length === 0 ? (
          <div className="rounded-3xl border border-[#DCE8DE] bg-white px-5 py-7 text-center shadow-xs sm:px-8">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F1F6F2] text-[#16422C]">
              <Trophy size={22} aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-semibold text-[#0F172A]">
              {error || t('userExtra.rankings.noActivity')}
            </p>
            <p className="mt-1 text-xs text-[#64748B]">
              {t('userExtra.rankings.emptyPeriodHint')}
            </p>
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              {period !== 'ALL_TIME' && (
                <button
                  type="button"
                  onClick={() => handleSelectPeriod('ALL_TIME')}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#CBE0CE] bg-[#F1F8F2] px-4 py-2 text-xs font-semibold text-[#16422C] transition hover:bg-[#E4F2E8]"
                >
                  {t('userExtra.rankings.viewAllTimeCta')}
                </button>
              )}
              {onBrowseCourts && (
                <button
                  type="button"
                  onClick={onBrowseCourts}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-[#16422C] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#0E2B1D]"
                >
                  <span>{t('userExtra.rankings.bookNowCta')}</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 items-end gap-2 rounded-3xl border border-[#DCE8DE] bg-white px-2.5 pb-4 pt-6 shadow-xs sm:gap-4 sm:px-6 sm:pb-6 sm:pt-7">
            {top3Slots.map(({ rank, item }) => {
              if (!item) {
                return (
                  <div
                    key={`open-${rank}`}
                    className="flex min-h-52 min-w-0 flex-col items-center justify-center rounded-2xl border border-dashed border-[#DCE8DE] bg-[#FAFBF9] px-2 py-5 text-center sm:px-4 sm:py-6"
                  >
                    <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#E2E8F0] bg-white text-xs font-bold text-[#94A3B8] sm:h-14 sm:w-14">
                      #{rank}
                    </div>
                    <p className="mt-2.5 line-clamp-2 text-[11px] font-medium text-[#94A3B8] sm:text-xs">
                      {t('userExtra.rankings.awaitingRankSlot', { rank })}
                    </p>
                  </div>
                );
              }

              const isFirst = rank === 1;
              const tone = getRankingAvatarTone(item.name);
              const isVenue = !playerTab;
              const venueItem = isVenue ? (item as RankedVenue) : null;
              const playerItem = !isVenue ? (item as RankedPlayer) : null;

              const ringClass =
                rank === 1
                  ? 'ring-3 ring-[#F59E0B] shadow-[0_8px_20px_rgba(245,158,11,0.25)]'
                  : rank === 2
                    ? 'ring-2 ring-[#94A3B8]'
                    : 'ring-2 ring-[#D97706]';

              const cardSurface = isFirst
                ? 'min-h-60 border-[#FDE68A] bg-gradient-to-b from-[#FFFDF5] to-[#FEF9E7] pb-4 pt-4 sm:pb-5 sm:pt-5'
                : 'min-h-52 border-[#E6EEE7] bg-[#FAFBF9] py-3.5 sm:py-4';

              const content = (
                <>
                  {isFirst && (
                    <span className="mb-1.5 inline-flex items-center justify-center rounded-full bg-[#FEF3C7] p-1 text-[#B45309]">
                      <Crown size={12} aria-hidden="true" />
                    </span>
                  )}
                  <div className="relative">
                    <div
                      className={`flex items-center justify-center rounded-full font-extrabold ${ringClass} ${
                        isFirst ? 'h-14 w-14 text-base sm:h-16 sm:w-16 sm:text-lg' : 'h-12 w-12 text-sm sm:h-14 sm:w-14'
                      }`}
                      style={{ backgroundColor: tone.bg, color: tone.text }}
                    >
                      {getRankingInitials(item.name)}
                    </div>
                    <PodiumRankBadge rank={rank} />
                  </div>

                  <p className="mt-3 line-clamp-2 min-h-[2.75em] w-full break-words px-1 text-center text-[11.5px] font-bold leading-snug text-[#0F172A] sm:text-sm">
                    {item.name}
                  </p>
                  <p className="mt-1 flex min-h-8 items-center justify-center text-[11px] font-extrabold tabular-nums text-[#16422C] sm:text-xs">
                    {t('userExtra.rankings.checkInsShort', {
                      count: numbers.format(item.checkIns),
                    })}
                  </p>
                  <p className="mt-0.5 text-[10px] tabular-nums text-[#64748B] sm:text-[11px]">
                    {playerItem
                      ? t('userExtra.rankings.hoursUnit', {
                          value: numbers.format(Math.round(playerItem.minutes / 6) / 10),
                        })
                      : venueItem?.rating.value != null
                        ? `★ ${ratingNumber.format(venueItem.rating.value)} (${numbers.format(venueItem.rating.count)})`
                        : t('userExtra.rankings.bookingsShort', {
                            count: numbers.format(item.bookings),
                          })}
                  </p>
                </>
              );

              if (venueItem) {
                return (
                  <button
                    key={venueItem.venueId}
                    type="button"
                    onClick={() => onBrowseVenueCourts(venueItem.name)}
                    className={`flex min-w-0 flex-col items-center rounded-2xl border px-1.5 text-center transition hover:border-[#16422C]/40 hover:shadow-sm sm:px-3 ${cardSurface}`}
                  >
                    {content}
                  </button>
                );
              }

              return (
                <div
                  key={`${rank}-${item.name}`}
                  className={`flex min-w-0 flex-col items-center rounded-2xl border px-1.5 text-center sm:px-3 ${cardSurface}`}
                >
                  {content}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. My Ranking / Leading Venue Highlight Bar (mirrors Image 2 dark highlight strip) */}
      <section aria-labelledby="my-ranking-heading" className="mt-5">
        <h2
          id="my-ranking-heading"
          className="mb-2 px-1 text-base font-bold tracking-tight text-[#0F172A] sm:text-lg"
        >
          {playerTab
            ? t('userExtra.rankings.myRankingTitle')
            : t('userExtra.rankings.leadingVenueTitle')}
        </h2>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#16422C] px-4 py-3.5 text-white shadow-[0_8px_20px_rgba(22,66,44,0.18)] sm:px-5">
          {playerTab ? (
            session ? (
              myPlayerEntry ? (
                <>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="inline-flex h-8 min-w-[2.25rem] shrink-0 items-center justify-center rounded-xl bg-white/15 px-2 text-xs font-extrabold tabular-nums text-[#E7F7D4]">
                      #{myPlayerEntry.rank}
                    </span>
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#E7F7D4] text-xs font-extrabold text-[#16422C]">
                      {getRankingInitials(session.fullName || myPlayerEntry.name)}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-bold text-white">
                          {session.fullName || myPlayerEntry.name}
                        </span>
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-[#E7F7D4] px-2 py-0.5 text-[10px] font-bold text-[#16422C]">
                          {t('userExtra.rankings.youBadge')}
                        </span>
                      </div>
                      <p className="truncate text-xs text-[#C7E4D1]">{myPlayerEntry.name}</p>
                    </div>
                  </div>
                  <div className="ml-auto shrink-0 whitespace-nowrap text-right tabular-nums">
                    <p className="text-sm font-extrabold text-[#E7F7D4]">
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
                </>
              ) : (
                <>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="inline-flex h-8 min-w-[2.25rem] shrink-0 items-center justify-center rounded-xl bg-white/15 px-2 text-xs font-extrabold text-[#E7F7D4]">
                      #—
                    </span>
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15 text-xs font-extrabold text-white">
                      {getRankingInitials(session.fullName || session.username)}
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
                      className="ml-auto inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full bg-[#E7F7D4] sm:w-auto px-3.5 py-1.5 text-xs font-bold text-[#16422C] transition hover:bg-white"
                    >
                      <span>{t('userExtra.rankings.bookNowCta')}</span>
                      <ArrowRight size={13} aria-hidden="true" />
                    </button>
                  )}
                </>
              )
            ) : (
              <>
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <span className="inline-flex h-8 min-w-[2.25rem] shrink-0 items-center justify-center rounded-xl bg-white/15 px-2 text-xs font-extrabold text-[#E7F7D4]">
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
                    className="ml-auto inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full bg-[#E7F7D4] sm:w-auto px-3.5 py-1.5 text-xs font-bold text-[#16422C] transition hover:bg-white"
                  >
                    <span>{t('userExtra.rankings.signInCta')}</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </button>
                )}
              </>
            )
          ) : rankedVenues[0] ? (
            <>
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span className="inline-flex h-8 min-w-[2.25rem] shrink-0 items-center justify-center rounded-xl bg-[#F59E0B] px-2 text-xs font-extrabold text-[#451A03]">
                  #1
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-white">{rankedVenues[0].name}</p>
                  <p className="text-xs tabular-nums text-[#C7E4D1]">
                    {t('userExtra.rankings.checkInsShort', {
                      count: numbers.format(rankedVenues[0].checkIns),
                    })}{' '}
                    ·{' '}
                    {t('userExtra.rankings.bookingsShort', {
                      count: numbers.format(rankedVenues[0].bookings),
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onBrowseVenueCourts(rankedVenues[0].name)}
                className="ml-auto inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full bg-[#E7F7D4] sm:w-auto px-3.5 py-1.5 text-xs font-bold text-[#16422C] transition hover:bg-white"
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
                  className="ml-auto inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full bg-[#E7F7D4] sm:w-auto px-3.5 py-1.5 text-xs font-bold text-[#16422C] transition hover:bg-white"
                >
                  <span>{t('userExtra.rankings.bookNowCta')}</span>
                  <ArrowRight size={13} aria-hidden="true" />
                </button>
              )}
            </>
          )}
        </div>
      </section>

      {/* 4. All Ranking Controls & Cards List */}
      <section aria-label={t('userExtra.rankings.sectionAria')} className="mt-6">
        <div className="mb-3 flex flex-col gap-3 px-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-base font-bold tracking-tight text-[#0F172A] sm:text-lg">
            {t('userExtra.rankings.allRankingTitle')}
          </h2>

          {/* Period Pills (Weekly / Monthly / All-time) */}
          <div className="grid grid-cols-3 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
            {periods.map(({ key, label }) => {
              const active = period === key;
              return (
                <button
                  key={key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handleSelectPeriod(key)}
                  className={`min-h-11 rounded-full px-2 py-2 text-xs font-semibold transition sm:min-h-0 sm:px-3.5 sm:py-1.5 ${
                    active
                      ? 'bg-[#16422C] text-white shadow-xs'
                      : 'border border-[#DCE8DE] bg-white text-[#476455] hover:border-[#16422C]/40 hover:text-[#16422C]'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Search Input */}
        <div className="relative mb-3.5">
          <Search
            size={15}
            aria-hidden="true"
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[#64748B]"
          />
          <input
            type="search"
            aria-label={t('userExtra.rankings.searchAria')}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={
              playerTab
                ? t('userExtra.rankings.searchPlayerPlaceholder')
                : t('userExtra.rankings.searchVenuePlaceholder')
            }
            className="min-h-11 w-full rounded-2xl border border-[#DCE8DE] bg-white py-2.5 pl-10 pr-9 text-sm text-[#0F172A] placeholder:text-[#94A3B8] focus:border-[#16422C] focus:outline-none"
          />
          {search && (
            <button
              type="button"
              aria-label={t('userExtra.rankings.clearSearch')}
              onClick={() => setSearch('')}
              className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
            >
              <X size={14} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Ranked Cards Stack */}
        {loading && !snapshot ? (
          <div className="space-y-2.5">
            {[1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="h-16 animate-pulse rounded-2xl border border-[#E5ECE6] bg-white"
              />
            ))}
          </div>
        ) : filteredCount === 0 ? (
          <div
            className="rounded-2xl border border-[#E5ECE6] bg-white px-5 py-8 text-center"
            role={error ? 'alert' : 'status'}
          >
            <p className="text-sm font-medium text-[#476455]">
              {error || (query ? t('userExtra.rankings.noResults') : t('userExtra.rankings.noActivity'))}
            </p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {playerTab
              ? filteredPlayers.map((player) => {
                  const tone = getRankingAvatarTone(player.name);
                  const rate = formatCheckInRate(player.checkIns, player.bookings);
                  const rankColor =
                    player.rank === 1
                      ? 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]'
                      : player.rank === 2
                        ? 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]'
                        : player.rank === 3
                          ? 'bg-[#FFEDD5] text-[#C2410C] border-[#FED7AA]'
                          : 'bg-[#F4F7F4] text-[#476455] border-[#E2ECE3]';

                  return (
                    <div
                      key={player.name}
                      className={`grid grid-cols-[2rem_2.25rem_minmax(0,1fr)] items-start gap-x-2 gap-y-2 rounded-2xl border px-3 py-3 transition sm:flex sm:items-center sm:gap-4 sm:px-5 ${
                        player.isMe
                          ? 'border-[#16422C]/45 bg-[#F2F9F3]'
                          : 'border-[#E5ECE6] bg-white hover:border-[#C7DBC9]'
                      }`}
                    >
                      <span
                        className={`inline-flex h-8 min-w-8 shrink-0 sm:min-w-[2.25rem] items-center justify-center rounded-xl border px-2 text-xs font-extrabold tabular-nums ${rankColor}`}
                      >
                        #{player.rank}
                      </span>

                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full sm:h-10 sm:w-10 text-xs font-extrabold"
                        style={{ backgroundColor: tone.bg, color: tone.text }}
                      >
                        {getRankingInitials(player.name)}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-sm font-bold text-[#0F172A]">
                            {player.name}
                          </span>
                          {player.isMe && (
                            <span className="shrink-0 whitespace-nowrap rounded-full bg-[#16422C] px-2 py-0.5 text-[10px] font-bold text-white">
                              {t('userExtra.rankings.youBadge')}
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#64748B] tabular-nums">
                          <span>
                            {t('userExtra.rankings.bookingsShort', {
                              count: numbers.format(player.bookings),
                            })}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#16422C]">
                            {t('userExtra.rankings.checkInRate', { rate })}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-[#EDF3EE]">
                          <div
                            className="h-full rounded-full bg-[#16422C]"
                            style={{ width: `${rate}%` }}
                          />
                        </div>
                      </div>

                      <div className="col-start-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums sm:ml-auto sm:block sm:shrink-0 sm:text-right">
                        <p className="text-sm font-extrabold text-[#16422C]">
                          {t('userExtra.rankings.checkInsShort', {
                            count: numbers.format(player.checkIns),
                          })}
                        </p>
                        <p className="mt-0.5 text-[11px] font-medium text-[#64748B]">
                          {t('userExtra.rankings.hoursUnit', {
                            value: numbers.format(Math.round(player.minutes / 6) / 10),
                          })}
                        </p>
                      </div>
                    </div>
                  );
                })
              : filteredVenues.map((venue) => {
                  const tone = getRankingAvatarTone(venue.name);
                  const rate = formatCheckInRate(venue.checkIns, venue.bookings);
                  const rankColor =
                    venue.rank === 1
                      ? 'bg-[#FEF3C7] text-[#B45309] border-[#FDE68A]'
                      : venue.rank === 2
                        ? 'bg-[#F1F5F9] text-[#475569] border-[#CBD5E1]'
                        : venue.rank === 3
                          ? 'bg-[#FFEDD5] text-[#C2410C] border-[#FED7AA]'
                          : 'bg-[#F4F7F4] text-[#476455] border-[#E2ECE3]';

                  return (
                    <button
                      key={venue.venueId}
                      type="button"
                      onClick={() => onBrowseVenueCourts(venue.name)}
                      className="grid w-full grid-cols-[2rem_2.25rem_minmax(0,1fr)] items-start gap-x-2 gap-y-2 rounded-2xl border border-[#E5ECE6] bg-white px-3 py-3 text-left transition hover:border-[#16422C]/45 hover:shadow-xs sm:flex sm:items-center sm:gap-4 sm:px-5"
                    >
                      <span
                        className={`inline-flex h-8 min-w-8 shrink-0 sm:min-w-[2.25rem] items-center justify-center rounded-xl border px-2 text-xs font-extrabold tabular-nums ${rankColor}`}
                      >
                        #{venue.rank}
                      </span>

                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full sm:h-10 sm:w-10 text-xs font-extrabold"
                        style={{ backgroundColor: tone.bg, color: tone.text }}
                      >
                        {getRankingInitials(venue.name)}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1">
                          <span className="truncate text-sm font-bold text-[#0F172A]">
                            {venue.name}
                          </span>
                          <ArrowUpRight
                            size={14}
                            aria-hidden="true"
                            className="shrink-0 text-[#16422C]"
                          />
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#64748B] tabular-nums">
                          <span>
                            {t('userExtra.rankings.bookingsShort', {
                              count: numbers.format(venue.bookings),
                            })}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-0.5 font-semibold text-[#B45309]">
                            <Star size={11} className="fill-[#F59E0B] text-[#F59E0B]" aria-hidden="true" />
                            {venue.rating.value == null
                              ? t('userExtra.rankings.noRatingData')
                              : t('userExtra.rankings.ratingValue', {
                                  rating: ratingNumber.format(venue.rating.value),
                                  count: numbers.format(venue.rating.count),
                                })}
                          </span>
                        </div>
                        <div className="mt-1.5 h-1.5 w-full max-w-[220px] overflow-hidden rounded-full bg-[#EDF3EE]">
                          <div
                            className="h-full rounded-full bg-[#16422C]"
                            style={{ width: `${rate}%` }}
                          />
                        </div>
                      </div>

                      <div className="col-start-3 flex flex-wrap items-baseline gap-x-3 gap-y-1 tabular-nums sm:ml-auto sm:block sm:shrink-0 sm:text-right">
                        <p className="text-sm font-extrabold text-[#16422C]">
                          {t('userExtra.rankings.checkInsShort', {
                            count: numbers.format(venue.checkIns),
                          })}
                        </p>
                        <p className="mt-0.5 text-[11px] font-semibold text-[#476455]">
                          {t('userExtra.rankings.checkInRate', { rate })}
                        </p>
                      </div>
                    </button>
                  );
                })}
          </div>
        )}

        {/* 5. Bottom Milestone Callout Card (mirrors Image 2 warm motivation banner) */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#F5D6A8] bg-[#FFF4E5] px-4 py-3.5 text-[#7C3F10] sm:px-5">
          <div className="flex min-w-0 flex-1 items-start gap-2.5">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-xl bg-[#FDE68A] text-[#92400E]">
              <Medal size={15} aria-hidden="true" />
            </span>
            <p className="text-xs font-medium leading-relaxed sm:text-[13px]">
              {t('userExtra.rankings.milestoneBanner')}
            </p>
          </div>
          {onBrowseCourts && (
            <button
              type="button"
              onClick={onBrowseCourts}
              className="inline-flex min-h-11 w-full shrink-0 items-center justify-center gap-1 whitespace-nowrap rounded-full bg-[#92400E] sm:w-auto px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#78350F]"
            >
              <Sparkles size={12} aria-hidden="true" />
              <span>{t('userExtra.rankings.bookNowCta')}</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
