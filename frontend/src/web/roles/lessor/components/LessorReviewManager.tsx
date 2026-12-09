import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { Flag, MessageSquareReply, RefreshCw, Star } from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { fetchLessorReviewsPage } from '@shared/api/paginationApi';
import { usePaginatedQuery } from '@shared/hooks/usePaginatedQuery';
import { PaginationBar } from '@shared/components/ui/PaginationBar';
import type { CourtReviewItem } from '@shared/types/marketplace';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import { describeSystemError } from '@shared/utils/systemMessages';

interface LessorReviewManagerProps {
  tenantId: string;
  canReply?: boolean;
  onFlashToast?: (msg: string) => void;
}

export const LessorReviewManager: React.FC<LessorReviewManagerProps> = ({
  tenantId,
  canReply = true,
  onFlashToast,
}) => {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en-US' : 'vi-VN';
  const isEn = locale === 'en-US';
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [unrepliedOnly, setUnrepliedOnly] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);

  const reviewsQuery = usePaginatedQuery<CourtReviewItem, { star: number | null; unrepliedOnly: boolean }>({
    scopeKey: tenantId,
    enabled: Boolean(tenantId),
    initialSize: 20,
    filters: {
      star: starFilter,
      unrepliedOnly,
    },
    fetcher: ({ page, size, filters, signal }) =>
      fetchLessorReviewsPage({
        tenantId,
        page,
        size,
        star: filters.star,
        unrepliedOnly: filters.unrepliedOnly,
        signal,
      }),
  });

  const reviews = reviewsQuery.items;
  const loading = reviewsQuery.loading;
  const error = reviewsQuery.error
    ? describeSystemError(reviewsQuery.error, t('lessorExtra.reviewManager.loadError')).message
    : null;

  const handleSendReply = async (reviewId: string) => {
    const text = (replyDrafts[reviewId] ?? '').trim();
    if (!text) return;
    setReplyingId(reviewId);
    try {
      await marketplaceApi.replyToCourtReview(reviewId, text, tenantId);
      setReplyDrafts((prev) => ({ ...prev, [reviewId]: '' }));
      onFlashToast?.(t('lessorExtra.reviewManager.replySuccess'));
      if (unrepliedOnly) {
        reviewsQuery.handleRowsRemoved(1);
      } else {
        reviewsQuery.refresh();
      }
    } catch (err) {
      onFlashToast?.(describeSystemError(err, t('lessorExtra.reviewManager.replyError')).message);
    } finally {
      setReplyingId(null);
    }
  };

  const handleReportAbusive = async (reviewId: string) => {
    try {
      await marketplaceApi.submitContentReport({
        targetType: 'REVIEW',
        targetId: reviewId,
        reasonCode: 'ABUSIVE_OR_FALSE',
        details: t('lessorExtra.reviewManager.reportDetails'),
      });
      onFlashToast?.(t('lessorExtra.reviewManager.reportSuccess'));
      reviewsQuery.refresh();
    } catch (err) {
      onFlashToast?.(describeSystemError(err, t('lessorExtra.reviewManager.reportError')).message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-2xs">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3 py-1 text-[11px] font-bold text-[#16422C]">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            {t('lessorExtra.reviewManager.badge')}
            {reviewsQuery.data && (
              <span className="ml-1 tabular-nums">({reviewsQuery.totalElements})</span>
            )}
          </span>
          <h3 className="mt-2 text-lg font-bold text-[#0F172A]">
            {t('lessorExtra.reviewManager.heading')}
          </h3>
          <p className="mt-0.5 text-xs text-neutral-500">
            {t('lessorExtra.reviewManager.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setUnrepliedOnly((v) => !v)}
            className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              unrepliedOnly
                ? 'border-[#16422C] bg-[#16422C] text-white'
                : 'border-neutral-200 bg-white text-neutral-700'
            }`}
          >
            {unrepliedOnly ? t('lessorExtra.reviewManager.unrepliedActive') : t('lessorExtra.reviewManager.unrepliedFilter')}
          </button>
          <select
            value={starFilter ?? ''}
            onChange={(e) => setStarFilter(e.target.value ? Number(e.target.value) : null)}
            className="rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-700"
          >
            <option value="">{t('lessorExtra.reviewManager.allStars')}</option>
            {[5, 4, 3, 2, 1].map((s) => (
              <option key={s} value={s}>
                {t('lessorExtra.reviewManager.starOption', { count: s })}
              </option>
            ))}
          </select>
          <ActionButton
            variant="outline"
            size="sm"
            disabled={reviewsQuery.isFetching}
            onClick={reviewsQuery.refresh}
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            {t('lessorExtra.reviewManager.refresh')}
          </ActionButton>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl bg-neutral-100" />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-neutral-200 bg-white p-10 text-center text-xs text-neutral-500">
          {t('lessorExtra.reviewManager.empty')}
        </div>
      ) : (
        <div className="space-y-3">
          {reviews.map((rev, idx) => (
            <motion.div
              key={rev.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: Math.min(idx * 0.04, 0.2), ease: EXPO_EASE }}
              className="rounded-[22px] border border-neutral-200/90 bg-white p-5 shadow-2xs space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#0F172A]">{rev.authorDisplayName}</span>
                    <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700">
                      {rev.groupName} {rev.unitNumber ? `· ${rev.unitNumber}` : ''}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-700">
                      {rev.overallRating} ★
                    </span>
                    {rev.status === 'REPORTED' && (
                      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-[10px] font-bold text-rose-800">
                        {t('lessorExtra.reviewManager.reportedBadge')}
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] text-neutral-500">
                    {t('lessorExtra.reviewManager.reviewedMeta', {
                      date: new Date(rev.createdAt).toLocaleString(locale),
                      count: rev.helpfulCount,
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleReportAbusive(rev.id)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-neutral-200 px-3 py-1 text-[11px] font-semibold text-neutral-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Flag className="h-3 w-3" />
                  {t('lessorExtra.reviewManager.reportButton')}
                </button>
              </div>

              {rev.commentText && <p className="text-sm text-neutral-800">{rev.commentText}</p>}

              {rev.lessorReply ? (
                <div className="rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] p-3.5 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-[#16422C]">
                    <MessageSquareReply className="h-3.5 w-3.5" />
                    {t('lessorExtra.reviewManager.yourReply')}
                  </div>
                  <p className="mt-1 text-neutral-700">{rev.lessorReply}</p>
                </div>
              ) : canReply ? (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    value={replyDrafts[rev.id] ?? ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                    placeholder={t('lessorExtra.reviewManager.replyPlaceholder')}
                    className="flex-1 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-xs"
                  />
                  <ActionButton
                    variant="forest"
                    size="sm"
                    disabled={replyingId === rev.id || !(replyDrafts[rev.id] ?? '').trim()}
                    onClick={() => void handleSendReply(rev.id)}
                  >
                    {replyingId === rev.id ? t('lessorExtra.reviewManager.sending') : t('lessorExtra.reviewManager.sendReply')}
                  </ActionButton>
                </div>
              ) : null}
            </motion.div>
          ))}
        </div>
      )}

      <PaginationBar
        page={reviewsQuery.page}
        size={reviewsQuery.size}
        totalElements={reviewsQuery.totalElements}
        totalPages={reviewsQuery.totalPages}
        itemCount={reviews.length}
        hasNext={reviewsQuery.hasNext}
        hasPrevious={reviewsQuery.hasPrevious}
        loading={reviewsQuery.isFetching}
        error={error}
        onRetry={reviewsQuery.refresh}
        onPageChange={reviewsQuery.setPage}
        onSizeChange={reviewsQuery.setSize}
        itemLabel={isEn ? 'reviews' : 'đánh giá'}
      />
    </div>
  );
};

