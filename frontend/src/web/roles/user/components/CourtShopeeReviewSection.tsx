import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  Camera,
  CheckCircle2,
  Flag,
  ImagePlus,
  MessageSquareReply,
  ShieldCheck,
  Sparkles,
  Star,
  ThumbsUp,
  X,
} from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type {
  CourtRatingSummary,
  CourtReviewItem,
  EligibleBookingForReview,
} from '@shared/types/marketplace';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { EXPO_EASE, ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { describeSystemError } from '@shared/utils/systemMessages';
import { useDynamicTranslatedLookup } from '@shared/i18n/dynamicTranslator';

interface CourtShopeeReviewSectionProps {
  groupId: string;
  groupName: string;
  isAuthenticated: boolean;
  onRequireLogin?: () => void;
  defaultOpenComposerReservationId?: string | null;
}

type ReviewFilterKey =
  | 'ALL'
  | 'STAR_5'
  | 'STAR_4'
  | 'STAR_3'
  | 'STAR_2'
  | 'STAR_1'
  | 'HAS_COMMENT'
  | 'HAS_MEDIA'
  | 'HAS_REPLY';

const SAMPLE_COURT_PHOTOS = [
  '/images/real-pickleball-outdoor.jpg',
  '/images/real-pickleball-net.jpg',
  '/images/real-pickleball-indoor.jpg',
  '/images/court-badminton-arena.jpg',
];

function StarRow({
  rating,
  ariaLabel,
  size = 'sm',
}: {
  rating: number;
  ariaLabel: string;
  size?: 'sm' | 'md' | 'lg';
}) {
  const cls = size === 'lg' ? 'h-5 w-5' : size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';
  const rounded = Math.round(rating * 2) / 2;
  return (
    <div className="inline-flex items-center gap-0.5" aria-label={ariaLabel}>
      {[1, 2, 3, 4, 5].map((i) => {
        const filled = rounded >= i - 0.25;
        return (
          <Star
            key={i}
            className={`${cls} ${filled ? 'fill-amber-400 text-amber-400' : 'fill-neutral-200 text-neutral-200'}`}
          />
        );
      })}
    </div>
  );
}

function InteractiveStarPicker({
  label,
  value,
  onChange,
  descriptors,
  getStarAria,
}: {
  label: string;
  value: number;
  onChange: (next: number) => void;
  descriptors: string[];
  getStarAria: (star: number) => string;
}) {
  const [hovered, setHovered] = useState<number>(0);
  const shown = hovered || value;

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-neutral-200/80 bg-white px-3.5 py-2.5">
      <span className="text-xs font-semibold text-[#0F172A]">{label}</span>
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-1" onMouseLeave={() => setHovered(0)}>
          {[1, 2, 3, 4, 5].map((star) => (
            <button
              key={star}
              type="button"
              onMouseEnter={() => setHovered(star)}
              onClick={() => onChange(star)}
              className="cursor-pointer p-0.5 transition-transform hover:scale-110"
              aria-label={getStarAria(star)}
            >
              <Star
                className={`h-5 w-5 ${
                  shown >= star ? 'fill-amber-400 text-amber-400' : 'fill-neutral-100 text-neutral-300'
                }`}
              />
            </button>
          ))}
        </div>
        <span className="min-w-[82px] text-right text-[11px] font-semibold text-amber-700">
          {descriptors[shown - 1] ?? ''}
        </span>
      </div>
    </div>
  );
}

