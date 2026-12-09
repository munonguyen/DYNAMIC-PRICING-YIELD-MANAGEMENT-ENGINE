import React, { useId, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertCircle, ChevronLeft, ChevronRight, Loader2, RotateCw } from 'lucide-react';
import {
  buildPageTokens,
  clampPageIndex,
  clampPageSize,
  getDisplayRange,
  PAGE_SIZE_OPTIONS,
} from '@shared/types/pagination';

export interface PaginationBarProps {
  /** Zero-based current page index (displayed 1-based to users). */
  page: number;
  /** Current page size (typically 20, 50, or 100). */
  size: number;
  /** True global total matching elements returned by SQL. */
  totalElements: number;
  /** Total pages returned by backend (`0` when empty). */
  totalPages: number;
  /** Optional count of rows rendered on the current page (used to compute exact display end). */
  itemCount?: number;
  hasNext?: boolean;
  hasPrevious?: boolean;
  /** Allowed page size choices (defaults to `[20, 50, 100]`). */
  pageSizeOptions?: readonly number[];
  /** Receives zero-based next page index. */
  onPageChange: (nextZeroBasedPage: number) => void;
  /** Optional handler for changing page size (consumer/hook resets to page 0). */
  onSizeChange?: (nextSize: number) => void;
  loading?: boolean;
  disabled?: boolean;
  /** Inline error message shown with retry action when provided. */
  error?: string | null;
  onRetry?: () => void;
  /** Optional custom noun for items (e.g., "đơn" / "orders"). */
  itemLabel?: string;
  /** Optional custom empty summary label. */
  emptyLabel?: string;
  /** Optional explicit locale override; defaults to active i18n language. */
  locale?: 'vi' | 'en';
  /** Compact spacing for nested drawers/cards. */
  compact?: boolean;
  className?: string;
}

interface LocalPaginationCopy {
  navAria: string;
  showingRange: (start: string, end: string, total: string, noun: string) => string;
  empty: string;
  loading: string;
  pageSizeLabel: string;
  pageSizeAria: string;
  perPageOption: (n: number) => string;
  previous: string;
  next: string;
  pageButtonAria: (displayPage: number) => string;
  currentPageAria: (displayPage: number, totalPages: number) => string;
  pageIndicator: (displayPage: number, totalPages: number) => string;
  defaultNoun: string;
  retry: string;
  ellipsisAria: string;
}

const LOCAL_COPY: Record<'vi' | 'en', LocalPaginationCopy> = {
  vi: {
    navAria: 'Điều hướng phân trang',
    showingRange: (start, end, total, noun) => `Hiển thị ${start}–${end} / ${total} ${noun}`,
    empty: 'Không có mục nào phù hợp',
    loading: 'Đang tải trang…',
    pageSizeLabel: 'Số dòng',
    pageSizeAria: 'Chọn số dòng mỗi trang',
    perPageOption: (n) => `${n} / trang`,
    previous: 'Trước',
    next: 'Sau',
    pageButtonAria: (displayPage) => `Đến trang ${displayPage}`,
    currentPageAria: (displayPage, totalPages) => `Trang ${displayPage} trên ${totalPages}`,
    pageIndicator: (displayPage, totalPages) => `Trang ${displayPage} / ${totalPages}`,
    defaultNoun: 'mục',
    retry: 'Thử lại',
    ellipsisAria: 'Các trang ở giữa',
  },
  en: {
    navAria: 'Pagination navigation',
    showingRange: (start, end, total, noun) => `Showing ${start}–${end} of ${total} ${noun}`,
    empty: 'No matching items',
    loading: 'Loading page…',
    pageSizeLabel: 'Rows',
    pageSizeAria: 'Select rows per page',
    perPageOption: (n) => `${n} / page`,
    previous: 'Previous',
    next: 'Next',
    pageButtonAria: (displayPage) => `Go to page ${displayPage}`,
    currentPageAria: (displayPage, totalPages) => `Page ${displayPage} of ${totalPages}`,
    pageIndicator: (displayPage, totalPages) => `Page ${displayPage} / ${totalPages}`,
    defaultNoun: 'items',
    retry: 'Retry',
    ellipsisAria: 'More pages',
  },
};

