export const DEFAULT_PAGE_INDEX = 0;
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
export const PAGE_SIZE_OPTIONS = [20, 50, 100] as const;

export type PageSizeOption = (typeof PAGE_SIZE_OPTIONS)[number];

/**
 * Canonical zero-based page response envelope returned by backend `/page` endpoints.
 * Filtering and sorting are performed globally in SQL on the server.
 */
export interface PageResponse<T> {
  items: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
}

export interface PageQueryParams {
  page?: number;
  size?: number;
  sort?: string;
  direction?: 'ASC' | 'DESC';
}

export type PageNumberToken = number | 'ellipsis-start' | 'ellipsis-end';

export function clampPageIndex(page?: number | null): number {
  if (typeof page !== 'number' || !Number.isFinite(page)) {
    return DEFAULT_PAGE_INDEX;
  }
  return Math.max(0, Math.trunc(page));
}

export function clampPageSize(
  size?: number | null,
  fallback: number = DEFAULT_PAGE_SIZE
): number {
  const safeFallback =
    Number.isFinite(fallback) && fallback >= 1
      ? Math.min(MAX_PAGE_SIZE, Math.max(1, Math.trunc(fallback)))
      : DEFAULT_PAGE_SIZE;
  if (typeof size !== 'number' || !Number.isFinite(size)) {
    return safeFallback;
  }
  const truncated = Math.trunc(size);
  if (truncated < 1) return safeFallback;
  return Math.min(MAX_PAGE_SIZE, truncated);
}

export function emptyPageResponse<T>(size: number = DEFAULT_PAGE_SIZE): PageResponse<T> {
  return {
    items: [],
    page: DEFAULT_PAGE_INDEX,
    size: clampPageSize(size),
    totalElements: 0,
    totalPages: 0,
    hasNext: false,
    hasPrevious: false,
  };
}

/**
 * Clamps a zero-based page index into the valid `[0, totalPages - 1]` range
 * (or `0` when the result set is empty).
 */
export function computeClampedPage(requestedPage: number, totalPages: number): number {
  const safeTotal = Number.isFinite(totalPages) ? Math.max(0, Math.trunc(totalPages)) : 0;
  if (safeTotal <= 0) return 0;
  const safePage = clampPageIndex(requestedPage);
  return Math.min(safePage, safeTotal - 1);
}

/**
 * Validates and normalizes a raw JSON payload into a strict `PageResponse<T>`.
 * Fails closed: rejects raw arrays, non-objects, missing/non-integer/out-of-range
 * fields, or any inconsistent pagination metadata without fabricating totals.
 */
export function normalizePageResponse<T>(
  raw: unknown,
  options?: {
    mapItem?: (entry: unknown, index: number) => T;
  }
): PageResponse<T> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('INVALID_PAGE_RESPONSE');
  }
  const candidate = raw as Partial<Record<keyof PageResponse<unknown>, unknown>>;
  if (!Array.isArray(candidate.items)) {
    throw new Error('INVALID_PAGE_RESPONSE_ITEMS');
  }

  const page = candidate.page;
  if (typeof page !== 'number' || !Number.isSafeInteger(page) || page < 0) {
    throw new Error('INVALID_PAGE_RESPONSE_PAGE');
  }

  const size = candidate.size;
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size < 1 || size > MAX_PAGE_SIZE) {
    throw new Error('INVALID_PAGE_RESPONSE_SIZE');
  }

  const totalElements = candidate.totalElements;
  if (
    typeof totalElements !== 'number' ||
    !Number.isSafeInteger(totalElements) ||
    totalElements < 0
  ) {
    throw new Error('INVALID_PAGE_RESPONSE_TOTAL_ELEMENTS');
  }

  const totalPages = candidate.totalPages;
  if (typeof totalPages !== 'number' || !Number.isSafeInteger(totalPages) || totalPages < 0) {
    throw new Error('INVALID_PAGE_RESPONSE_TOTAL_PAGES');
  }

  const hasNext = candidate.hasNext;
  if (typeof hasNext !== 'boolean') {
    throw new Error('INVALID_PAGE_RESPONSE_HAS_NEXT');
  }

  const hasPrevious = candidate.hasPrevious;
  if (typeof hasPrevious !== 'boolean') {
    throw new Error('INVALID_PAGE_RESPONSE_HAS_PREVIOUS');
  }

  const expectedTotalPages = totalElements === 0 ? 0 : Math.ceil(totalElements / size);
  if (totalPages !== expectedTotalPages) {
    throw new Error('INVALID_PAGE_RESPONSE_TOTAL_PAGES_MISMATCH');
  }

  const itemCount = candidate.items.length;
  if (itemCount > size) {
    throw new Error('INVALID_PAGE_RESPONSE_ITEMS_EXCEED_SIZE');
  }
  if (itemCount > totalElements) {
    throw new Error('INVALID_PAGE_RESPONSE_ITEMS_EXCEED_TOTAL');
  }
  if (totalElements === 0 && itemCount > 0) {
    throw new Error('INVALID_PAGE_RESPONSE_NON_EMPTY_ZERO_TOTAL');
  }
  if (totalPages > 0 && page >= totalPages && itemCount > 0) {
    throw new Error('INVALID_PAGE_RESPONSE_ITEMS_BEYOND_LAST_PAGE');
  }
  if (totalPages > 0 && page < totalPages) {
    const maxItemsForPage = Math.min(size, totalElements - page * size);
    if (itemCount > maxItemsForPage) {
      throw new Error('INVALID_PAGE_RESPONSE_ITEMS_EXCEED_REMAINING');
    }
  }

  const expectedHasNext = totalPages > 0 && page + 1 < totalPages;
  if (hasNext !== expectedHasNext) {
    throw new Error('INVALID_PAGE_RESPONSE_HAS_NEXT_MISMATCH');
  }

  const expectedHasPrevious = page > 0;
  if (hasPrevious !== expectedHasPrevious) {
    throw new Error('INVALID_PAGE_RESPONSE_HAS_PREVIOUS_MISMATCH');
  }

  const items: T[] = options?.mapItem
    ? candidate.items.map((entry, index) => options.mapItem!(entry, index))
    : (candidate.items as T[]);

  return {
    items,
    page,
    size,
    totalElements,
    totalPages,
    hasNext,
    hasPrevious,
  };
}