export const CourtShopeeReviewSection: React.FC<CourtShopeeReviewSectionProps> = ({
  groupId,
  groupName,
  isAuthenticated,
  onRequireLogin,
  defaultOpenComposerReservationId = null,
}) => {
  const { t, i18n } = useTranslation();
  const currentLang = i18n.resolvedLanguage || i18n.language || 'vi';
  const dateLocale = currentLang.toLowerCase().startsWith('en') ? 'en-US' : 'vi-VN';

  const quickReviewTags = useMemo(() => {
    const raw = t('reviews.quickTags', { returnObjects: true });
    return Array.isArray(raw) ? (raw as string[]) : [];
  }, [t]);

  const starDescriptors = useMemo(() => {
    const raw = t('reviews.descriptors', { returnObjects: true });
    return Array.isArray(raw) ? (raw as string[]) : ['', '', '', '', ''];
  }, [t]);

  const prefersReduced = useReducedMotion();
  const [filterKey, setFilterKey] = useState<ReviewFilterKey>('ALL');
  const [summary, setSummary] = useState<CourtRatingSummary | null>(null);
  const [reviews, setReviews] = useState<CourtReviewItem[]>([]);
  const dynamicReviewTexts = useMemo(
    () =>
      reviews.flatMap((rev) => [
        rev.commentText,
        rev.lessorReply,
        ...(rev.quickTags ?? []),
      ]),
    [reviews]
  );
  const dynTr = useDynamicTranslatedLookup(dynamicReviewTexts);
  const [eligibleBookings, setEligibleBookings] = useState<EligibleBookingForReview[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [composerOpen, setComposerOpen] = useState(Boolean(defaultOpenComposerReservationId));
  const [selectedReservationId, setSelectedReservationId] = useState<string>(
    defaultOpenComposerReservationId ?? ''
  );
  const [overallRating, setOverallRating] = useState(5);
  const [surfaceRating, setSurfaceRating] = useState(5);
  const [lightingRating, setLightingRating] = useState(5);
  const [serviceRating, setServiceRating] = useState(5);
  const [selectedTags, setSelectedTags] = useState<string[]>(() =>
    [quickReviewTags[0], quickReviewTags[3]].filter(Boolean)
  );
  const [commentText, setCommentText] = useState('');
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [customPhotoUrl, setCustomPhotoUrl] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [reportTargetId, setReportTargetId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('LANGUAGE_ABUSE');
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);

  const filterParams = useMemo(() => {
    switch (filterKey) {
      case 'STAR_5':
        return { star: 5 };
      case 'STAR_4':
        return { star: 4 };
      case 'STAR_3':
        return { star: 3 };
      case 'STAR_2':
        return { star: 2 };
      case 'STAR_1':
        return { star: 1 };
      case 'HAS_COMMENT':
        return { hasComment: true };
      case 'HAS_MEDIA':
        return { hasMedia: true };
      case 'HAS_REPLY':
        return { hasReply: true };
      default:
        return {};
    }
  }, [filterKey]);

  const loadInitialFeed = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const feed = await marketplaceApi.getGroupReviews(
          groupId,
          { ...filterParams, limit: 8 },
          signal
        );
        if (signal?.aborted) return;
        setSummary(feed.summary);
        setReviews(feed.items);
        setNextCursor(feed.nextCursor);
        setEligibleBookings(feed.eligibleBookings ?? []);
        const firstUnreviewed = (feed.eligibleBookings ?? []).find((b) => !b.alreadyReviewed);
        if (firstUnreviewed && !selectedReservationId) {
          setSelectedReservationId(firstUnreviewed.reservationId);
        }
      } catch (err) {
        if (!signal?.aborted) {
          setError(describeSystemError(err, t('reviews.errors.loadFailed')).message);
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [groupId, filterParams, selectedReservationId, currentLang, t]
  );

  useEffect(() => {
    const controller = new AbortController();
    void loadInitialFeed(controller.signal);
    return () => controller.abort();
  }, [loadInitialFeed]);

  const unreviewedBookings = useMemo(
    () => eligibleBookings.filter((b) => !b.alreadyReviewed),
    [eligibleBookings]
  );

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const more = await marketplaceApi.getGroupReviews(groupId, {
        ...filterParams,
        cursor: nextCursor,
        limit: 8,
      });
      setReviews((prev) => [...prev, ...more.items]);
      setNextCursor(more.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleToggleHelpful = async (reviewId: string) => {
    if (!isAuthenticated) {
      onRequireLogin?.();
      return;
    }
    try {
      const res = await marketplaceApi.toggleReviewHelpful(reviewId);
      setReviews((prev) =>
        prev.map((item) =>
          item.id === reviewId
            ? { ...item, viewerHelpful: res.helpful, helpfulCount: res.helpfulCount }
            : item
        )
      );
    } catch (err) {
      setToast(describeSystemError(err, t('reviews.errors.helpfulFailed')).message);
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedReservationId) {
      setSubmitError(t('reviews.errors.selectBookingRequired'));
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const created = await marketplaceApi.submitCourtReview(groupId, {
        reservationId: selectedReservationId,
        overallRating,
        surfaceRating,
        lightingRating,
        serviceRating,
        quickTags: selectedTags,
        commentText: commentText.trim(),
        mediaUrls,
        anonymous,
      });
      setReviews((prev) => [created, ...prev]);
      setComposerOpen(false);
      setCommentText('');
      setMediaUrls([]);
      setToast(t('reviews.errors.submitSuccess'));
      await loadInitialFeed();
    } catch (err) {
      setSubmitError(describeSystemError(err, t('reviews.errors.submitFailed')).message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReport = async () => {
    if (!reportTargetId) return;
    setReporting(true);
    try {
      await marketplaceApi.submitContentReport({
        targetType: 'REVIEW',
        targetId: reportTargetId,
        reasonCode: reportReason,
        details: reportDetails.trim() || undefined,
      });
      setReportTargetId(null);
      setReportDetails('');
      setToast(t('reviews.errors.reportSuccess'));
    } catch (err) {
      setToast(describeSystemError(err, t('reviews.errors.reportFailed')).message);
    } finally {
      setReporting(false);
    }
  };

  const starCounts: { star: number; count: number; filter: ReviewFilterKey }[] = [
    { star: 5, count: summary?.star5Count ?? 0, filter: 'STAR_5' },
    { star: 4, count: summary?.star4Count ?? 0, filter: 'STAR_4' },
    { star: 3, count: summary?.star3Count ?? 0, filter: 'STAR_3' },
    { star: 2, count: summary?.star2Count ?? 0, filter: 'STAR_2' },
    { star: 1, count: summary?.star1Count ?? 0, filter: 'STAR_1' },
  ];

  const totalCount = summary?.totalCount ?? 0;

  return (
    <ScrollReveal
      delay={0.06}
      className="rounded-[28px] border border-neutral-200/90 bg-white p-5 sm:p-7 shadow-[0_14px_40px_rgba(15,23,42,0.04)] space-y-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
            <ShieldCheck className="h-3.5 w-3.5" />
            {t('reviews.badge')}
          </div>
          <h3 className="mt-2 text-lg sm:text-xl font-bold text-[#0F172A]">
            {t('reviews.heading', { group: groupName })}
          </h3>
        </div>

        {isAuthenticated ? (
          unreviewedBookings.length > 0 ? (
            <ActionButton
              variant="forest"
              size="sm"
              onClick={() => setComposerOpen((v) => !v)}
            >
              <Star className="mr-1.5 h-3.5 w-3.5 fill-amber-300 text-amber-300" />
              {composerOpen
                ? t('reviews.closeComposer')
                : t('reviews.writeReview', { count: unreviewedBookings.length })}
            </ActionButton>
          ) : (
            <span className="rounded-full border border-neutral-200 bg-neutral-50 px-3 py-1.5 text-[11px] font-medium text-neutral-600">
              {t('reviews.eligibleOnlyHint')}
            </span>
          )
        ) : (
          <ActionButton variant="outline" size="sm" onClick={onRequireLogin}>
            {t('reviews.loginToReview')}
          </ActionButton>
        )}
      </div>

      {toast && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-900">
          <span>{toast}</span>
          <button type="button" onClick={() => setToast(null)} className="text-emerald-700 hover:underline">
            {t('reviews.closeBtn')}
          </button>
        </div>
      )}

      <div className="rounded-[24px] border border-[#16422C]/15 bg-gradient-to-br from-[#F7FBF7] via-[#F3F9F4] to-[#EBF5ED] p-5 sm:p-6">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-5 flex flex-col sm:flex-row sm:items-center gap-5 border-b lg:border-b-0 lg:border-r border-[#16422C]/12 pb-5 lg:pb-0 lg:pr-6">
            <div className="text-left sm:min-w-[140px]">
              <div className="flex items-baseline gap-1">
                <span className="text-4xl sm:text-[42px] font-extrabold tracking-tight tabular-nums text-[#16422C]">
                  {totalCount > 0 ? (summary?.avgRating ?? 0).toFixed(1) : '—'}
                </span>
                <span className="text-sm font-semibold text-neutral-500">/ 5</span>
              </div>
              <div className="mt-1.5">
                <StarRow
                  rating={summary?.avgRating ?? 0}
                  ariaLabel={t('reviews.starRowAria', { rating: summary?.avgRating ?? 0 })}
                  size="lg"
                />
              </div>
              <div className="mt-1.5 text-xs font-medium text-neutral-600">
                {t('reviews.verifiedCount', { count: totalCount.toLocaleString(dateLocale) })}
              </div>
            </div>

            <div className="flex-1 space-y-1.5">
              {starCounts.map((row) => {
                const pct = totalCount > 0 ? Math.round((row.count / totalCount) * 100) : 0;
                const active = filterKey === row.filter;
                return (
                  <button
                    key={row.star}
                    type="button"
                    onClick={() => setFilterKey(active ? 'ALL' : row.filter)}
                    className={`flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-0.5 text-[11px] transition ${
                      active ? 'bg-white shadow-xs font-bold text-[#16422C]' : 'hover:bg-white/60 text-neutral-600'
                    }`}
                  >
                    <span className="w-9 text-left font-medium">
                      {t('reviews.starCountLabel', { star: row.star })}
                    </span>
                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/80 border border-neutral-200/70">
                      <motion.div
                        initial={prefersReduced ? false : { width: 0 }}
                        animate={{ width: `${pct}%` }}
                        transition={{ duration: 0.45, ease: EXPO_EASE }}
                        className="h-full rounded-full bg-gradient-to-r from-amber-400 to-amber-500"
                      />
                    </div>
                    <span className="w-8 text-right tabular-nums text-neutral-500">{row.count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { label: t('reviews.subSurface'), val: summary?.avgSurface ?? 0 },
                { label: t('reviews.subLighting'), val: summary?.avgLighting ?? 0 },
                { label: t('reviews.subService'), val: summary?.avgService ?? 0 },
              ].map((metric) => (
                <div
                  key={metric.label}
                  className="min-w-0 rounded-2xl border border-white bg-white/85 px-2 py-2.5 shadow-2xs sm:px-3"
                >
                  <div className="min-h-[2.75em] text-[11px] font-medium leading-snug text-neutral-500 sm:min-h-0">{metric.label}</div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <span className="text-base font-bold tabular-nums text-[#0F172A]">
                      {totalCount > 0 ? metric.val.toFixed(1) : '—'}
                    </span>
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                  </div>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'ALL', label: t('reviews.filterAll', { count: totalCount }) },
                  { id: 'STAR_5', label: t('reviews.filterStar5', { count: summary?.star5Count ?? 0 }) },
                  { id: 'STAR_4', label: t('reviews.filterStar4', { count: summary?.star4Count ?? 0 }) },
                  { id: 'STAR_3', label: t('reviews.filterStar3', { count: summary?.star3Count ?? 0 }) },
                  { id: 'HAS_COMMENT', label: t('reviews.filterComment', { count: summary?.withCommentCount ?? 0 }) },
                  { id: 'HAS_MEDIA', label: t('reviews.filterMedia', { count: summary?.withMediaCount ?? 0 }) },
                  { id: 'HAS_REPLY', label: t('reviews.filterReply', { count: summary?.withReplyCount ?? 0 }) },
                ] as { id: ReviewFilterKey; label: string }[]
              ).map((pill) => {
                const active = filterKey === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setFilterKey(pill.id)}
                    className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? 'border-[#16422C] bg-[#16422C] text-white shadow-xs'
                        : 'border-neutral-200 bg-white text-neutral-700 hover:border-[#16422C]/40'
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {composerOpen && unreviewedBookings.length > 0 && (
          <motion.form
            onSubmit={handleSubmitReview}
            initial={prefersReduced ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden rounded-[24px] border border-[#16422C]/25 bg-[#F8FBF8] p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#16422C]" />
                <h4 className="text-sm font-bold text-[#0F172A]">{t('reviews.composerTitle')}</h4>
              </div>
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className="rounded-full p-1 text-neutral-400 hover:bg-white hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {submitError && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                {submitError}
              </div>
            )}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="block text-xs">
                <span className="font-semibold text-neutral-700">{t('reviews.selectBookingLabel')}</span>
                <select
                  value={selectedReservationId}
                  onChange={(e) => setSelectedReservationId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-medium text-[#0F172A]"
                >
                  {unreviewedBookings.map((b) => (
                    <option key={b.reservationId} value={b.reservationId}>
                      {b.unitNumber} · {new Date(b.slotStart).toLocaleString(dateLocale)} ({b.status})
                    </option>
                  ))}
                </select>
              </label>

              <div className="flex items-end pb-1.5">
                <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-neutral-200 bg-white px-3.5 py-2 text-xs font-medium text-neutral-700">
                  <input
                    type="checkbox"
                    checked={anonymous}
                    onChange={(e) => setAnonymous(e.target.checked)}
                    className="h-4 w-4 accent-[#16422C]"
                  />
                  {t('reviews.anonymousLabel')}
                </label>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <InteractiveStarPicker
                label={t('reviews.ratingOverall')}
                value={overallRating}
                onChange={setOverallRating}
                descriptors={starDescriptors}
                getStarAria={(star) =>
                  t('reviews.pickStarAria', { star, label: t('reviews.ratingOverall') })
                }
              />
              <InteractiveStarPicker
                label={t('reviews.ratingSurface')}
                value={surfaceRating}
                onChange={setSurfaceRating}
                descriptors={starDescriptors}
                getStarAria={(star) =>
                  t('reviews.pickStarAria', { star, label: t('reviews.ratingSurface') })
                }
              />
              <InteractiveStarPicker
                label={t('reviews.ratingLighting')}
                value={lightingRating}
                onChange={setLightingRating}
                descriptors={starDescriptors}
                getStarAria={(star) =>
                  t('reviews.pickStarAria', { star, label: t('reviews.ratingLighting') })
                }
              />
              <InteractiveStarPicker
                label={t('reviews.ratingService')}
                value={serviceRating}
                onChange={setServiceRating}
                descriptors={starDescriptors}
                getStarAria={(star) =>
                  t('reviews.pickStarAria', { star, label: t('reviews.ratingService') })
                }
              />
            </div>

            <div>
              <div className="mb-1.5 text-xs font-semibold text-neutral-700">{t('reviews.tagsLabel')}</div>
              <div className="flex flex-wrap gap-1.5">
                {quickReviewTags.map((tag) => {
                  const chosen = selectedTags.includes(tag);
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() =>
                        setSelectedTags((prev) =>
                          chosen ? prev.filter((item) => item !== tag) : [...prev, tag].slice(0, 6)
                        )
                      }
                      className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                        chosen
                          ? 'border-[#16422C] bg-[#16422C] text-white'
                          : 'border-neutral-200 bg-white text-neutral-600 hover:border-[#16422C]/40'
                      }`}
                    >
                      {chosen ? '✓ ' : '+ '}
                      {tag}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold text-neutral-700">
                {t('reviews.commentLabel')}
              </label>
              <textarea
                rows={3}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={t('reviews.commentPlaceholder')}
                className="w-full rounded-2xl border border-neutral-300 bg-white px-3.5 py-2.5 text-xs text-[#0F172A] focus:border-[#16422C] focus:outline-hidden"
              />
            </div>

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-700">
                  <Camera className="h-3.5 w-3.5 text-[#16422C]" />
                  {t('reviews.photosLabel')}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {SAMPLE_COURT_PHOTOS.map((url, idx) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() =>
                        setMediaUrls((prev) =>
                          prev.includes(url) || prev.length >= 6 ? prev : [...prev, url]
                        )
                      }
                      className="cursor-pointer rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 text-[10px] font-semibold text-neutral-600 hover:border-[#16422C]"
                    >
                      {t('reviews.samplePhotoBtn', { num: idx + 1 })}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex gap-2">
                <input
                  type="url"
                  value={customPhotoUrl}
                  onChange={(e) => setCustomPhotoUrl(e.target.value)}
                  placeholder={t('reviews.photoUrlPlaceholder')}
                  className="flex-1 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = customPhotoUrl.trim();
                    if (!clean || mediaUrls.length >= 6) return;
                    setMediaUrls((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
                    setCustomPhotoUrl('');
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-neutral-50"
                >
                  <ImagePlus className="h-3.5 w-3.5" />
                  {t('reviews.addPhotoBtn')}
                </button>
              </div>

              {mediaUrls.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {mediaUrls.map((url) => (
                    <div key={url} className="group relative h-16 w-20 overflow-hidden rounded-xl border border-neutral-200">
                      <img src={url} alt={t('reviews.photoAlt')} className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setMediaUrls((prev) => prev.filter((u) => u !== url))}
                        className="absolute right-1 top-1 rounded-full bg-black/70 p-0.5 text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <ActionButton variant="outline" size="sm" type="button" onClick={() => setComposerOpen(false)}>
                {t('reviews.cancelBtn')}
              </ActionButton>
              <ActionButton variant="forest" size="sm" type="submit" disabled={submitting}>
                {submitting ? t('reviews.submittingBtn') : t('reviews.submitBtn')}
              </ActionButton>
            </div>
          </motion.form>
        )}
      </AnimatePresence>

      {error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>
      ) : loading ? (
        <div className="space-y-3">
          {[1, 2].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-neutral-100" />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-neutral-200 bg-[#FAFBFA] p-8 text-center text-xs text-neutral-500">
          {t('reviews.emptyFeed')}
        </div>
      ) : (
        <div className="divide-y divide-neutral-100">
          {reviews.map((rev, idx) => (
            <motion.article
              key={rev.id}
              initial={prefersReduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.28, delay: Math.min(idx * 0.04, 0.2), ease: EXPO_EASE }}
              className="py-5 first:pt-1 last:pb-1 space-y-3"
            >
              <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="flex min-w-0 items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#16422C] text-xs font-bold text-[#E7F7D4]">
                    {rev.authorDisplayName.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      <span className="break-words text-sm font-bold text-[#0F172A]">{rev.authorDisplayName}</span>
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">
                        <CheckCircle2 className="h-3 w-3" />
                        {t('reviews.verifiedPlayed')}{' '}
                        {rev.unitNumber ? `(${rev.unitNumber})` : t('reviews.atVenue')}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-neutral-500">
                      <StarRow
                        rating={rev.overallRating}
                        ariaLabel={t('reviews.starRowAria', { rating: rev.overallRating })}
                      />
                      <span>·</span>
                      <span>
                        {t('reviews.subSummary', {
                          surface: rev.surfaceRating,
                          lighting: rev.lightingRating,
                          service: rev.serviceRating,
                        })}
                      </span>
                      <span>·</span>
                      <span>{new Date(rev.createdAt).toLocaleDateString(dateLocale)}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleToggleHelpful(rev.id)}
                    className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] sm:min-h-0 font-semibold transition ${
                      rev.viewerHelpful
                        ? 'border-[#16422C] bg-[#16422C] text-white'
                        : 'border-neutral-200 bg-white text-neutral-600 hover:border-[#16422C]/40'
                    }`}
                  >
                    <ThumbsUp className="h-3 w-3" />
                    {t('reviews.helpfulBtn', { count: rev.helpfulCount })}
                  </button>
                  {isAuthenticated && (
                    <button
                      type="button"
                      onClick={() => setReportTargetId(rev.id)}
                      title={t('reviews.reportTitle')}
                      className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full text-neutral-400 hover:bg-rose-50 hover:text-rose-600 sm:h-auto sm:w-auto sm:p-1.5"
                    >
                      <Flag className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {rev.quickTags.length > 0 && (
                <div className="flex flex-wrap gap-1.5 sm:pl-13">
                  {rev.quickTags.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-full border border-neutral-200/80 bg-[#F7F9F8] px-2.5 py-0.5 text-[11px] font-medium text-neutral-700"
                    >
                      ✓ {dynTr(tag)}
                    </span>
                  ))}
                </div>
              )}

              {rev.commentText && (
                <p className="break-words text-sm leading-relaxed text-neutral-800 sm:pl-13">{dynTr(rev.commentText)}</p>
              )}

              {rev.mediaUrls.length > 0 && (
                <div className="flex flex-wrap gap-2.5 sm:pl-13">
                  {rev.mediaUrls.map((url) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => setLightboxImage(url)}
                      className="group relative h-20 w-24 cursor-pointer overflow-hidden rounded-xl border border-neutral-200 shadow-2xs"
                    >
                      <img
                        src={url}
                        alt={t('reviews.reviewPhotoAlt')}
                        className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    </button>
                  ))}
                </div>
              )}

              {rev.lessorReply && (
                <div className="min-w-0 rounded-2xl sm:ml-13 border border-[#16422C]/15 bg-[#F4F8F4] p-3.5 text-xs">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 font-bold text-[#16422C]">
                    <MessageSquareReply className="h-3.5 w-3.5" />
                    {t('reviews.lessorReplyTitle')}
                    {rev.lessorRepliedAt && (
                      <span className="font-normal text-neutral-500">
                        · {new Date(rev.lessorRepliedAt).toLocaleDateString(dateLocale)}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 break-words leading-relaxed text-neutral-700">{dynTr(rev.lessorReply)}</p>
                </div>
              )}
            </motion.article>
          ))}
        </div>
      )}

      {nextCursor && (
        <div className="flex justify-center pt-2">
          <ActionButton variant="outline" size="sm" onClick={handleLoadMore} disabled={loadingMore}>
            {loadingMore ? t('reviews.loadingMore') : t('reviews.loadMore')}
          </ActionButton>
        </div>
      )}

      <AnimatePresence>
        {lightboxImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs"
          >
            <motion.img
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              src={lightboxImage}
              alt={t('reviews.lightboxAlt')}
              className="max-h-[85vh] max-w-[92vw] rounded-2xl object-contain shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            />
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {reportTargetId && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs"
            onClick={() => setReportTargetId(null)}
          >
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
            >
              <h4 className="text-base font-bold text-[#0F172A]">{t('reviews.reportModalTitle')}</h4>
              <label className="block text-xs">
                <span className="font-semibold text-neutral-700">{t('reviews.reportReasonLabel')}</span>
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-neutral-300 px-3 py-2 text-xs"
                >
                  <option value="LANGUAGE_ABUSE">{t('reviews.reasons.LANGUAGE_ABUSE')}</option>
                  <option value="SPAM_SCAM">{t('reviews.reasons.SPAM_SCAM')}</option>
                  <option value="FALSE_COMPETITOR">{t('reviews.reasons.FALSE_COMPETITOR')}</option>
                </select>
              </label>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder={t('reviews.reportDetailsPlaceholder')}
                className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-xs"
              />
              <div className="flex justify-end gap-2">
                <ActionButton variant="outline" size="sm" onClick={() => setReportTargetId(null)}>
                  {t('reviews.closeBtn')}
                </ActionButton>
                <ActionButton variant="ink" size="sm" disabled={reporting} onClick={handleSubmitReport}>
                  {reporting ? t('reviews.reportingBtn') : t('reviews.submitReportBtn')}
                </ActionButton>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ScrollReveal>
  );
};
