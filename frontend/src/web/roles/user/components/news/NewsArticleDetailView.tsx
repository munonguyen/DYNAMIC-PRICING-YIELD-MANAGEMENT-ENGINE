import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  Award,
  Ban,
  Building2,
  Calendar,
  Check,
  Clock,
  ExternalLink,
  Info,
  Link2,
  MapPin,
  Pencil,
  Phone,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import type { AppPageId, NewsArticleItem } from '@shared/types/marketplace';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import { TournamentEntry } from './TournamentEntry';
import { DemoBanner } from './NewsDemo';
import { EventDateTile, EventStatusBadge } from './NewsEventCards';
import {
  deriveEventTemporalStatus,
  formatEventDateTimeVn,
  formatEventTimeWindowVn,
  formatEventVnd,
  getTeamInitials,
  matchScore,
  isSafeExternalUrl,
  registrationOpen,
  resolveArticleCover,
  resolveEffectiveLayout,
} from './newsEventHelpers';

interface NewsArticleDetailViewProps {
  preview: boolean;
  article: NewsArticleItem;
  related: NewsArticleItem[];
  lang: string;
  nowMs: number;
  copiedLink: boolean;
  canEdit: boolean;
  cancelling?: boolean;
  actionNotice?: string;
  actionError?: string;
  onNavigate: (page: AppPageId) => void;
  onClose: () => void;
  onOpenArticle: (article: NewsArticleItem) => void;
  onCopyShareLink: (slug: string) => void;
  onEditArticle?: (article: NewsArticleItem) => void;
  onCancelEvent?: (article: NewsArticleItem) => Promise<void> | void;
}

