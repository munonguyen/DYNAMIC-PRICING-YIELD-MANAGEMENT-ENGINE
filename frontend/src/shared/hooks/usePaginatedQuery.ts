import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isAbortError } from '@shared/api/paginationApi';
import {
  clampPageIndex,
  clampPageSize,
  computeClampedPage,
  DEFAULT_PAGE_INDEX,
  DEFAULT_PAGE_SIZE,
  type PageResponse,
} from '@shared/types/pagination';

export interface PaginatedFetchArgs<TFilters> {
  page: number;
  size: number;
  filters: TFilters;
  signal: AbortSignal;
}

export interface UsePaginatedQueryOptions<T, TFilters = Record<string, unknown>> {
  /** Async fetcher receiving zero-based page, clamped size, current filters, and AbortSignal. */
  fetcher: (args: PaginatedFetchArgs<TFilters>) => Promise<PageResponse<T>>;
  /** Filter/sort payload; any serialized value change resets page to 0 and hides stale rows immediately during render. */
  filters: TFilters;
  /** Optional tenant/entity scope key; changes reset page to 0 and gate out previous scope rows immediately during render. */
  scopeKey?: string | number | null;
  /** Initial zero-based page index (defaults to 0). */
  initialPage?: number;
  /** Initial page size clamped to 1..100 (defaults to 20). */
  initialSize?: number;
  /** Set to false to pause fetching (aborts any in-flight request). */
  enabled?: boolean;
  /** Keep previous page items visible during same-scope, same-filter page transitions (defaults to true). */
  keepPreviousData?: boolean;
  /** Optional visibility-aware background refresh interval in ms (disabled when omitted or <= 0). */
  pollIntervalMs?: number;
  /** Optional callback invoked on non-aborted errors. */
  onError?: (error: unknown) => void;
}

export interface UsePaginatedQueryResult<T> {
  items: T[];
  data: PageResponse<T> | null;
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
  hasNext: boolean;
  hasPrevious: boolean;
  /** True on initial load or whenever loading with no identity-matched data. */
  loading: boolean;
  /** True during any active network request (including page transitions and refreshes). */
  isFetching: boolean;
  /** True when loaded cleanly for the current scope/filters with zero items. */
  isEmpty: boolean;
  error: unknown | null;
  errorMessage: string | null;
  setPage: (nextZeroBasedPage: number) => void;
  setSize: (nextSize: number) => void;
  nextPage: () => void;
  previousPage: () => void;
  refresh: () => void;
  /**
   * Call after deleting/archiving/resolving rows on the current page.
   * Automatically steps back one page when the current page becomes empty (`page > 0`),
   * and triggers a fresh server query.
   */
  handleRowsRemoved: (removedCount?: number) => void;
}

interface ScopedPageState<T> {
  scope: string;
  resetKey: string;
  response: PageResponse<T>;
}

interface ScopedErrorState {
  scope: string;
  resetKey: string;
  cause: unknown;
}

