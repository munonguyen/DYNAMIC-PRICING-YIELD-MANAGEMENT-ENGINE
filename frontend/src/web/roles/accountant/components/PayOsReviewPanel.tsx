import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatVnd } from '@shared/api/marketplaceApi';
import { fetchPayOsReviewPage } from '@shared/api/paginationApi';
import { usePaginatedQuery } from '@shared/hooks/usePaginatedQuery';
import { PaginationBar } from '@shared/components/ui/PaginationBar';
import { InlineAlertBanner } from '@shared/components/ui/SystemToast';
import { describeSystemError } from '@shared/utils/systemMessages';
import type { PayOsReviewItem } from '@shared/types/marketplace';

const reasonKeys: Record<string, string> = {
  ACCOUNT_MISMATCH: 'opsExtra.accountant.payOs.reasons.ACCOUNT_MISMATCH',
  CONTENT_MISMATCH: 'opsExtra.accountant.payOs.reasons.CONTENT_MISMATCH',
  AMOUNT_MISMATCH: 'opsExtra.accountant.payOs.reasons.AMOUNT_MISMATCH',
  ADDITIONAL_TRANSFER: 'opsExtra.accountant.payOs.reasons.ADDITIONAL_TRANSFER',
  UNMATCHED_TRANSFER: 'opsExtra.accountant.payOs.reasons.UNMATCHED_TRANSFER',
  AMBIGUOUS_TRANSFER: 'opsExtra.accountant.payOs.reasons.AMBIGUOUS_TRANSFER',
  BOOKING_NOT_AVAILABLE: 'opsExtra.accountant.payOs.reasons.BOOKING_NOT_AVAILABLE',
};