export const NewsArticleDetailView: React.FC<NewsArticleDetailViewProps> = ({
  preview,
  article,
  related,
  lang,
  nowMs,
  copiedLink,
  canEdit,
  cancelling = false,
  actionNotice = '',
  actionError = '',
  onNavigate,
  onClose,
  onOpenArticle,
  onCopyShareLink,
  onEditArticle,
  onCancelEvent,
}) => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const [confirmCancel, setConfirmCancel] = useState(false);

  const ev = article.event ?? null;
  const layout = resolveEffectiveLayout(article);
  const cover = resolveArticleCover(article);
  const temporalStatus = ev ? deriveEventTemporalStatus(ev, nowMs) : null;
  const timeWindow = ev ? formatEventTimeWindowVn(ev.startsAt, ev.endsAt, lang) : '';
  const regDeadline = ev?.registrationDeadline
    ? formatEventDateTimeVn(ev.registrationDeadline, lang)
    : '';
  const entryFeeText =
    ev?.participationFeeVnd === 0
      ? t('news.events.freeEntry')
      : formatEventVnd(ev?.participationFeeVnd, lang);
  const prizePoolText = formatEventVnd(ev?.prizePoolVnd, lang);
  const safeRegUrl =
    ev?.registrationUrl && isSafeExternalUrl(ev.registrationUrl)
      ? ev.registrationUrl.trim()
      : null;
  const isEventEnded = temporalStatus === 'ENDED';
  const isRegistrationClosed = !ev || !registrationOpen(ev, nowMs);

  return (
    <article className="ap-news-shell bg-white pt-24 pb-20 sm:pt-28">
      <div className="mx-auto max-w-[1160px] px-4 sm:px-8">
        {preview && <DemoBanner />}
        {/* Breadcrumb & Back */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200/80 pb-4 text-xs">
          <div className="flex min-w-0 flex-wrap items-center gap-2 text-neutral-500">
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className="ap-news-focus cursor-pointer hover:text-[#0F172A]"
            >
              {t('news.breadcrumbHome')}
            </button>
            <span>/</span>
            <button
              type="button"
              onClick={onClose}
              className="ap-news-focus cursor-pointer hover:text-[#0F172A]"
            >
              {t('news.breadcrumbNews')}
            </button>
            <span>/</span>
            <span className="font-semibold text-[#16422C]">{article.categoryLabel}</span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="ap-news-focus inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-neutral-200 bg-[#F8FAFC] px-3.5 py-1.5 font-semibold text-[#0F172A] hover:border-neutral-400"
          >
            <span aria-hidden="true">←</span>
            <span>{t('news.backToNewsPage')}</span>
          </button>
        </div>

        {/* Action feedback / error banner in detail view */}
        {actionNotice && (
          <div
            role="status"
            className="mx-auto mt-5 max-w-5xl rounded-2xl border border-[#16422C]/25 bg-[#F4F8F4] px-4 py-3 text-xs font-semibold text-[#16422C]"
          >
            {actionNotice}
          </div>
        )}
        {actionError && (
          <div
            role="alert"
            className="mx-auto mt-5 max-w-5xl rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-800"
          >
            {actionError}
          </div>
        )}

        {/* Cancelled Event Alert Banner */}
        {ev && temporalStatus === 'CANCELLED' && (
          <div
            role="status"
            className="mx-auto mt-6 flex max-w-5xl items-start gap-3 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3.5 text-rose-950"
          >
            <Ban className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" aria-hidden="true" />
            <div className="space-y-0.5 text-xs">
              <div className="font-bold text-rose-900">
                {t('news.events.cancelledBannerTitle')}
              </div>
              <p className="leading-relaxed text-rose-800">
                {t('news.events.cancelledBannerDesc')}
              </p>
            </div>
          </div>
        )}

        {/* Layout-Aware Event Poster Header OR Classic Editorial Header */}
        {ev && (layout === 'MATCHDAY' || matchScore(ev)) ? (
          <motion.header
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.4, ease: EXPO_EASE }}
            className="ap-news-poster-dark relative mx-auto mt-6 max-w-5xl overflow-hidden rounded-[28px] border border-[#16422C]/40 p-5 text-white shadow-md sm:p-9"
          >
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              <img
                src={cover}
                alt=""
                aria-hidden="true"
                className="h-full w-full object-cover opacity-20 mix-blend-luminosity"
              />
              <div className="ap-news-poster-grid absolute inset-0 opacity-60" />
              <div className="absolute inset-0 bg-gradient-to-tr from-[#08130E] via-[#0F241A]/88 to-[#0B1712]/70" />
            </div>

            <div className="relative z-10">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[#0B2217]">
                    <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{ev.sportName}</span>
                  </span>
                  {temporalStatus && <EventStatusBadge status={temporalStatus} surface="dark" />}
                </div>
                <EventDateTile iso={ev.startsAt} lang={lang} variant="dark" />
              </div>

              {ev.teamA && ev.teamB && (
                <div className="my-6 grid grid-cols-1 items-center gap-4 rounded-3xl border border-white/15 bg-black/30 p-5 backdrop-blur-xs sm:grid-cols-[1fr_auto_1fr] sm:p-7">
                  <div className="flex items-center gap-3.5 sm:flex-col sm:text-center">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-[#E7F7D4]/30 bg-[#16422C] text-lg font-bold text-[#E7F7D4]">
                      {getTeamInitials(ev.teamA, 'A')}
                    </div>
                    <div className="min-w-0 text-lg font-bold text-white sm:text-2xl">
                      {ev.teamA}
                    </div>
                  </div>
                  <div className="flex items-center justify-center gap-2 sm:flex-col">
                    <span className="ap-news-vs-medallion flex h-12 min-w-12 px-2 whitespace-nowrap tabular-nums items-center justify-center rounded-full text-sm font-black tracking-widest">
                      {matchScore(ev) ?? t('news.events.vsLabel')}
                    </span>
                    {ev.format && (
                      <span className="text-[11px] font-semibold uppercase tracking-wide text-[#E7F7D4]">
                        {ev.format}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3.5 sm:flex-col sm:text-center">
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border border-white/25 bg-slate-800/90 text-lg font-bold text-white">
                      {getTeamInitials(ev.teamB, 'B')}
                    </div>
                    <div className="min-w-0 text-lg font-bold text-white sm:text-2xl">
                      {ev.teamB}
                    </div>
                  </div>
                </div>
              )}

              <h1 className="text-2xl font-semibold leading-tight tracking-[-0.025em] text-white sm:text-[40px]">
                {article.title}
              </h1>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-slate-200 sm:text-base">
                {article.sapo}
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4 text-xs text-slate-200">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                    <MapPin className="h-4 w-4 text-[#C7F284]" aria-hidden="true" />
                    <span>{[ev.venueName,ev.courtName].filter(Boolean).join(' · ')}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 tabular-nums">
                    <Calendar className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    <span>{timeWindow}</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onCopyShareLink(article.slug)}
                    className="ap-news-focus-dark inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-4 py-1.5 font-semibold text-white hover:bg-white hover:text-[#0F172A]"
                  >
                    {copiedLink ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedLink ? t('news.copiedLink') : t('news.copyLink')}</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.header>
        ) : (
          <>
            <motion.header
              initial={prefersReduced ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: EXPO_EASE }}
              className="mx-auto mt-8 max-w-5xl"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em] text-[#16422C]">
                  {ev?.sportName ? (
                    <>
                      <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {article.categoryLabel} · {ev.sportName}
                      </span>
                    </>
                  ) : (
                    <span>{article.categoryLabel}</span>
                  )}
                </span>
                {temporalStatus && <EventStatusBadge status={temporalStatus} surface="light" />}
              </div>

              <h1 className="mt-4 text-3xl font-semibold leading-[1.14] tracking-[-0.025em] text-[#0F172A] sm:text-[42px]">
                {article.title}
              </h1>

              <p className="mt-4 text-base font-medium leading-relaxed text-neutral-600 sm:text-lg">
                {article.sapo}
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-y border-neutral-200/80 py-4 text-xs">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#16422C] text-sm font-bold text-[#E7F7D4]">
                    {(ev?.organizerName || article.authorName).charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div className="font-semibold text-[#0F172A]">
                      {ev?.organizerName || article.authorName}
                    </div>
                    <div className="text-neutral-500">
                      {article.authorRole} • {t('news.publishedPrefix', { date: article.publishedDate })} •{' '}
                      {t('news.minutesRead', { min: article.readMinutes })}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => onCopyShareLink(article.slug)}
                  className="ap-news-focus inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-4 py-1.5 font-semibold text-[#0F172A] hover:border-neutral-400"
                >
                  {copiedLink ? (
                    <Check className="h-3.5 w-3.5 text-[#16422C]" aria-hidden="true" />
                  ) : (
                    <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copiedLink ? t('news.copiedLink') : t('news.copyLink')}</span>
                </button>
              </div>
            </motion.header>

            <motion.figure
              initial={prefersReduced ? false : { opacity: 0, scale: 0.99 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.45, delay: 0.06, ease: EXPO_EASE }}
              className="mx-auto mt-8 max-w-5xl overflow-hidden rounded-[26px] border border-neutral-200/70 bg-neutral-50"
            >
              <img
                src={cover}
                alt={article.title}
                className="max-h-[460px] w-full object-cover"
              />
              {article.imageCaption && (
                <figcaption className="px-5 py-3 text-xs italic text-neutral-500">
                  {article.imageCaption}
                </figcaption>
              )}
            </motion.figure>
          </>
        )}

        {/* Operator Quick Controls (only for owned articles/events) */}
        {canEdit && (onEditArticle || (ev && ev.status !== 'CANCELLED' && onCancelEvent)) && (
          <div className="mx-auto mt-6 max-w-5xl rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="font-semibold text-[#16422C]">
                {t('news.events.manage.heading')}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {onEditArticle && (
                  <button
                    type="button"
                    onClick={() => onEditArticle(article)}
                    className="ap-news-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-[#16422C]/30 bg-white px-4 py-1.5 font-semibold text-[#16422C] hover:bg-[#16422C] hover:text-white"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('news.events.manage.editBtn')}</span>
                  </button>
                )}
                {ev && ev.status !== 'CANCELLED' && onCancelEvent && !confirmCancel && (
                  <button
                    type="button"
                    onClick={() => setConfirmCancel(true)}
                    className="ap-news-focus inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-rose-300 bg-white px-4 py-1.5 font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    <Ban className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('news.events.manage.cancelEventBtn')}</span>
                  </button>
                )}
              </div>
            </div>

            {confirmCancel && ev && onCancelEvent && (
              <div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="font-medium text-rose-900">
                  {t('news.events.manage.confirmCancelPrompt')}
                </p>
                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={async () => {
                      await onCancelEvent(article);
                      setConfirmCancel(false);
                    }}
                    className="min-h-9 cursor-pointer rounded-full bg-rose-700 px-3.5 py-1.5 font-semibold text-white hover:bg-rose-800 disabled:opacity-55"
                  >
                    {cancelling
                      ? t('news.events.manage.cancellingBtn')
                      : t('news.events.manage.confirmCancelBtn')}
                  </button>
                  <button
                    type="button"
                    disabled={cancelling}
                    onClick={() => setConfirmCancel(false)}
                    className="min-h-9 cursor-pointer rounded-full border border-neutral-300 bg-white px-3.5 py-1.5 font-semibold text-neutral-700 hover:bg-neutral-50"
                  >
                    {t('news.events.manage.keepActiveBtn')}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Main Content + Event Fact Sheet / Related Sidebar */}
        <div className="mx-auto mt-10 grid max-w-5xl grid-cols-1 gap-10 lg:grid-cols-12">
          <div className="min-w-0 space-y-8 break-words lg:col-span-8">
            {article.keyTakeaways.length > 0 && (
              <div className="rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] p-5 sm:p-6">
                <div className="text-xs font-bold uppercase tracking-[0.1em] text-[#16422C]">
                  {t('news.takeawaysTitle')}
                </div>
                <ul className="mt-3 space-y-2 text-sm text-[#0F172A]">
                  {article.keyTakeaways.map((point, idx) => (
                    <li key={idx} className="flex items-start gap-2.5">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#16422C]" />
                      <span className="leading-relaxed">{point}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {article.sections.map((section, idx) => (
              <section key={idx} className="space-y-3.5">
                {section.heading && (
                  <h2 className="text-xl font-semibold tracking-tight text-[#0F172A] sm:text-2xl">
                    {section.heading}
                  </h2>
                )}
                {section.paragraphs.map((p, pIdx) => (
                  <p key={pIdx} className="text-[15.5px] leading-[1.85] text-neutral-700">
                    {p}
                  </p>
                ))}

                {idx === 0 && article.pullQuote && article.pullQuote.trim() && (
                  <blockquote className="my-6 rounded-r-2xl border-l-4 border-[#16422C] bg-[#F8FAFC] p-5 text-base font-medium italic leading-relaxed text-[#0F172A]">
                    “{article.pullQuote}”
                  </blockquote>
                )}
              </section>
            ))}

            {article.ctaLabel && article.ctaTargetPage && (
              <div className="flex flex-col justify-between gap-4 rounded-2xl bg-[#0F172A] p-6 text-white sm:flex-row sm:items-center">
                <div>
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#E7F7D4]">
                    {t('news.ctaEyebrow')}
                  </div>
                  <div className="mt-1 text-base font-semibold">{t('news.ctaHeading')}</div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(article.ctaTargetPage!)}
                  className="ap-news-focus-dark min-h-11 shrink-0 cursor-pointer rounded-full bg-[#E7F7D4] px-5 py-2.5 text-xs font-semibold text-[#0B2217] transition-colors hover:bg-white"
                >
                  {article.ctaLabel}
                </button>
              </div>
            )}
          </div>

          <aside className="space-y-5 self-start lg:sticky lg:top-24 lg:col-span-4">
            {/* Authoritative Event Fact Sheet */}
            {ev && (
              <div className="overflow-hidden rounded-[24px] border border-[#16422C]/25 bg-white shadow-xs">
                <div className="flex items-center justify-between gap-2 bg-[#16422C] px-5 py-3.5 text-white">
                  <span className="text-xs font-bold uppercase tracking-[0.09em] text-[#E7F7D4]">
                    {t('news.events.factSheetHeading')}
                  </span>
                  {temporalStatus && <EventStatusBadge status={temporalStatus} surface="dark" />}
                </div>

                <dl className="divide-y divide-neutral-100 px-5 py-2 text-xs">
                  <div className="py-3">
                    <dt className="flex items-center gap-1.5 font-semibold text-neutral-500">
                      <Calendar className="h-3.5 w-3.5 text-[#16422C]" aria-hidden="true" />
                      <span>{t('news.events.scheduleLabel')}</span>
                    </dt>
                    <dd className="mt-1 font-semibold text-[#0F172A] tabular-nums">
                      {timeWindow}
                    </dd>
                    <dd className="mt-0.5 text-[11px] text-neutral-500">
                      {t('news.events.timezoneNote')}
                    </dd>
                  </div>

                  {regDeadline && (
                    <div className="py-3">
                      <dt className="flex items-center gap-1.5 font-semibold text-neutral-500">
                        <Clock className="h-3.5 w-3.5 text-[#16422C]" aria-hidden="true" />
                        <span>{t('news.events.registrationDeadlineLabel')}</span>
                      </dt>
                      <dd className="mt-1 font-semibold text-[#0F172A] tabular-nums">
                        {regDeadline}
                      </dd>
                    </div>
                  )}

                  <div className="py-3">
                    <dt className="flex items-center gap-1.5 font-semibold text-neutral-500">
                      <MapPin className="h-3.5 w-3.5 text-[#16422C]" aria-hidden="true" />
                      <span>{t('news.events.venueLabel')}</span>
                    </dt>
                    <dd className="mt-1 font-semibold text-[#0F172A]">{[ev.venueName,ev.courtName].filter(Boolean).join(' · ')}</dd>
                    {ev.venueAddress && (
                      <dd className="mt-0.5 leading-relaxed text-neutral-600">
                        {ev.venueAddress}
                      </dd>
                    )}
                  </div>

                  <div className="py-3">
                    <dt className="flex items-center gap-1.5 font-semibold text-neutral-500">
                      <Building2 className="h-3.5 w-3.5 text-[#16422C]" aria-hidden="true" />
                      <span>{t('news.events.organizerLabel')}</span>
                    </dt>
                    <dd className="mt-1 font-semibold text-[#0F172A]">{ev.organizerName}</dd>
                  </div>

                  <div className="grid grid-cols-2 gap-3 py-3">
                    <div>
                      <dt className="font-semibold text-neutral-500">
                        {t('news.events.sportLabel')}
                      </dt>
                      <dd className="mt-1 font-semibold text-[#0F172A]">{ev.sportName}</dd>
                    </div>
                    {ev.format && (
                      <div>
                        <dt className="font-semibold text-neutral-500">
                          {t('news.events.formatLabel')}
                        </dt>
                        <dd className="mt-1 font-semibold text-[#0F172A]">{ev.format}</dd>
                      </div>
                    )}
                    {ev.skillLevel && (
                      <div>
                        <dt className="font-semibold text-neutral-500">
                          {t('news.events.skillLevelLabel')}
                        </dt>
                        <dd className="mt-1 font-semibold text-[#0F172A]">{ev.skillLevel}</dd>
                      </div>
                    )}
                    {typeof ev.capacity === 'number' && ev.capacity > 0 && (
                      <div>
                        <dt className="flex items-center gap-1 font-semibold text-neutral-500">
                          <Users className="h-3 w-3" aria-hidden="true" />
                          <span>{t('news.events.capacityLabel')}</span>
                        </dt>
                        <dd className="mt-1 font-semibold text-[#0F172A] tabular-nums">
                          {ev.registration ? t('news.cup.places',{used:ev.registered ?? 0,total:ev.capacity}) : t('news.events.capacityValue', { count: ev.capacity })}
                        </dd>
                      </div>
                    )}
                  </div>

                  {(entryFeeText || prizePoolText) && (
                    <div className="grid grid-cols-1 gap-3 py-3 sm:grid-cols-2 lg:grid-cols-1">
                      {entryFeeText && (
                        <div>
                          <dt className="font-semibold text-neutral-500">
                            {t('news.events.entryFeeLabel')}
                          </dt>
                          <dd className="mt-1 text-sm font-bold text-[#0F172A] tabular-nums">
                            {entryFeeText}
                          </dd>
                        </div>
                      )}
                      {prizePoolText && (
                        <div>
                          <dt className="flex items-center gap-1 font-semibold text-neutral-500">
                            <Award className="h-3.5 w-3.5 text-[#16422C]" aria-hidden="true" />
                            <span>{t('news.events.prizePoolLabel')}</span>
                          </dt>
                          <dd className="mt-1 text-sm font-bold text-[#16422C] tabular-nums">
                            {prizePoolText}
                          </dd>
                        </div>
                      )}
                    </div>
                  )}

                  {ev.contactPhone && (
                    <div className="py-3">
                      <dt className="flex items-center gap-1.5 font-semibold text-neutral-500">
                        <Phone className="h-3.5 w-3.5 text-[#16422C]" aria-hidden="true" />
                        <span>{t('news.events.contactPhoneLabel')}</span>
                      </dt>
                      <dd className="mt-1 font-mono text-sm font-bold text-[#0F172A]">
                        {ev.contactPhone}
                      </dd>
                      <dd className="mt-0.5 text-[11px] text-neutral-500">
                        {t('news.events.contactPhoneHint')}
                      </dd>
                    </div>
                  )}
                </dl>

                {ev.registration && article.category === 'TOURNAMENT' && (
                  <div className="p-5"><TournamentEntry item={article} lang={lang} preview={preview} detail /></div>
                )}
                {!preview && safeRegUrl && temporalStatus !== 'CANCELLED' && (
                  <div className="border-t border-neutral-100 bg-[#FAFBF9] px-5 py-4">
                    {isRegistrationClosed ? (
                      <>
                        <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-[0.06em] text-neutral-700">
                          <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>
                            {isEventEnded
                              ? t('news.events.statuses.ENDED')
                              : t('news.events.registrationClosedBadge')}
                          </span>
                        </div>
                        <a
                          href={safeRegUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ap-news-focus flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-neutral-300 bg-white px-4 py-2.5 text-center text-xs font-semibold text-[#0F172A] transition-colors hover:border-[#16422C] hover:text-[#16422C]"
                        >
                          <span>{t('news.events.externalInfoBtn')}</span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </a>
                        <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
                          {isEventEnded
                            ? t('news.events.externalInfoEndedHint')
                            : t('news.events.externalInfoClosedHint')}
                        </p>
                      </>
                    ) : (
                      <>
                        <a
                          href={safeRegUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ap-news-focus flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#16422C] px-4 py-2.5 text-center text-xs font-semibold text-white transition-colors hover:bg-[#0F172A]"
                        >
                          <span>{t('news.events.externalRegBtn')}</span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </a>
                        <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
                          {t('news.events.externalRegHint')}
                        </p>
                      </>
                    )}
                  </div>
                )}

                <div className="flex items-start gap-2 border-t border-neutral-100 bg-amber-50/70 px-5 py-3 text-[11px] leading-relaxed text-amber-950">
                  <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-800" aria-hidden="true" />
                  <span>{t('news.events.noBookingDisclaimer')}</span>
                </div>
              </div>
            )}

            {/* Related Reads */}
            {related.length > 0 && (
              <div className="space-y-4 rounded-2xl border border-neutral-200 bg-[#F8FAFC] p-5">
                <h3 className="border-b border-neutral-200 pb-2.5 text-sm font-semibold text-[#0F172A]">
                  {t('news.relatedTitle')}
                </h3>
                <div className="space-y-4">
                  {related.map((rel) => (
                    <button
                      key={rel.id}
                      type="button"
                      onClick={() => onOpenArticle(rel)}
                      className="ap-news-focus group block w-full cursor-pointer text-left"
                    >
                      <div className="text-[10.5px] font-semibold uppercase tracking-wide text-[#16422C]">
                        {rel.categoryLabel}
                      </div>
                      <div className="mt-1 text-xs font-semibold leading-snug text-[#0F172A] group-hover:text-[#16422C] group-hover:underline sm:text-[13px]">
                        {rel.title}
                      </div>
                      <div className="mt-1 text-[11px] text-neutral-400">
                        {rel.publishedDate} • {t('news.minutesRead', { min: rel.readMinutes })}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {ev && temporalStatus === 'ENDED' && (
              <div className="flex items-center gap-2 rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-600">
                <AlertTriangle className="h-4 w-4 shrink-0 text-neutral-500" aria-hidden="true" />
                <span>{t('news.events.statuses.ENDED')}</span>
              </div>
            )}
          </aside>
        </div>
      </div>
    </article>
  );
};