/**
 * Computes 1-based inclusive display range (e.g., `1–20 of 148`) from zero-based API coordinates.
 */
export function getDisplayRange(
  page: number,
  size: number,
  itemCount: number,
  totalElements: number
): { start: number; end: number; total: number } {
  const safeTotal = Number.isFinite(totalElements) ? Math.max(0, Math.trunc(totalElements)) : 0;
  const safeCount = Number.isFinite(itemCount) ? Math.max(0, Math.trunc(itemCount)) : 0;
  if (safeTotal === 0 || safeCount === 0) {
    return { start: 0, end: 0, total: safeTotal };
  }
  const safePage = clampPageIndex(page);
  const safeSize = clampPageSize(size);
  const start = safePage * safeSize + 1;
  const end = Math.min(safeTotal, start + safeCount - 1);
  return { start, end, total: safeTotal };
}

/**
 * Generates compact zero-based page number tokens with ellipses for numbered pagination bars.
 * - `totalPages <= 5`: renders all pages directly (`1..totalPages`).
 * - Start (`page 0..1` for `siblingCount = 1`): `1 2 3 … last` (at `page 2`: `1 2 3 4 … last`).
 * - Middle: `1 … current-1 current current+1 … last`.
 * - End (`last-1..last`): `1 … last-2 last-1 last` (at `last-2`: `1 … last-3 last-2 last-1 last`).
 * - Collapses ONLY gaps of >= 2 hidden pages; a single missing page renders numerically.
 */
export function buildPageTokens(
  currentPage: number,
  totalPages: number,
  siblingCount: number = 1
): PageNumberToken[] {
  const safeTotal = Number.isFinite(totalPages) ? Math.max(0, Math.trunc(totalPages)) : 0;
  if (safeTotal <= 0) return [];

  const siblings = Math.max(0, Math.trunc(siblingCount));
  const maxDirectButtons = siblings * 2 + 3; // 5 for siblingCount = 1
  if (safeTotal <= maxDirectButtons) {
    return Array.from({ length: safeTotal }, (_, idx) => idx);
  }

  const last = safeTotal - 1;
  const clampedCurrent = computeClampedPage(currentPage, safeTotal);

  let windowStart = Math.max(1, clampedCurrent - siblings);
  let windowEnd = Math.min(last - 1, clampedCurrent + siblings);

  // Keep leading 1 2 3 visible near start and trailing (last-2)(last-1)(last) visible near end
  if (clampedCurrent <= siblings) {
    windowEnd = Math.min(last - 1, Math.max(windowEnd, siblings + 1));
  }
  if (clampedCurrent >= last - siblings) {
    windowStart = Math.max(1, Math.min(windowStart, last - siblings - 1));
  }

  const showLeftEllipsis = windowStart - 1 >= 2;
  const showRightEllipsis = last - 1 - windowEnd >= 2;

  const tokens: PageNumberToken[] = [0];

  if (showLeftEllipsis) {
    tokens.push('ellipsis-start');
  } else {
    for (let p = 1; p < windowStart; p += 1) {
      tokens.push(p);
    }
  }

  for (let p = windowStart; p <= windowEnd; p += 1) {
    tokens.push(p);
  }

  if (showRightEllipsis) {
    tokens.push('ellipsis-end');
  } else {
    for (let p = windowEnd + 1; p < last; p += 1) {
      tokens.push(p);
    }
  }

  tokens.push(last);
  return tokens;
}
