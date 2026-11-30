import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Flag, MessageSquareReply, RefreshCw, Star } from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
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
  const [reviews, setReviews] = useState<CourtReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [starFilter, setStarFilter] = useState<number | null>(null);
  const [unrepliedOnly, setUnrepliedOnly] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyingId, setReplyingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const list = await marketplaceApi.listLessorReviews(
        tenantId,
        { star: starFilter, unrepliedOnly, limit: 60 },
        signal
      );
      if (!signal?.aborted) setReviews(list);
    } catch (err) {
      if (!signal?.aborted) {
        setError(describeSystemError(err, 'Không thể tải danh sách đánh giá khách hàng.').message);
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [tenantId, starFilter, unrepliedOnly]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const handleSendReply = async (reviewId: string) => {
    const text = (replyDrafts[reviewId] ?? '').trim();
    if (!text) return;
    setReplyingId(reviewId);
    try {
      const updated = await marketplaceApi.replyToCourtReview(reviewId, text, tenantId);
      setReviews((prev) => prev.map((r) => (r.id === reviewId ? updated : r)));
      setReplyDrafts((prev) => ({ ...prev, [reviewId]: '' }));
      onFlashToast?.('Đã đăng phản hồi chính thức của Chủ sân.');
    } catch (err) {
      onFlashToast?.(describeSystemError(err, 'Không thể gửi phản hồi.').message);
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
        details: 'Chủ sân đề nghị Kiểm duyệt viên (MODERATOR) rà soát đánh giá có dấu hiệu công kích/sai sự thật.',
      });
      onFlashToast?.('Đã chuyển đánh giá sang hàng đợi Kiểm duyệt viên Sàn.');
    } catch (err) {
      onFlashToast?.(describeSystemError(err, 'Không thể gửi báo cáo.').message);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-2xs">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3 py-1 text-[11px] font-bold text-[#16422C]">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            Quản trị Đánh giá Sân (Shopee Review)
          </span>
          <h3 className="mt-2 text-lg font-bold text-[#0F172A]">
            Phản hồi &amp; Chăm sóc Khách hàng Sau Trải nghiệm
          </h3>
          <p className="mt-0.5 text-xs text-neutral-500">
            Chủ sân phản hồi trực tiếp dưới từng đánh giá đã check-in. Để đảm bảo minh bạch, chủ sân không thể tự xóa đánh giá — chỉ có thể báo cáo tới Kiểm duyệt viên nếu phát hiện toxic.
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
            {unrepliedOnly ? '✓ Chỉ xem chưa phản hồi' : 'Chưa phản hồi'}
          </button>
          <select
            value={starFilter ?? ''}
            onChange={(e) => setStarFilter(e.target.value ? Number(e.target.value) : null)}
            className="rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-neutral-700"
          >
            <option value="">Tất cả số sao</option>
            {[5, 4, 3, 2, 1].map((s) => (
              <option key={s} value={s}>
                {s} Sao
              </option>
            ))}
          </select>
          <ActionButton variant="outline" size="sm" onClick={() => void load()}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Làm mới
          </ActionButton>
        </div>
      </div>

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>
      )}

      {loading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl bg-neutral-100" />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-[24px] border border-dashed border-neutral-200 bg-white p-10 text-center text-xs text-neutral-500">
          Không có đánh giá nào khớp bộ lọc hiện tại.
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
                        Đang chờ Moderator xử lý
                      </span>
                    )}
                  </div>
                  <div className="mt-1 text-[11px] text-neutral-500">
                    Đánh giá lúc {new Date(rev.createdAt).toLocaleString('vi-VN')} · Hữu ích ({rev.helpfulCount})
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => void handleReportAbusive(rev.id)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-neutral-200 px-3 py-1 text-[11px] font-semibold text-neutral-600 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700"
                >
                  <Flag className="h-3 w-3" />
                  Báo cáo tới Moderator
                </button>
              </div>

              {rev.commentText && <p className="text-sm text-neutral-800">{rev.commentText}</p>}

              {rev.lessorReply ? (
                <div className="rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] p-3.5 text-xs">
                  <div className="flex items-center gap-1.5 font-bold text-[#16422C]">
                    <MessageSquareReply className="h-3.5 w-3.5" />
                    Phản hồi của bạn
                  </div>
                  <p className="mt-1 text-neutral-700">{rev.lessorReply}</p>
                </div>
              ) : canReply ? (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    value={replyDrafts[rev.id] ?? ''}
                    onChange={(e) => setReplyDrafts((prev) => ({ ...prev, [rev.id]: e.target.value }))}
                    placeholder="Nhập lời cảm ơn hoặc giải thích lịch sự tới khách hàng..."
                    className="flex-1 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-xs"
                  />
                  <ActionButton
                    variant="forest"
                    size="sm"
                    disabled={replyingId === rev.id || !(replyDrafts[rev.id] ?? '').trim()}
                    onClick={() => void handleSendReply(rev.id)}
                  >
                    {replyingId === rev.id ? 'Đang gửi...' : 'Gửi phản hồi'}
                  </ActionButton>
                </div>
              ) : null}
            </motion.div>
          ))}
        </div>
      )}
    </div>
  );
};