export function PayOsReviewPanel() {
  const { t, i18n } = useTranslation();
  const isEn = i18n.resolvedLanguage?.startsWith('en') ?? false;
  const locale = isEn ? 'en-US' : 'vi-VN';
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [dismissedError, setDismissedError] = useState<unknown>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const reviewQuery = usePaginatedQuery<PayOsReviewItem, { q: string }>({
    initialSize: 20,
    pollIntervalMs: 15_000,
    filters: { q: debouncedSearch },
    fetcher: ({ page, size, filters, signal }) =>
      fetchPayOsReviewPage({
        page,
        size,
        q: filters.q || undefined,
        signal,
      }),
  });

  const items = reviewQuery.data ? reviewQuery.items : null;
  const error =
    reviewQuery.error && reviewQuery.error !== dismissedError
      ? describeSystemError(reviewQuery.error, t('opsExtra.accountant.payOs.loadError'))
      : null;

  return (
    <section aria-labelledby="payos-review-title" className="rounded-3xl border border-neutral-200 bg-white p-5 sm:p-6 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 id="payos-review-title" className="text-base font-bold text-[#0F172A]">{t('opsExtra.accountant.payOs.title')}</h4>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-slate-700">
              {reviewQuery.data ? reviewQuery.totalElements : '—'}
            </span>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-neutral-600">
            {isEn
              ? 'Unresolved payOS review items remain open here until handled through a financial-resolution workflow (allocation or evidenced refund).'
              : 'Các giao dịch payOS cần rà soát được giữ mở tại hàng chờ này cho đến khi có quy trình xử lý tài chính (phân bổ hoặc hoàn tiền kèm chứng từ).'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            aria-label={isEn ? 'Search payOS reference, order code or reservation ID' : 'Tìm mã giao dịch payOS, mã đơn hoặc mã đặt chỗ'}
            placeholder={isEn ? 'Search reference, order code…' : 'Tìm mã GD, mã đơn…'}
            className="min-h-11 w-full sm:w-56 rounded-full border border-neutral-200 bg-slate-50 px-3.5 py-2 text-xs text-neutral-800 placeholder:text-neutral-400"
          />
          <button
            type="button"
            disabled={reviewQuery.isFetching}
            onClick={() => {
              setDismissedError(null);
              reviewQuery.refresh();
            }}
            className="inline-flex min-h-11 items-center rounded-full border border-neutral-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 disabled:opacity-50 cursor-pointer"
          >
            {reviewQuery.isFetching ? (isEn ? 'Refreshing…' : 'Đang tải…') : isEn ? 'Refresh queue' : 'Tải lại hàng chờ'}
          </button>
        </div>
      </div>
      <div
        role="status"
        className="mt-3 rounded-2xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-amber-950"
      >
        {isEn
          ? 'These unresolved funds must be verified and handled by Finance with allocation or refund evidence. Completing reconciliation is not yet available in this panel, so transactions remain open.'
          : 'Các khoản tiền này cần được kế toán xác minh và xử lý, kèm chứng từ phân bổ hoặc hoàn tiền. Chức năng hoàn tất đối soát chưa được hỗ trợ tại đây nên giao dịch tiếp tục được giữ mở.'}
      </div>
      {error && (
        <InlineAlertBanner
          kind={error.kind}
          title={error.title}
          message={
            items && items.length > 0
              ? `${error.message} (${isEn ? 'Showing previous snapshot — not live-synced' : 'Đang hiển thị dữ liệu cũ — chưa đồng bộ mới nhất'})`
              : error.message
          }
          hint={error.hint}
          onDismiss={() => setDismissedError(reviewQuery.error)}
          className="mt-3"
        />
      )}
      {!items && !error && <p role="status" className="mt-3 text-sm text-neutral-600">{t('opsExtra.accountant.payOs.loading')}</p>}
      {items?.length === 0 && !error && (
        <div className="mt-4 rounded-2xl border border-dashed border-neutral-200 bg-slate-50/70 p-6 text-center text-xs text-neutral-600">
          {debouncedSearch
            ? isEn
              ? 'No unresolved payOS transactions match your search.'
              : 'Không có giao dịch payOS cần rà soát khớp từ khóa tìm kiếm.'
            : t('opsExtra.accountant.payOs.empty')}
        </div>
      )}
      {items && items.length > 0 && (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-xs sm:text-sm">
            <thead className="border-b border-neutral-200 bg-slate-50/80 text-[11px] font-bold uppercase text-neutral-600">
              <tr>
                <th scope="col" className="py-2.5 pl-3 pr-3">{t('opsExtra.accountant.payOs.colTxn')}</th>
                <th scope="col" className="py-2.5 pr-3 text-right">{t('opsExtra.accountant.payOs.colAmount')}</th>
                <th scope="col" className="py-2.5 pr-3">{t('opsExtra.accountant.payOs.colReason')}</th>
                <th scope="col" className="py-2.5 pl-2 pr-3">{t('opsExtra.accountant.payOs.colAction')}</th>
              </tr>
            </thead>
            <tbody>
              {items.map(item => (
                <tr key={item.id} className="align-top border-t border-neutral-200 hover:bg-slate-50/50">
                  <td className="py-3.5 pl-3 pr-3 break-all">
                    <p className="font-mono font-bold text-[#0F172A]">{item.reference}</p>
                    <p className="text-xs text-neutral-600">{item.orderCode}</p>
                    {item.reservationId && <p className="text-xs text-neutral-600">{t('opsExtra.accountant.payOs.orderPrefix')} {item.reservationId}</p>}
                    <p className="text-xs tabular-nums text-neutral-500">{new Date(item.receivedAt).toLocaleString(locale)}</p>
                  </td>
                  <td className="py-3.5 pr-3 text-right font-bold tabular-nums text-[#0F172A]">{formatVnd(item.amount)}</td>
                  <td className="py-3.5 pr-3">
                    <span className="inline-flex rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                      {reasonKeys[item.reason] ? t(reasonKeys[item.reason]) : item.reason}
                    </span>
                  </td>
                  <td className="py-3.5 pl-2 pr-3">
                    <div className="space-y-1.5">
                      <button
                        type="button"
                        disabled
                        aria-disabled="true"
                        className="inline-flex min-h-11 items-center rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-500 cursor-not-allowed"
                      >
                        {isEn ? 'Financial resolution required' : 'Cần quy trình xử lý tài chính'}
                      </button>
                      <p className="max-w-xs text-[11px] leading-relaxed text-slate-500">
                        {isEn
                          ? 'Queue stays open; note-only closure is unavailable.'
                          : 'Mục vẫn được giữ mở; không hỗ trợ đóng chỉ bằng ghi chú.'}
                      </p>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <PaginationBar
        className="mt-4"
        page={reviewQuery.page}
        size={reviewQuery.size}
        totalElements={reviewQuery.totalElements}
        totalPages={reviewQuery.totalPages}
        itemCount={reviewQuery.items.length}
        hasNext={reviewQuery.hasNext}
        hasPrevious={reviewQuery.hasPrevious}
        loading={reviewQuery.isFetching}
        error={reviewQuery.errorMessage}
        onRetry={() => {
          setDismissedError(null);
          reviewQuery.refresh();
        }}
        onPageChange={reviewQuery.setPage}
        onSizeChange={reviewQuery.setSize}
        itemLabel={isEn ? 'items' : 'mục'}
      />
    </section>
  );
}