function stableSerialize(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableSerialize(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
    a.localeCompare(b)
  );
  return `{${entries
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${JSON.stringify(k)}:${stableSerialize(v)}`)
    .join(',')}}`;
}

function extractErrorMessage(cause: unknown): string {
  if (cause instanceof Error && cause.message.trim()) {
    return cause.message;
  }
  if (typeof cause === 'string' && cause.trim()) {
    return cause;
  }
  return 'Request failed';
}

/**
 * Reusable zero-based server-pagination hook with:
 * - render-time scope & filter identity gating (zero 1-frame stale tenant or filter leak),
 * - automatic page reset to `0` on filter or tenant/scope change (single request, no double fetch),
 * - `AbortController` + monotonic sequence + identity guard rejecting stale responses,
 * - automatic clamping after row removal / server shrinkage.
 */
export function usePaginatedQuery<T, TFilters = Record<string, unknown>>(
  options: UsePaginatedQueryOptions<T, TFilters>
): UsePaginatedQueryResult<T> {
  const {
    fetcher,
    filters,
    scopeKey = null,
    initialPage = DEFAULT_PAGE_INDEX,
    initialSize = DEFAULT_PAGE_SIZE,
    enabled = true,
    keepPreviousData = true,
    pollIntervalMs,
    onError,
  } = options;

  const [page, setPageState] = useState<number>(() => clampPageIndex(initialPage));
  const [size, setSizeState] = useState<number>(() => clampPageSize(initialSize, DEFAULT_PAGE_SIZE));
  const [revision, setRevision] = useState<number>(0);
  const [dataState, setDataState] = useState<ScopedPageState<T> | null>(null);
  const [errorState, setErrorState] = useState<ScopedErrorState | null>(null);
  const [isFetching, setIsFetching] = useState<boolean>(false);

  const filterKey = useMemo(() => stableSerialize(filters), [filters]);
  const normalizedScope = scopeKey === null || scopeKey === undefined ? '' : String(scopeKey);
  const combinedResetKey = `${normalizedScope}::${filterKey}`;

  // Always keep latest identity/callbacks in refs for stale-response rejection before state writes.
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const filtersRef = useRef(filters);
  filtersRef.current = filters;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;
  const currentScopeRef = useRef<string>(normalizedScope);
  currentScopeRef.current = normalizedScope;
  const currentResetKeyRef = useRef<string>(combinedResetKey);
  currentResetKeyRef.current = combinedResetKey;

  const lastCommittedResetKeyRef = useRef<string>(combinedResetKey);
  const requestSeqRef = useRef<number>(0);
  const activeControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef<boolean>(true);

  // Render-time identity gating: never expose rows/errors from a different tenant or filter set,
  // even during the frame before the reset effect executes.
  const identityMatches =
    dataState !== null &&
    dataState.scope === normalizedScope &&
    dataState.resetKey === combinedResetKey;
  const pendingIdentityReset = lastCommittedResetKeyRef.current !== combinedResetKey;

  const visibleData = identityMatches ? dataState.response : null;
  const visibleError =
    errorState !== null &&
    errorState.scope === normalizedScope &&
    errorState.resetKey === combinedResetKey
      ? errorState.cause
      : null;

  const currentItemsLengthRef = useRef<number>(0);
  const currentPageRef = useRef<number>(page);
  currentItemsLengthRef.current = visibleData?.items.length ?? 0;
  currentPageRef.current = pendingIdentityReset ? 0 : page;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      activeControllerRef.current?.abort();
    };
  }, []);

  const executeFetch = useCallback(
    (
      targetPage: number,
      targetSize: number,
      capturedScope: string,
      capturedResetKey: string,
      clearBeforeFetch: boolean
    ) => {
      activeControllerRef.current?.abort();
      const controller = new AbortController();
      activeControllerRef.current = controller;

      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;

      if (clearBeforeFetch) {
        setDataState(null);
      }
      setErrorState(null);
      setIsFetching(true);

      fetcherRef
        .current({
          page: targetPage,
          size: targetSize,
          filters: filtersRef.current,
          signal: controller.signal,
        })
        .then((response) => {
          if (
            !mountedRef.current ||
            controller.signal.aborted ||
            seq !== requestSeqRef.current ||
            capturedScope !== currentScopeRef.current ||
            capturedResetKey !== currentResetKeyRef.current
          ) {
            return;
          }

          // Clamp downward if deletions/filters caused the requested page to overshoot totalPages.
          const clampedPage = computeClampedPage(targetPage, response.totalPages);
          const overshotNonEmpty =
            targetPage > 0 &&
            response.items.length === 0 &&
            (response.totalPages === 0 || targetPage >= response.totalPages);

          if (overshotNonEmpty && clampedPage !== targetPage) {
            setPageState(clampedPage);
            if (response.totalPages === 0) {
              setDataState({
                scope: capturedScope,
                resetKey: capturedResetKey,
                response: { ...response, page: 0, hasPrevious: false, hasNext: false },
              });
              setIsFetching(false);
            }
            return;
          }

          setDataState({
            scope: capturedScope,
            resetKey: capturedResetKey,
            response,
          });
          setErrorState(null);
          setIsFetching(false);
        })
        .catch((cause: unknown) => {
          if (
            !mountedRef.current ||
            controller.signal.aborted ||
            isAbortError(cause) ||
            seq !== requestSeqRef.current ||
            capturedScope !== currentScopeRef.current ||
            capturedResetKey !== currentResetKeyRef.current
          ) {
            return;
          }
          setErrorState({
            scope: capturedScope,
            resetKey: capturedResetKey,
            cause,
          });
          setIsFetching(false);
          onErrorRef.current?.(cause);
        });
    },
    []
  );

  useEffect(() => {
    if (!enabled) {
      activeControllerRef.current?.abort();
      requestSeqRef.current += 1;
      setIsFetching(false);
      return;
    }

    const resetChanged = lastCommittedResetKeyRef.current !== combinedResetKey;
    lastCommittedResetKeyRef.current = combinedResetKey;

    if (resetChanged && page !== 0) {
      activeControllerRef.current?.abort();
      requestSeqRef.current += 1;
      setDataState(null);
      setErrorState(null);
      setPageState(0);
      return;
    }

    const effectivePage = resetChanged ? 0 : page;
    executeFetch(effectivePage, size, normalizedScope, combinedResetKey, resetChanged || !keepPreviousData);
  }, [enabled, normalizedScope, combinedResetKey, page, size, revision, keepPreviousData, executeFetch]);

  useEffect(() => {
    if (!enabled || !pollIntervalMs || pollIntervalMs <= 0) return;
    const timerId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        setRevision((prev) => prev + 1);
      }
    }, pollIntervalMs);
    return () => window.clearInterval(timerId);
  }, [enabled, pollIntervalMs]);

  const setPage = useCallback(
    (nextZeroBasedPage: number) => {
      const safe = clampPageIndex(nextZeroBasedPage);
      setPageState((prev) => {
        if (visibleData && visibleData.totalPages > 0) {
          const clamped = computeClampedPage(safe, visibleData.totalPages);
          return clamped === prev ? prev : clamped;
        }
        return safe === prev ? prev : safe;
      });
    },
    [visibleData]
  );

  const setSize = useCallback(
    (nextSize: number) => {
      const safe = clampPageSize(nextSize, DEFAULT_PAGE_SIZE);
      if (safe === size) return;
      setSizeState(safe);
      setPageState(0);
    },
    [size]
  );

  const nextPage = useCallback(() => {
    if (!visibleData?.hasNext) return;
    setPageState((prev) => computeClampedPage(prev + 1, visibleData.totalPages));
  }, [visibleData]);

  const previousPage = useCallback(() => {
    setPageState((prev) => Math.max(0, prev - 1));
  }, []);

  const refresh = useCallback(() => {
    setRevision((prev) => prev + 1);
  }, []);

  const handleRowsRemoved = useCallback((removedCount: number = 1) => {
    const safeRemoved = Math.max(1, Math.trunc(removedCount));
    const currentLen = currentItemsLengthRef.current;
    const currentPg = currentPageRef.current;
    if (currentPg > 0 && currentLen <= safeRemoved) {
      setPageState(currentPg - 1);
    } else {
      setRevision((prev) => prev + 1);
    }
  }, []);

  const displayedPage = pendingIdentityReset ? 0 : page;
  const items = visibleData?.items ?? [];
  const totalElements = visibleData?.totalElements ?? 0;
  const totalPages = visibleData?.totalPages ?? 0;
  const hasNext = visibleData?.hasNext ?? false;
  const hasPrevious = visibleData?.hasPrevious ?? displayedPage > 0;
  const effectiveFetching = enabled && (isFetching || pendingIdentityReset);
  const loading = effectiveFetching && visibleData === null;
  const isEmpty = !effectiveFetching && visibleError === null && visibleData !== null && items.length === 0;
  const errorMessage = visibleError !== null ? extractErrorMessage(visibleError) : null;

  return {
    items,
    data: visibleData,
    page: displayedPage,
    size,
    totalElements,
    totalPages,
    hasNext,
    hasPrevious,
    loading,
    isFetching: effectiveFetching,
    isEmpty,
    error: visibleError,
    errorMessage,
    setPage,
    setSize,
    nextPage,
    previousPage,
    refresh,
    handleRowsRemoved,
  };
}