export const PaginationBar: React.FC<PaginationBarProps> = ({
  page,
  size,
  totalElements,
  totalPages,
  itemCount,
  hasNext,
  hasPrevious,
  pageSizeOptions = PAGE_SIZE_OPTIONS,
  onPageChange,
  onSizeChange,
  loading = false,
  disabled = false,
  error = null,
  onRetry,
  itemLabel,
  emptyLabel,
  locale,
  compact = false,
  className = '',
}) => {
  const { i18n } = useTranslation();
  const sizeSelectId = useId();

  const resolvedLocale: 'vi' | 'en' =
    locale ??
    ((i18n.resolvedLanguage || i18n.language || 'vi').toLowerCase().startsWith('en') ? 'en' : 'vi');
  const copy = LOCAL_COPY[resolvedLocale];
  const numberLocale = resolvedLocale === 'en' ? 'en-US' : 'vi-VN';

  const safePage = clampPageIndex(page);
  const safeSize = clampPageSize(size);
  const safeTotalElements = Math.max(0, Math.trunc(Number.isFinite(totalElements) ? totalElements : 0));
  const safeTotalPages = Math.max(0, Math.trunc(Number.isFinite(totalPages) ? totalPages : 0));

  const inferredItemCount =
    typeof itemCount === 'number' && Number.isFinite(itemCount)
      ? Math.max(0, Math.trunc(itemCount))
      : safeTotalElements === 0
        ? 0
        : Math.max(0, Math.min(safeSize, safeTotalElements - safePage * safeSize));

  const range = getDisplayRange(safePage, safeSize, inferredItemCount, safeTotalElements);
  const canGoPrev =
    !disabled && !loading && (typeof hasPrevious === 'boolean' ? hasPrevious : safePage > 0);
  const canGoNext =
    !disabled &&
    !loading &&
    (typeof hasNext === 'boolean' ? hasNext : safeTotalPages > 0 && safePage + 1 < safeTotalPages);

  const normalizedSizeOptions = useMemo(() => {
    const unique = new Set<number>(pageSizeOptions.map((n) => clampPageSize(n)));
    unique.add(safeSize);
    return [...unique].sort((a, b) => a - b);
  }, [pageSizeOptions, safeSize]);

  const pageTokens = useMemo(
    () => buildPageTokens(safePage, safeTotalPages, 1),
    [safePage, safeTotalPages]
  );

  const fmt = (n: number) => n.toLocaleString(numberLocale);
  const displayPage = safeTotalPages > 0 ? Math.min(safePage + 1, safeTotalPages) : 0;

  const summaryText =
    loading && safeTotalElements === 0
      ? copy.loading
      : range.total === 0 || range.start === 0
        ? emptyLabel ?? copy.empty
        : copy.showingRange(fmt(range.start), fmt(range.end), fmt(range.total), itemLabel ?? copy.defaultNoun);

  const handleGoTo = (targetZeroBased: number) => {
    if (disabled || loading) return;
    const truncated = Math.max(0, Math.trunc(targetZeroBased));
    const bounded = safeTotalPages > 0 ? Math.min(safeTotalPages - 1, truncated) : 0;
    if (bounded === safePage) return;
    onPageChange(bounded);
  };

  return (
    <div
      className={`rounded-2xl border border-neutral-200/85 bg-[#F8FAFC] ${
        compact ? 'px-3.5 py-2.5' : 'px-4 py-3 sm:px-5'
      } ${className}`}
    >
      {error && (
        <div
          role="alert"
          className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800"
        >
          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium">
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="break-words">{error}</span>
          </span>
          {onRetry && (
            <button
              type="button"
              disabled={loading || disabled}
              onClick={onRetry}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-rose-300 bg-white px-3 py-1 text-xs font-semibold text-rose-800 transition hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
            >
              <RotateCw className="h-3 w-3" aria-hidden="true" />
              {copy.retry}
            </button>
          )}
        </div>
      )}

      <nav
        aria-label={copy.navAria}
        className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
      >
        {/* Left: live summary + page-size selector */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 sm:justify-start">
          <p
            role="status"
            aria-live="polite"
            className="inline-flex items-center gap-2 text-xs font-medium text-neutral-600 tabular-nums"
          >
            {loading && <Loader2 className="h-3.5 w-3.5 animate-spin text-[#16422C]" aria-hidden="true" />}
            <span>{summaryText}</span>
          </p>

          {onSizeChange && (
            <div className="inline-flex items-center gap-1.5">
              <label
                htmlFor={sizeSelectId}
                className="text-[11px] font-semibold text-neutral-500 whitespace-nowrap"
              >
                {copy.pageSizeLabel}
              </label>
              <select
                id={sizeSelectId}
                aria-label={copy.pageSizeAria}
                value={safeSize}
                disabled={disabled || loading}
                onChange={(e) => onSizeChange(clampPageSize(Number(e.target.value), safeSize))}
                className="min-h-10 sm:min-h-9 rounded-full border border-neutral-200 bg-white px-3 py-1 text-xs font-semibold text-[#0F172A] tabular-nums transition hover:border-[#16422C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C] disabled:opacity-50 cursor-pointer"
              >
                {normalizedSizeOptions.map((option) => (
                  <option key={option} value={option}>
                    {copy.perPageOption(option)}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Right: Previous + numbered pages + Next */}
        <div className="flex flex-nowrap items-center justify-center gap-0.5 sm:justify-end sm:gap-1">
          <button
            type="button"
            disabled={!canGoPrev}
            onClick={() => handleGoTo(safePage - 1)}
            aria-label={copy.previous}
            className="inline-flex h-10 w-8 shrink-0 sm:h-9 sm:w-auto items-center justify-center gap-1 rounded-full border border-neutral-200 bg-white px-0 sm:px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#16422C] hover:bg-[#F4F8F4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="hidden sm:inline">{copy.previous}</span>
          </button>

          {/* Compact numbered buttons remain visible on every screen size. */}
          {pageTokens.length > 0 && (
            <div className="flex min-w-0 items-center gap-0.5 sm:gap-1" role="group" aria-label={copy.navAria}>
              {pageTokens.map((token) => {
                if (token === 'ellipsis-start' || token === 'ellipsis-end') {
                  return (
                    <span
                      key={token}
                      aria-hidden="true"
                      title={copy.ellipsisAria}
                      className="inline-flex h-10 w-3 sm:h-9 sm:w-7 shrink-0 select-none items-center justify-center text-xs font-semibold text-neutral-400"
                    >
                      &hellip;
                    </span>
                  );
                }

                const isCurrent = token === safePage;
                const displayNumber = token + 1;
                return (
                  <button
                    key={token}
                    type="button"
                    disabled={disabled || loading}
                    aria-current={isCurrent ? 'page' : undefined}
                    aria-label={
                      isCurrent
                        ? copy.currentPageAria(displayNumber, safeTotalPages)
                        : copy.pageButtonAria(displayNumber)
                    }
                    onClick={() => handleGoTo(token)}
                    className={`inline-flex h-10 min-w-7 sm:h-9 sm:min-w-9 items-center justify-center rounded-full px-1 sm:px-2.5 text-xs font-bold tabular-nums transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C] ${
                      isCurrent
                        ? 'bg-[#16422C] text-white shadow-2xs'
                        : 'border border-neutral-200 bg-white text-[#0F172A] hover:border-[#16422C] hover:bg-[#F4F8F4] cursor-pointer'
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    {fmt(displayNumber)}
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            disabled={!canGoNext}
            onClick={() => handleGoTo(safePage + 1)}
            aria-label={copy.next}
            className="inline-flex h-10 w-8 shrink-0 sm:h-9 sm:w-auto items-center justify-center gap-1 rounded-full border border-neutral-200 bg-white px-0 sm:px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#16422C] hover:bg-[#F4F8F4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C] disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            <span className="hidden sm:inline">{copy.next}</span>
            <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </nav>
    </div>
  );
};
