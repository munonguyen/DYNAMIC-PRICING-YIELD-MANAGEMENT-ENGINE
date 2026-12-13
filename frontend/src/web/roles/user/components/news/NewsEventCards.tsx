import React from 'react';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  Award,
  Ban,
  Calendar,
  Clock,
  MapPin,
  Swords,
  Trophy,
  Users,
  Sparkles,
} from 'lucide-react';
import type { AppPageId, NewsArticleItem } from '@shared/types/marketplace';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import {
  deriveEventTemporalStatus,
  formatEventDateTile,
  formatEventTimeWindowVn,
  formatEventVnd,
  getTeamInitials,
  matchScore,
  resolveArticleCover,
  resolveEffectiveLayout,
  type EventTemporalStatus,
} from './newsEventHelpers';

interface EventStatusBadgeProps {
  status: EventTemporalStatus;
  surface?: 'dark' | 'light';
}

export const EventStatusBadge: React.FC<EventStatusBadgeProps> = ({
  status,
  surface = 'light',
}) => {
  const { t } = useTranslation();

  const styles: Record<EventTemporalStatus, string> =
    surface === 'dark'
      ? {
          UPCOMING: 'border-[#C7F284]/40 bg-[#C7F284]/15 text-[#E7F7D4]',
          ONGOING: 'border-emerald-300/60 bg-emerald-400/20 text-emerald-100',
          ENDED: 'border-white/20 bg-white/10 text-slate-200',
          CANCELLED: 'border-rose-400/50 bg-rose-500/25 text-rose-100',
        }
      : {
          UPCOMING: 'border-[#16422C]/25 bg-[#E7F7D4] text-[#16422C]',
          ONGOING: 'border-emerald-300 bg-emerald-50 text-emerald-800',
          ENDED: 'border-neutral-200 bg-neutral-100 text-neutral-600',
          CANCELLED: 'border-rose-300 bg-rose-50 text-rose-800',
        };

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.06em] ${styles[status]}`}
    >
      {status === 'CANCELLED' ? (
        <Ban className="h-3 w-3 shrink-0" aria-hidden="true" />
      ) : status === 'ONGOING' ? (
        <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      ) : (
        <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
      )}
      <span>{t(`news.events.statuses.${status}`)}</span>
    </span>
  );
};

interface DateTileProps {
  iso: string;
  lang: string;
  variant?: 'dark' | 'light' | 'lime';
}

export const EventDateTile: React.FC<DateTileProps> = ({
  iso,
  lang,
  variant = 'light',
}) => {
  const parts = formatEventDateTile(iso, lang);
  if (!parts) return null;

  const boxClass =
    variant === 'dark'
      ? 'border-white/15 bg-white/10 text-white backdrop-blur-xs'
      : variant === 'lime'
        ? 'border-[#16422C]/15 bg-[#E7F7D4] text-[#0B2217]'
        : 'border-neutral-200 bg-white text-[#0F172A] shadow-2xs';

  const monthClass =
    variant === 'dark'
      ? 'text-[#E7F7D4]'
      : variant === 'lime'
        ? 'text-[#16422C]'
        : 'text-[#16422C]';

  return (
    <div
      className={`ap-news-date-tile flex w-14 shrink-0 flex-col items-center justify-center rounded-2xl border px-1.5 py-2 text-center ${boxClass}`}
    >
      <span className={`text-[10px] font-bold uppercase tracking-[0.08em] ${monthClass}`}>
        {parts.month}
      </span>
      <span className="mt-0.5 text-xl font-bold leading-none">{parts.day}</span>
      <span className="mt-1 text-[10px] font-medium opacity-75">{parts.time}</span>
    </div>
  );
};

interface NewsCardProps {
  article: NewsArticleItem;
  onOpen: (article: NewsArticleItem) => void;
  lang: string;
  nowMs?: number;
  featuredSpan?: boolean;
  interactive?: boolean;
}

export const MatchdayFixtureCard: React.FC<NewsCardProps> = ({
  article,
  onOpen,
  lang,
  nowMs = Date.now(),
  featuredSpan = false,
  interactive = true,
}) => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const ev = article.event;
  const status = deriveEventTemporalStatus(ev, nowMs);
  const cover = resolveArticleCover(article);
  const dateParts = formatEventDateTile(ev?.startsAt, lang);
  const timeWindow = formatEventTimeWindowVn(ev?.startsAt, ev?.endsAt, lang);
  const teamA = ev?.teamA?.trim() || '';
  const teamB = ev?.teamB?.trim() || '';

  const content = (
    <div className="ap-news-poster-dark relative flex h-full flex-col justify-between overflow-hidden rounded-[26px] border border-[#16422C]/40 text-white shadow-sm transition-shadow group-hover:shadow-xl">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src={cover}
          alt=""
          aria-hidden="true"
          loading="lazy"
          className="h-full w-full object-cover opacity-20 mix-blend-luminosity transition-transform duration-700 ease-out group-hover:scale-105"
        />
        <div className="ap-news-poster-grid absolute inset-0 opacity-60" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#0B1712]/70 via-[#0E2017]/85 to-[#0A1311]/95" />
      </div>

      <div className="relative z-10 flex flex-1 flex-col justify-between p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.08em] text-[#0B2217]">
              <Swords className="h-3 w-3" aria-hidden="true" />
              <span>{ev?.sportName || article.categoryLabel}</span>
            </span>
            <EventStatusBadge status={status} surface="dark" />
          </div>
          {dateParts && (
            <span className="ap-news-date-tile rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#E7F7D4]">
              {dateParts.day} {dateParts.month} · {dateParts.time}
            </span>
          )}
        </div>

        {/* Dedicated split matchup team lockup */}
        {teamA && teamB ? (
          <div
            className={`my-5 grid grid-cols-[1fr_auto_1fr] items-center gap-2.5 rounded-2xl border border-white/12 bg-black/25 p-3.5 backdrop-blur-xs sm:gap-4 sm:p-4 ${
              status === 'CANCELLED' ? 'opacity-70' : ''
            }`}
          >
            <div className="min-w-0 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-[#E7F7D4]/25 bg-[#16422C] text-sm font-bold tracking-tight text-[#E7F7D4]">
                {getTeamInitials(teamA, 'A')}
              </div>
              <div className="mt-2 line-clamp-2 text-xs font-bold leading-snug text-white sm:text-sm">
                {teamA}
              </div>
            </div>

            <div className="flex flex-col items-center">
              <span className="ap-news-vs-medallion flex h-9 min-w-9 px-2 whitespace-nowrap tabular-nums items-center justify-center rounded-full text-[11px] font-black tracking-wider">
                {matchScore(ev) ?? t('news.events.vsLabel')}
              </span>
              {ev?.format && (
                <span className="mt-1.5 max-w-[90px] truncate text-[10px] font-medium text-slate-300">
                  {ev.format}
                </span>
              )}
            </div>

            <div className="min-w-0 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl border border-white/20 bg-slate-800/90 text-sm font-bold tracking-tight text-white">
                {getTeamInitials(teamB, 'B')}
              </div>
              <div className="mt-2 line-clamp-2 text-xs font-bold leading-snug text-white sm:text-sm">
                {teamB}
              </div>
            </div>
          </div>
        ) : (
          <div className="my-4" />
        )}

        <div>
          <h3
            className={`font-semibold leading-snug tracking-tight text-white transition-colors group-hover:text-[#E7F7D4] ${
              featuredSpan ? 'text-xl sm:text-2xl' : 'text-base sm:text-lg'
            }`}
          >
            {article.title}
          </h3>
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-300">
            {article.sapo}
          </p>
        </div>

        <div className="mt-4 space-y-2.5 border-t border-white/12 pt-3.5 text-[11px] text-slate-300">
          <div className="min-w-0 space-y-1.5">
            {ev?.venueName && (
              <div className="flex items-start gap-1.5 font-medium text-white">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C7F284]" aria-hidden="true" />
                <span className="leading-snug">{ev.venueName}</span>
              </div>
            )}
            {timeWindow && (
              <div className="flex items-start gap-1.5 text-slate-300">
                <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="leading-relaxed tabular-nums">{timeWindow}</span>
              </div>
            )}
          </div>
          <div className="flex justify-end">
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/10 px-3 py-1 font-semibold text-[#E7F7D4] transition-colors group-hover:bg-[#E7F7D4] group-hover:text-[#0B2217]">
              <span>{t('news.viewEventDetail')}</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  if (!interactive) {
    return <article className="group h-full">{content}</article>;
  }

  return (
    <motion.article
      whileHover={prefersReduced ? undefined : { y: -3 }}
      transition={{ duration: 0.24, ease: EXPO_EASE }}
      className="group h-full"
    >
      <button
        type="button"
        onClick={() => onOpen(article)}
        className="ap-news-focus block h-full w-full cursor-pointer rounded-[26px] text-left"
      >
        {content}
      </button>
    </motion.article>
  );
};

export const TournamentPosterCard: React.FC<NewsCardProps> = ({
  article,
  onOpen,
  lang,
  nowMs = Date.now(),
  featuredSpan = false,
  interactive = true,
}) => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const ev = article.event;
  const status = deriveEventTemporalStatus(ev, nowMs);
  const cover = resolveArticleCover(article);
  const timeWindow = formatEventTimeWindowVn(ev?.startsAt, ev?.endsAt, lang);
  const prizeLabel = formatEventVnd(ev?.prizePoolVnd, lang);
  const feeLabel =
    ev?.participationFeeVnd === 0
      ? t('news.events.freeEntry')
      : formatEventVnd(ev?.participationFeeVnd, lang);

  const content = (
    <div className="flex h-full flex-col overflow-hidden rounded-[26px] border border-[#16422C]/20 bg-white shadow-xs transition-shadow group-hover:shadow-lg">
      <div className={`relative overflow-hidden bg-[#0F261A] ${featuredSpan ? 'h-56 sm:h-64' : 'h-48'}`}>
        <img
          src={cover}
          alt={article.title}
          loading="lazy"
          className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0B2217]/95 via-[#0B2217]/35 to-transparent" />

        <div className="absolute left-4 right-4 top-4 flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.07em] text-[#0B2217]">
              <Trophy className="h-3 w-3" aria-hidden="true" />
              <span>{ev?.sportName || article.categoryLabel}</span>
            </span>
            <EventStatusBadge status={status} surface="dark" />
          </div>
          {ev?.startsAt && <EventDateTile iso={ev.startsAt} lang={lang} variant="dark" />}
        </div>

        <div className="absolute bottom-3.5 left-4 right-4 flex flex-wrap items-center gap-2 text-[11px] font-medium text-white">
          {ev?.format && (
            <span className="rounded-lg bg-white/15 px-2.5 py-1 backdrop-blur-xs">
              {ev.format}
            </span>
          )}
          {ev?.skillLevel && (
            <span className="rounded-lg bg-white/15 px-2.5 py-1 backdrop-blur-xs">
              {ev.skillLevel}
            </span>
          )}
          {typeof ev?.capacity === 'number' && ev.capacity > 0 && (
            <span className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-2.5 py-1 backdrop-blur-xs tabular-nums">
              <Users className="h-3 w-3 text-[#E7F7D4]" aria-hidden="true" />
              {t('news.events.capacityValue', { count: ev.capacity })}
            </span>
          )}
        </div>
      </div>

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <h3
            className={`font-semibold leading-snug tracking-tight text-[#0F172A] transition-colors group-hover:text-[#16422C] ${
              featuredSpan ? 'text-xl sm:text-[22px]' : 'text-base sm:text-[17px]'
            }`}
          >
            {article.title}
          </h3>
          <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-neutral-600">
            {article.sapo}
          </p>

          {(prizeLabel || feeLabel) && (
            <div className="mt-3.5 flex flex-wrap gap-2 text-[11px]">
              {prizeLabel && (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-[#16422C]/20 bg-[#F4F8F4] px-2.5 py-1 font-bold text-[#16422C] tabular-nums">
                  <Award className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {t('news.events.prizePoolLabel')}: {prizeLabel}
                  </span>
                </div>
              )}
              {feeLabel && (
                <div className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-[#F8FAFC] px-2.5 py-1 font-semibold text-[#0F172A] tabular-nums">
                  <span>
                    {t('news.events.entryFeeLabel')}: {feeLabel}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="mt-4 space-y-2 border-t border-neutral-100 pt-3 text-[11px] text-neutral-500">
          {ev?.venueName && (
            <div className="flex items-start gap-1.5 font-semibold text-[#0F172A]">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#16422C]" aria-hidden="true" />
              <span className="leading-snug">{ev.venueName}</span>
            </div>
          )}
          <div className="flex items-start gap-1.5 text-neutral-600">
            <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden="true" />
            <span className="leading-relaxed tabular-nums">{timeWindow || article.publishedDate}</span>
          </div>
          <div className="flex justify-end pt-0.5">
            <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#16422C]">
              <span>{t('news.viewEventDetail')}</span>
              <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  if (!interactive) {
    return <article className="group h-full">{content}</article>;
  }

  return (
    <motion.article
      whileHover={prefersReduced ? undefined : { y: -3 }}
      transition={{ duration: 0.24, ease: EXPO_EASE }}
      className="group h-full"
    >
      <button
        type="button"
        onClick={() => onOpen(article)}
        className="ap-news-focus block h-full w-full cursor-pointer rounded-[26px] text-left"
      >
        {content}
      </button>
    </motion.article>
  );
};

export const SpotlightFeatureCard: React.FC<NewsCardProps> = ({
  article,
  onOpen,
  lang,
  nowMs = Date.now(),
  featuredSpan = false,
  interactive = true,
}) => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const ev = article.event;
  const status = ev ? deriveEventTemporalStatus(ev, nowMs) : null;
  const cover = resolveArticleCover(article);
  const timeWindow = ev ? formatEventTimeWindowVn(ev.startsAt, ev.endsAt, lang) : '';

  const content = (
    <div
      className={`relative flex h-full flex-col justify-between overflow-hidden rounded-[26px] border border-neutral-900/15 bg-[#0B1712] text-white shadow-sm transition-shadow group-hover:shadow-xl ${
        featuredSpan ? 'min-h-[340px]' : 'min-h-[300px]'
      }`}
    >
      <img
        src={cover}
        alt={article.title}
        loading="lazy"
        className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#08120E] via-[#0B1B14]/65 to-[#08120E]/30" />

      <div className="relative z-10 flex items-start justify-between gap-2 p-5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F7D4] px-3 py-1 text-[10.5px] font-bold uppercase tracking-[0.07em] text-[#0B2217]">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            <span>{ev?.sportName || article.categoryLabel}</span>
          </span>
          {status && <EventStatusBadge status={status} surface="dark" />}
        </div>
        {ev?.startsAt && <EventDateTile iso={ev.startsAt} lang={lang} variant="dark" />}
      </div>

      <div className="relative z-10 p-5 pt-10">
        {ev?.teamA && ev?.teamB && (
          <div className="mb-2 inline-flex flex-wrap items-center gap-1.5 rounded-full border border-white/20 bg-black/35 px-3 py-1 text-[11px] font-bold text-[#E7F7D4] backdrop-blur-xs">
            <span>{ev.teamA}</span>
            <span className="opacity-70">{matchScore(ev) ?? t('news.events.vsLabel')}</span>
            <span>{ev.teamB}</span>
          </div>
        )}
        <h3
          className={`font-semibold leading-snug tracking-tight text-white transition-colors group-hover:text-[#E7F7D4] ${
            featuredSpan ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'
          }`}
        >
          {article.title}
        </h3>
        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-slate-200">{article.sapo}</p>

        <div className="mt-4 space-y-2 border-t border-white/15 pt-3 text-[11px] text-slate-200">
          <div className="min-w-0 space-y-1">
            {ev?.venueName ? (
              <div className="flex items-start gap-1.5 font-semibold text-white">
                <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#C7F284]" aria-hidden="true" />
                <span className="leading-snug">{ev.venueName}</span>
              </div>
            ) : (
              <span>{article.authorName}</span>
            )}
            {timeWindow && (
              <div className="flex items-start gap-1.5 text-slate-300">
                <Calendar className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                <span className="leading-relaxed tabular-nums">{timeWindow}</span>
              </div>
            )}
          </div>
          <div className="flex justify-end">
            <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-[#E7F7D4]">
              <span>{ev ? t('news.viewEventDetail') : t('news.readFullArticle')}</span>
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  if (!interactive) {
    return <article className="group h-full">{content}</article>;
  }

  return (
    <motion.article
      whileHover={prefersReduced ? undefined : { y: -3 }}
      transition={{ duration: 0.24, ease: EXPO_EASE }}
      className="group h-full"
    >
      <button
        type="button"
        onClick={() => onOpen(article)}
        className="ap-news-focus-dark block h-full w-full cursor-pointer rounded-[26px] text-left"
      >
        {content}
      </button>
    </motion.article>
  );
};

export const EditorialArticleCard: React.FC<NewsCardProps> = ({
  article,
  onOpen,
  interactive = true,
}) => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const cover = resolveArticleCover(article);

  const content = (
    <div className="flex h-full flex-col justify-between overflow-hidden rounded-[24px] border border-neutral-200/85 bg-white shadow-2xs transition-shadow group-hover:shadow-md">
      <div>
        <div className="relative h-48 overflow-hidden bg-neutral-100">
          <img
            src={cover}
            alt={article.title}
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
          />
          <span className="absolute left-3.5 top-3.5 rounded-full bg-white/95 px-3 py-0.5 text-[10.5px] font-semibold text-[#16422C] backdrop-blur-xs">
            {article.categoryLabel}
          </span>
        </div>
        <div className="p-5">
          <h3 className="text-base font-semibold leading-snug text-[#0F172A] transition-colors group-hover:text-[#16422C] sm:text-[17px]">
            {article.title}
          </h3>
          <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-neutral-600">
            {article.sapo}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 px-5 py-3 text-[11px] text-neutral-500">
        <span className="truncate font-medium text-neutral-700">{article.authorName}</span>
        <span className="shrink-0 font-semibold text-[#16422C]">
          {t('news.minutesRead', { min: article.readMinutes })} →
        </span>
      </div>
    </div>
  );

  if (!interactive) {
    return <article className="group h-full">{content}</article>;
  }

  return (
    <motion.article
      whileHover={prefersReduced ? undefined : { y: -3 }}
      transition={{ duration: 0.24, ease: EXPO_EASE }}
      className="group h-full"
    >
      <button
        type="button"
        onClick={() => onOpen(article)}
        className="ap-news-focus block h-full w-full cursor-pointer rounded-[24px] text-left"
      >
        {content}
      </button>
    </motion.article>
  );
};

export const DynamicNewsCard: React.FC<NewsCardProps> = (props) => {
  const layout = resolveEffectiveLayout(props.article);
  if (layout === 'MATCHDAY') return <MatchdayFixtureCard {...props} />;
  if (layout === 'TOURNAMENT') return <TournamentPosterCard {...props} />;
  if (layout === 'SPOTLIGHT') return <SpotlightFeatureCard {...props} />;
  return <EditorialArticleCard {...props} />;
};

interface NewsHeroStageProps {
  article: NewsArticleItem;
  onOpen: (article: NewsArticleItem) => void;
  lang: string;
  nowMs?: number;
}

export const NewsHeroStage: React.FC<NewsHeroStageProps> = ({
  article,
  onOpen,
  lang,
  nowMs = Date.now(),
}) => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const layout = resolveEffectiveLayout(article);
  const ev = article.event;
  const cover = resolveArticleCover(article);
  const status = ev ? deriveEventTemporalStatus(ev, nowMs) : null;
  const timeWindow = ev ? formatEventTimeWindowVn(ev.startsAt, ev.endsAt, lang) : '';

  if (layout === 'MATCHDAY' && ev) {
    const teamA = ev.teamA?.trim() || '';
    const teamB = ev.teamB?.trim() || '';
    return (
      <motion.article
        initial={prefersReduced ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, ease: EXPO_EASE }}
        className="group h-full"
      >
        <button
          type="button"
          onClick={() => onOpen(article)}
          className="ap-news-focus-dark ap-news-poster-dark relative flex h-full w-full cursor-pointer flex-col justify-between overflow-hidden rounded-[28px] border border-[#16422C]/40 p-5 text-left text-white shadow-md transition-shadow hover:shadow-xl sm:p-8"
        >
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            <img
              src={cover}
              alt=""
              aria-hidden="true"
              className="h-full w-full object-cover opacity-25 mix-blend-luminosity transition-transform duration-700 ease-out group-hover:scale-105"
            />
            <div className="ap-news-poster-grid absolute inset-0 opacity-65" />
            <div className="absolute inset-0 bg-gradient-to-tr from-[#091510] via-[#0F241A]/85 to-[#0B1712]/65" />
          </div>

          <div className="relative z-10 flex flex-wrap items-start justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[#0B2217]">
                <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{ev.sportName || article.categoryLabel}</span>
              </span>
              {status && <EventStatusBadge status={status} surface="dark" />}
            </div>
            <EventDateTile iso={ev.startsAt} lang={lang} variant="dark" />
          </div>

          {teamA && teamB && (
            <div className="relative z-10 my-6 grid grid-cols-1 items-center gap-3 rounded-3xl border border-white/15 bg-black/30 p-4 backdrop-blur-xs sm:grid-cols-[1fr_auto_1fr] sm:gap-5 sm:p-6">
              <div className="flex items-center gap-3.5 sm:flex-col sm:text-center">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-[#E7F7D4]/30 bg-[#16422C] text-base font-bold text-[#E7F7D4] sm:h-14 sm:w-14 sm:text-lg">
                  {getTeamInitials(teamA, 'A')}
                </div>
                <div className="min-w-0 text-base font-bold leading-tight text-white sm:text-xl">
                  {teamA}
                </div>
              </div>

              <div className="flex items-center justify-center gap-2 sm:flex-col">
                <span className="ap-news-vs-medallion flex h-11 min-w-11 px-2 whitespace-nowrap tabular-nums items-center justify-center rounded-full text-xs font-black tracking-widest">
                  {matchScore(ev) ?? t('news.events.vsLabel')}
                </span>
                {ev.format && (
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#E7F7D4]/85">
                    {ev.format}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-3.5 sm:flex-col sm:text-center">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-slate-800/90 text-base font-bold text-white sm:h-14 sm:w-14 sm:text-lg">
                  {getTeamInitials(teamB, 'B')}
                </div>
                <div className="min-w-0 text-base font-bold leading-tight text-white sm:text-xl">
                  {teamB}
                </div>
              </div>
            </div>
          )}

          <div className="relative z-10">
            <h2 className="text-2xl font-semibold leading-tight tracking-[-0.02em] text-white transition-colors group-hover:text-[#E7F7D4] sm:text-[32px]">
              {article.title}
            </h2>
            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-200">
              {article.sapo}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4 text-xs text-slate-200">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                  <MapPin className="h-4 w-4 text-[#C7F284]" aria-hidden="true" />
                  <span>{ev.venueName}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums text-slate-300">
                  <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  <span>{timeWindow}</span>
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-4 py-2 text-xs font-bold text-[#0B2217] transition-colors group-hover:bg-white">
                <span>{t('news.viewEventDetail')}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
          </div>
        </button>
      </motion.article>
    );
  }

  if ((layout === 'TOURNAMENT' || layout === 'SPOTLIGHT') && ev) {
    const prizeLabel = formatEventVnd(ev.prizePoolVnd, lang);
    const feeLabel =
      ev.participationFeeVnd === 0
        ? t('news.events.freeEntry')
        : formatEventVnd(ev.participationFeeVnd, lang);

    return (
      <motion.article
        initial={prefersReduced ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.42, ease: EXPO_EASE }}
        className="group h-full"
      >
        <button
          type="button"
          onClick={() => onOpen(article)}
          className="ap-news-focus-dark relative flex h-full min-h-[400px] w-full cursor-pointer flex-col justify-between overflow-hidden rounded-[28px] border border-[#16422C]/30 bg-[#0B1D14] text-left text-white shadow-md transition-shadow hover:shadow-xl"
        >
          <img
            src={cover}
            alt={article.title}
            className="absolute inset-0 h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#08150F] via-[#0B2217]/70 to-[#08150F]/35" />

          <div className="relative z-10 flex flex-wrap items-start justify-between gap-3 p-5 sm:p-8">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[#0B2217]">
                {layout === 'TOURNAMENT' ? (
                  <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>{ev.sportName || article.categoryLabel}</span>
              </span>
              {status && <EventStatusBadge status={status} surface="dark" />}
            </div>
            <EventDateTile iso={ev.startsAt} lang={lang} variant="dark" />
          </div>

          <div className="relative z-10 p-5 pt-16 sm:p-8 sm:pt-20">
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-[#E7F7D4]">
              {ev.format && (
                <span className="rounded-lg border border-white/20 bg-black/35 px-2.5 py-1 backdrop-blur-xs">
                  {ev.format}
                </span>
              )}
              {ev.skillLevel && (
                <span className="rounded-lg border border-white/20 bg-black/35 px-2.5 py-1 backdrop-blur-xs">
                  {ev.skillLevel}
                </span>
              )}
              {prizeLabel && (
                <span className="inline-flex items-center gap-1 rounded-lg bg-[#E7F7D4] px-2.5 py-1 font-bold text-[#0B2217] tabular-nums">
                  <Award className="h-3.5 w-3.5" aria-hidden="true" />
                  {t('news.events.prizePoolLabel')}: {prizeLabel}
                </span>
              )}
              {feeLabel && (
                <span className="rounded-lg border border-white/20 bg-white/10 px-2.5 py-1 text-white tabular-nums backdrop-blur-xs">
                  {t('news.events.entryFeeLabel')}: {feeLabel}
                </span>
              )}
            </div>

            <h2 className="mt-3 text-2xl font-semibold leading-tight tracking-[-0.02em] text-white transition-colors group-hover:text-[#E7F7D4] sm:text-[34px]">
              {article.title}
            </h2>
            <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-slate-200">
              {article.sapo}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4 text-xs text-slate-200">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                  <MapPin className="h-4 w-4 text-[#C7F284]" aria-hidden="true" />
                  <span>{ev.venueName}</span>
                </span>
                <span className="inline-flex items-center gap-1.5 tabular-nums text-slate-300">
                  <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
                  <span>{timeWindow}</span>
                </span>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-4 py-2 text-xs font-bold text-[#0B2217] transition-colors group-hover:bg-white">
                <span>{t('news.viewEventDetail')}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </div>
          </div>
        </button>
      </motion.article>
    );
  }

  // Classic Editorial Hero
  return (
    <motion.article
      initial={prefersReduced ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, ease: EXPO_EASE }}
      className="group h-full"
    >
      <button
        type="button"
        onClick={() => onOpen(article)}
        className="ap-news-focus flex h-full w-full cursor-pointer flex-col overflow-hidden rounded-[28px] border border-neutral-200/85 bg-white text-left shadow-xs transition-shadow hover:shadow-lg"
      >
        <div className="relative h-56 w-full overflow-hidden bg-neutral-100 sm:h-80">
          <img
            src={cover}
            alt={article.title}
            className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-105"
          />
          <span className="absolute left-5 top-5 rounded-full bg-[#16422C] px-3.5 py-1 text-[11px] font-semibold text-[#E7F7D4]">
            {article.categoryLabel}
          </span>
        </div>
        <div className="flex flex-1 flex-col justify-between p-5 sm:p-8">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
              <strong className="text-[#0F172A]">{article.authorName}</strong>
              <span>•</span>
              <span>{article.publishedDate}</span>
              <span>•</span>
              <span>{t('news.minutesRead', { min: article.readMinutes })}</span>
            </div>
            <h2 className="mt-3 text-2xl font-semibold leading-tight tracking-tight text-[#0F172A] transition-colors group-hover:text-[#16422C] sm:text-[28px]">
              {article.title}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-neutral-600">{article.sapo}</p>
          </div>
          <div className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#16422C]">
            <span>{t('news.readFullArticle')}</span>
            <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </div>
        </div>
      </button>
    </motion.article>
  );
};

interface EventScheduleRailProps {
  events: NewsArticleItem[];
  fallbackArticles: NewsArticleItem[];
  onOpen: (article: NewsArticleItem) => void;
  onNavigate: (page: AppPageId) => void;
  lang: string;
  nowMs?: number;
}

export const EventScheduleRail: React.FC<EventScheduleRailProps> = ({
  events,
  fallbackArticles,
  onOpen,
  onNavigate,
  lang,
  nowMs = Date.now(),
}) => {
  const { t } = useTranslation();
  const hasEvents = events.length > 0;

  return (
    <aside className="flex h-full min-w-0 flex-col justify-between rounded-[28px] border border-neutral-200/85 bg-white p-5 sm:p-6">
      <div>
        <div className="flex items-center justify-between gap-2 border-b border-neutral-200 pb-3">
          <h2 className="text-xs font-bold uppercase tracking-[0.09em] text-[#0F172A]">
            {hasEvents ? t('news.events.scheduleRailTitle') : t('news.topReadsHeading')}
          </h2>
          <span className="text-[11px] font-medium text-neutral-500">
            {hasEvents ? t('news.events.scheduleRailSubtitle') : t('news.magazineLabel')}
          </span>
        </div>

        {hasEvents ? (
          <div className="mt-3 divide-y divide-neutral-100">
            {events.map((item) => {
              const ev = item.event!;
              const status = deriveEventTemporalStatus(ev, nowMs);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onOpen(item)}
                  className="ap-news-focus group flex w-full cursor-pointer items-start gap-3 py-3 text-left first:pt-1"
                >
                  <EventDateTile
                    iso={ev.startsAt}
                    lang={lang}
                    variant={status === 'ONGOING' || status === 'UPCOMING' ? 'lime' : 'light'}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[10.5px] font-bold uppercase tracking-wide text-[#16422C]">
                        {ev.sportName}
                      </span>
                      <EventStatusBadge status={status} surface="light" />
                    </div>
                    <h3 className="mt-1 line-clamp-2 text-xs font-semibold leading-snug text-[#0F172A] group-hover:text-[#16422C] group-hover:underline sm:text-[13px]">
                      {ev.teamA && ev.teamB ? `${ev.teamA} ${matchScore(ev) ?? 'vs'} ${ev.teamB}` : item.title}
                    </h3>
                    <div className="mt-1 flex items-center gap-1 truncate text-[11px] text-neutral-500">
                      <MapPin className="h-3 w-3 shrink-0 text-neutral-400" aria-hidden="true" />
                      <span className="truncate">{ev.venueName}</span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-4 divide-y divide-neutral-100">
            {fallbackArticles.slice(0, 5).map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpen(item)}
                className="ap-news-focus group flex w-full cursor-pointer items-start gap-3.5 py-3.5 text-left first:pt-1"
              >
                <span className="tabular-nums text-2xl font-bold leading-none text-neutral-300 transition-colors group-hover:text-[#16422C]">
                  0{idx + 1}
                </span>
                <div className="min-w-0">
                  <div className="text-[10.5px] font-semibold text-[#16422C]">
                    {item.categoryLabel}
                  </div>
                  <h3 className="mt-0.5 text-xs font-semibold leading-snug text-[#0F172A] group-hover:underline sm:text-[13px]">
                    {item.title}
                  </h3>
                  <div className="mt-1 text-[11px] text-neutral-400">
                    {t('news.minutesRead', { min: item.readMinutes })}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 rounded-2xl border border-[#16422C]/15 bg-[#F4F8F4] p-4 text-xs">
        <div className="font-semibold text-[#16422C]">{t('news.opsBannerTitle')}</div>
        <p className="mt-1 text-neutral-600">{t('news.opsBannerDesc')}</p>
        <button
          type="button"
          onClick={() => onNavigate('announcements')}
          className="ap-news-focus mt-2 inline-flex min-h-11 cursor-pointer items-center font-semibold text-[#0F172A] hover:underline sm:min-h-0"
        >
          {t('news.opsBannerCta')}
        </button>
      </div>
    </aside>
  );
};
