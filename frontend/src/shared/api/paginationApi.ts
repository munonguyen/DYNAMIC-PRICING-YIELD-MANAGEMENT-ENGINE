import i18n, { getCurrentLanguage } from '@shared/i18n';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { ApiRequestError, parseApiError } from '@shared/utils/systemMessages';
import type {
  AccountNotificationItem,
  AdminAuditLogEntry,
  AdminLedgerEntry,
  AdminTenantOverview,
  AdminUserAccount,
  AdminVenueGroup,
  CheckInHistoryItem,
  CommunityCommentItem,
  CommunityPostItem,
  CourtReviewItem,
  CourtPlayProfile,
  PublishedListing,
  LessorApplicationRecord,
  LessorBookingOrder,
  ModerationReportItem,
  MyTicketRecord,
  PayOsReviewItem,
} from '@shared/types/marketplace';
import type { ComplaintCase } from '@shared/types/complaints';
import type { RefundObligation } from '@shared/types/refunds';
import {
  clampPageIndex,
  clampPageSize,
  DEFAULT_PAGE_SIZE,
  normalizePageResponse,
  type PageQueryParams,
  type PageResponse,
} from '@shared/types/pagination';

export type ScalarQueryValue = string | number | boolean | null | undefined;
export type PageFilterRecord = Record<string, ScalarQueryValue>;

export interface FetchPageOptions<T> {
  /** Zero-based page index (defaults to 0). */
  page?: number;
  /** Page size clamped to 1..100 (defaults to 20). */
  size?: number;
  /** Optional server-side sort field. */
  sort?: string;
  /** Optional sort direction. */
  direction?: 'ASC' | 'DESC';
  /** Additional SQL filter query parameters; null/undefined/blank values are omitted. */
  filters?: PageFilterRecord;
  /** AbortSignal for canceling superseded requests. */
  signal?: AbortSignal;
  /** Request timeout in milliseconds (defaults to 15_000). */
  timeoutMs?: number;
  /** Attach current Bearer access token when available (defaults to true). */
  auth?: boolean;
  /** Optional explicit access token override (defaults to `marketplaceApi.getAccessToken()`). */
  accessToken?: string | null;
  /** Optional item mapper applied to each item in `PageResponse.items`. */
  mapItem?: (raw: unknown, index: number) => T;
}

export function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: unknown };
  return candidate.name === 'AbortError';
}

/**
 * Builds canonical URLSearchParams with zero-based `page`, clamped `size` (`1..100`),
 * optional `sort`/`direction`, and non-empty filter parameters.
 */
export function buildPageQueryParams(
  params?: PageQueryParams & { filters?: PageFilterRecord }
): URLSearchParams {
  const qs = new URLSearchParams();
  qs.set('page', String(clampPageIndex(params?.page)));
  qs.set('size', String(clampPageSize(params?.size, DEFAULT_PAGE_SIZE)));

  if (params?.sort && params.sort.trim()) {
    qs.set('sort', params.sort.trim());
  }
  if (params?.direction) {
    qs.set('direction', params.direction);
  }

  if (params?.filters) {
    const entries = Object.entries(params.filters).sort(([a], [b]) => a.localeCompare(b));
    for (const [key, value] of entries) {
      if (value === undefined || value === null) continue;
      if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) continue;
        qs.set(key, trimmed);
      } else if (typeof value === 'number') {
        if (!Number.isFinite(value)) continue;
        qs.set(key, String(value));
      } else if (typeof value === 'boolean') {
        qs.set(key, value ? 'true' : 'false');
      }
    }
  }

  return qs;
}

function resolveApiUrl(pathOrUrl: string, query: URLSearchParams): string {
  const base =
    pathOrUrl.startsWith('/api/') ||
    pathOrUrl.startsWith('http://') ||
    pathOrUrl.startsWith('https://')
      ? pathOrUrl
      : `/api/v1${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;

  const qs = query.toString();
  if (!qs) return base;
  return `${base}${base.includes('?') ? '&' : '?'}${qs}`;
}

/**
 * Fetches a canonical `PageResponse<T>` from an additive `/page` backend endpoint.
 * Preserves abort semantics, sends `Accept-Language` and Bearer auth headers,
 * and validates the returned page envelope strictly.
 */
export async function fetchPage<T>(
  pathOrUrl: string,
  options: FetchPageOptions<T> = {}
): Promise<PageResponse<T>> {
  const {
    page = 0,
    size = DEFAULT_PAGE_SIZE,
    sort,
    direction,
    filters,
    signal,
    timeoutMs = 15_000,
    auth = true,
    accessToken,
    mapItem,
  } = options;

  const safeSize = clampPageSize(size, DEFAULT_PAGE_SIZE);
  const query = buildPageQueryParams({ page, size: safeSize, sort, direction, filters });
  const url = resolveApiUrl(pathOrUrl, query);

  const controller = new AbortController();
  let timedOut = false;

  const onExternalAbort = () => controller.abort();
  if (signal) {
    if (signal.aborted) {
      controller.abort();
    } else {
      signal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timerId =
    timeoutMs > 0
      ? window.setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, timeoutMs)
      : null;

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Language': getCurrentLanguage(),
  };
  if (auth) {
    const token = accessToken !== undefined ? accessToken : marketplaceApi.getAccessToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  try {
    let response: Response;
    try {
      response = await fetch(url, {
        method: 'GET',
        headers,
        cache: 'no-store',
        signal: controller.signal,
      });
    } catch (cause) {
      if (signal?.aborted) {
        throw cause;
      }
      if (timedOut) {
        throw new ApiRequestError(i18n.t('notices.timeout'), 408);
      }
      throw new ApiRequestError(i18n.t('notices.networkError'), 0);
    }

    if (!response.ok) {
      throw await parseApiError(response, i18n.t('notices.strictError', { status: response.status }));
    }

    let payload: unknown;
    try {
      payload = await response.json();
    } catch (cause) {
      if (signal?.aborted) {
        throw cause;
      }
      if (timedOut) {
        throw new ApiRequestError(i18n.t('notices.timeout'), 408);
      }
      throw new ApiRequestError(i18n.t('notices.invalidJson'), 500);
    }

    return normalizePageResponse<T>(payload, { mapItem });
  } finally {
    if (timerId !== null) window.clearTimeout(timerId);
    signal?.removeEventListener('abort', onExternalAbort);
  }
}

// ---------------------------------------------------------------------------
// Confirmed Additive `/page` Domain Adapters (Zero-Based, SQL-Filtered)
// ---------------------------------------------------------------------------

const vnDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const vnHourFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  hourCycle: 'h23',
});

const DAY_MS = 86_400_000;

/**
 * Computes ISO-8601 `Instant` `[from, to)` bounds in `Asia/Ho_Chi_Minh` (`+07:00`)
 * for `/api/v1/checkins/orders/page` (`from` inclusive, `to` exclusive on `slot_start`).
 */
export function buildVietnamDateRangeIso(
  scope: 'ALL' | 'TODAY' | 'WEEK',
  now: Date = new Date()
): { from?: string; to?: string } {
  if (scope === 'ALL') return {};
  const parts = vnDateFormatter.formatToParts(now);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
  const ymd = `${pick('year')}-${pick('month')}-${pick('day')}`;
  const todayStartMs = Date.parse(`${ymd}T00:00:00+07:00`);
  if (!Number.isFinite(todayStartMs)) return {};
  if (scope === 'TODAY') {
    return {
      from: new Date(todayStartMs).toISOString(),
      to: new Date(todayStartMs + DAY_MS).toISOString(),
    };
  }
  return {
    from: new Date(todayStartMs - 6 * DAY_MS).toISOString(),
    to: new Date(todayStartMs + DAY_MS).toISOString(),
  };
}

function normalizeVenueOrderItem(raw: unknown, tenantId: string): LessorBookingOrder {
  const order = raw as LessorBookingOrder;
  const baseOrder: LessorBookingOrder = {
    ...order,
    providerId: tenantId,
    qrCode: order.qrCode ?? '',
    addOnTotal: order.addOnTotal ?? 0,
  };
  if (!order.slotStart) return baseOrder;
  const date = new Date(order.slotStart);
  if (Number.isNaN(date.getTime())) return baseOrder;
  const parts = vnDateFormatter.formatToParts(date);
  const pick = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value;
  return {
    ...baseOrder,
    dateIso: `${pick('year')}-${pick('month')}-${pick('day')}`,
    slotHour: Number(vnHourFormatter.format(date)),
  };
}

function cleanFilterValue(value?: string | null): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed === 'ALL') return undefined;
  return trimmed;
}

export function fetchAdminUsersPage(params: {
  page?: number;
  size?: number;
  q?: string;
  status?: string;
  role?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<AdminUserAccount>> {
  return fetchPage<AdminUserAccount>('/admin/users/page', {
    page: params.page,
    size: params.size,
    filters: {
      q: params.q?.trim() || undefined,
      status: cleanFilterValue(params.status),
      role: cleanFilterValue(params.role),
    },
    signal: params.signal,
  });
}

export function fetchAdminTenantsPage(params: {
  page?: number;
  size?: number;
  q?: string;
  status?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<AdminTenantOverview>> {
  return fetchPage<AdminTenantOverview>('/admin/tenants/page', {
    page: params.page,
    size: params.size,
    filters: {
      q: params.q?.trim() || undefined,
      status: cleanFilterValue(params.status),
    },
    signal: params.signal,
  });
}

export function fetchAdminResourceGroupsPage(params: {
  page?: number;
  size?: number;
  tenantId?: string;
  q?: string;
  status?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<AdminVenueGroup>> {
  return fetchPage<AdminVenueGroup>('/admin/resource-groups/page', {
    page: params.page,
    size: params.size,
    filters: {
      tenantId: cleanFilterValue(params.tenantId),
      q: params.q?.trim() || undefined,
      status: cleanFilterValue(params.status),
    },
    signal: params.signal,
  });
}

export function fetchAdminLedgerEntriesPage(params: {
  page?: number;
  size?: number;
  tenantId?: string;
  accountCode?: string;
  direction?: string;
  q?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<AdminLedgerEntry>> {
  return fetchPage<AdminLedgerEntry>('/admin/ledger-entries/page', {
    page: params.page,
    size: params.size,
    filters: {
      tenantId: cleanFilterValue(params.tenantId),
      accountCode: cleanFilterValue(params.accountCode),
      direction: cleanFilterValue(params.direction),
      q: params.q?.trim() || undefined,
    },
    signal: params.signal,
  });
}

export function fetchAdminAuditLogsPage(params: {
  page?: number;
  size?: number;
  tenantId?: string;
  action?: string;
  q?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<AdminAuditLogEntry>> {
  return fetchPage<AdminAuditLogEntry>('/admin/audit-logs/page', {
    page: params.page,
    size: params.size,
    filters: {
      tenantId: cleanFilterValue(params.tenantId),
      action: cleanFilterValue(params.action),
      q: params.q?.trim() || undefined,
    },
    signal: params.signal,
  });
}

export function fetchLessorApplicationsPage(params: {
  page?: number;
  size?: number;
  status?: string;
  q?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<LessorApplicationRecord>> {
  return fetchPage<LessorApplicationRecord>('/internal/lessor-applications/page', {
    page: params.page,
    size: params.size,
    filters: {
      status: cleanFilterValue(params.status),
      q: params.q?.trim() || undefined,
    },
    signal: params.signal,
  });
}

export function fetchMyTicketsPage(params: {
  page?: number;
  size?: number;
  status?: string;
  q?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<MyTicketRecord>> {
  return fetchPage<MyTicketRecord>('/bookings/my-tickets/page', {
    page: params.page,
    size: params.size,
    filters: {
      status: cleanFilterValue(params.status),
      q: params.q?.trim() || undefined,
    },
    signal: params.signal,
  });
}

export function fetchPaymentHistoryPage(params: {
  page?: number;
  size?: number;
  status?: string;
  q?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<MyTicketRecord>> {
  return fetchPage<MyTicketRecord>('/payments/history/page', {
    page: params.page,
    size: params.size,
    filters: {
      status: cleanFilterValue(params.status),
      q: params.q?.trim() || undefined,
    },
    signal: params.signal,
  });
}

export function fetchVenueOrdersPage(params: {
  tenantId: string;
  page?: number;
  size?: number;
  status?: string;
  q?: string;
  groupId?: string;
  from?: string;
  to?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<LessorBookingOrder>> {
  return fetchPage<LessorBookingOrder>('/checkins/orders/page', {
    page: params.page,
    size: params.size,
    filters: {
      tenantId: params.tenantId,
      status: cleanFilterValue(params.status),
      q: params.q?.trim() || undefined,
      groupId: cleanFilterValue(params.groupId),
      from: params.from || undefined,
      to: params.to || undefined,
    },
    signal: params.signal,
    mapItem: (raw) => normalizeVenueOrderItem(raw, params.tenantId),
  });
}

export function fetchCheckInHistoryPage(params: {
  tenantId: string;
  page?: number;
  size?: number;
  method?: string;
  groupId?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<CheckInHistoryItem>> {
  return fetchPage<CheckInHistoryItem>('/checkins/history/page', {
    page: params.page,
    size: params.size,
    filters: {
      tenantId: params.tenantId,
      method: cleanFilterValue(params.method),
      groupId: cleanFilterValue(params.groupId),
    },
    signal: params.signal,
  });
}

export function fetchMyComplaintsPage(params: {
  page?: number;
  size?: number;
  reservationId?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<ComplaintCase>> {
  return fetchPage<ComplaintCase>('/complaints/page', {
    page: params.page,
    size: params.size,
    filters: {
      reservationId: cleanFilterValue(params.reservationId),
    },
    signal: params.signal,
  });
}

export function fetchFinanceComplaintsPage(params: {
  page?: number;
  size?: number;
  status?: string;
  q?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<ComplaintCase>> {
  return fetchPage<ComplaintCase>('/finance/complaints/page', {
    page: params.page,
    size: params.size,
    filters: {
      status: cleanFilterValue(params.status),
      q: params.q?.trim() || undefined,
    },
    signal: params.signal,
  });
}

export function fetchCustomerRefundsPage(params: {
  page?: number;
  size?: number;
  tenantId?: string;
  pendingOnly?: boolean;
  q?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<RefundObligation>> {
  return fetchPage<RefundObligation>('/finance/refunds/page', {
    page: params.page,
    size: params.size,
    filters: {
      tenantId: cleanFilterValue(params.tenantId),
      pendingOnly: params.pendingOnly,
      q: params.q?.trim() || undefined,
    },
    signal: params.signal,
  });
}

export function fetchModerationPendingPostsPage(params: {
  page?: number;
  size?: number;
  signal?: AbortSignal;
}): Promise<PageResponse<CommunityPostItem>> {
  return fetchPage<CommunityPostItem>('/moderation/posts/page', {
    page: params.page,
    size: params.size,
    signal: params.signal,
  });
}

export function fetchModerationFlaggedCommentsPage(params: {
  page?: number;
  size?: number;
  signal?: AbortSignal;
}): Promise<PageResponse<CommunityCommentItem>> {
  return fetchPage<CommunityCommentItem>('/moderation/comments/page', {
    page: params.page,
    size: params.size,
    signal: params.signal,
  });
}

export function fetchModerationOpenReportsPage(params: {
  page?: number;
  size?: number;
  signal?: AbortSignal;
}): Promise<PageResponse<ModerationReportItem>> {
  return fetchPage<ModerationReportItem>('/moderation/reports/page', {
    page: params.page,
    size: params.size,
    signal: params.signal,
  });
}

export type SearchRentalMode = 'FIXED_SLOT' | 'METERED';

export function parseSearchRentalMode(value: unknown): SearchRentalMode | undefined {
  return value === 'FIXED_SLOT' || value === 'METERED' ? value : undefined;
}

export interface CourtSearchHit {
  groupId: string;
  groupCode: string;
  groupName: string;
  tenantId: string;
  venueName: string;
  venueAddress: string;
  sportCode: string;
  sportName: string;
  basePrice: number;
  minPrice: number;
  maxPrice: number;
  depositPercent: number;
  slotMinutes: number;
  score: number;
  rentalMode?: SearchRentalMode;
  playProfile?: CourtPlayProfile;
}

export function fetchSearchCourtsPage(params: {
  page?: number;
  size?: number;
  q?: string;
  sport?: string;
  tenantId?: string;
  formatCode?: string;
  players?: number;
  rentalMode?: 'FIXED_SLOT' | 'METERED' | string;
  signal?: AbortSignal;
}): Promise<PageResponse<CourtSearchHit>> {
  return fetchPage<CourtSearchHit>('/search/courts/page', {
    page: params.page,
    size: params.size,
    auth: false,
    filters: {
      q: params.q?.trim() || undefined,
      sport: cleanFilterValue(params.sport),
      tenantId: cleanFilterValue(params.tenantId),
      formatCode: cleanFilterValue(params.formatCode),
      players: typeof params.players === 'number' && Number.isFinite(params.players) ? params.players : undefined,
      rentalMode: cleanFilterValue(params.rentalMode),
    },
    signal: params.signal,
    mapItem: (raw) => {
      const hit = raw as CourtSearchHit;
      return { ...hit, rentalMode: parseSearchRentalMode(hit.rentalMode) };
    },
  });
}

// /listings/page uses the canonical published-listing DTO. Enrich display fields only;
// booking, check-in, availability and monetary fields always come from that response.
type RawPublishedListing = Omit<PublishedListing, 'city' | 'district' | 'rentalMode'> & {
  rentalMode?: unknown;
};

function normalizePublishedListingItem(value: unknown): PublishedListing {
  if (!value || typeof value !== 'object') throw new Error('INVALID_PUBLISHED_LISTING_ITEM');
  const raw = value as RawPublishedListing;
  if (!['QR_STAFF', 'PIN_COUNTER', 'QR_AND_PIN', 'MANUAL'].includes(raw.checkinMode) ||
      !Array.isArray(raw.upcomingSlots)) throw new Error('INVALID_PUBLISHED_LISTING_ITEM');
  const upcomingSlots = raw.upcomingSlots.map((slot) => {
    const occupancyPct = slot.totalCapacity > 0
      ? Math.round(((slot.totalCapacity - slot.availableCourts) / slot.totalCapacity) * 100) : 0;
    const date = new Date(slot.slotStart);
    if (!Number.isFinite(date.getTime())) throw new Error('INVALID_PUBLISHED_SLOT_TIME');
    const hour = Number(vnHourFormatter.format(date));
    return {
      ...slot,
      occupancyPct,
      timePeriod: hour < 12 ? 'MORNING' as const : hour < 17 ? 'AFTERNOON' as const : 'EVENING' as const,
      demandTag: slot.availableCourts <= 0 ? 'SOLD_OUT' as const
        : occupancyPct >= 65 ? 'PRIME_SURGE' as const : occupancyPct <= 25 ? 'OFF_PEAK' as const : 'STANDARD' as const,
    };
  });
  return {
    ...raw,
    city: '',
    district: '',
    rating: raw.avgRating ?? 0,
    galleryImages: raw.galleryMedia?.map((media) => media.url) ?? [],
    rentalMode: parseSearchRentalMode(raw.rentalMode),
    upcomingSlots,
  };
}

export function fetchPublishedListingsPage(params: {
  page?: number;
  size?: number;
  q?: string;
  sport?: string;
  tenantId?: string;
  formatCode?: string;
  players?: number;
  rentalMode?: 'FIXED_SLOT' | 'METERED' | string;
  from?: string;
  to?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<PublishedListing>> {
  return fetchPage<PublishedListing>('/listings/page', {
    page: params.page,
    size: params.size,
    auth: false,
    filters: {
      q: params.q?.trim() || undefined,
      sport: cleanFilterValue(params.sport),
      tenantId: cleanFilterValue(params.tenantId),
      formatCode: cleanFilterValue(params.formatCode),
      players: typeof params.players === 'number' && Number.isFinite(params.players) ? params.players : undefined,
      rentalMode: cleanFilterValue(params.rentalMode),
      from: params.from?.trim() || undefined,
      to: params.to?.trim() || undefined,
    },
    signal: params.signal,
    mapItem: normalizePublishedListingItem,
  });
}

export function fetchPayOsReviewPage(params: {
  page?: number;
  size?: number;
  q?: string;
  signal?: AbortSignal;
}): Promise<PageResponse<PayOsReviewItem>> {
  return fetchPage<PayOsReviewItem>('/finance/payos/review/page', {
    page: params.page,
    size: params.size,
    filters: {
      q: params.q?.trim() || undefined,
    },
    signal: params.signal,
  });
}

export function fetchAccountNotificationsPage(params: {
  page?: number;
  size?: number;
  roleScope?: string;
  unreadOnly?: boolean;
  signal?: AbortSignal;
}): Promise<PageResponse<AccountNotificationItem>> {
  return fetchPage<AccountNotificationItem>('/account/notifications/page', {
    page: params.page,
    size: params.size,
    filters: {
      roleScope: cleanFilterValue(params.roleScope),
      unreadOnly: params.unreadOnly,
    },
    signal: params.signal,
  });
}

export function fetchLessorReviewsPage(params: {
  tenantId: string;
  page?: number;
  size?: number;
  star?: number | null;
  unrepliedOnly?: boolean;
  signal?: AbortSignal;
}): Promise<PageResponse<CourtReviewItem>> {
  return fetchPage<CourtReviewItem>('/lessor/reviews/page', {
    page: params.page,
    size: params.size,
    filters: {
      tenantId: params.tenantId,
      star: typeof params.star === 'number' && Number.isFinite(params.star) ? params.star : undefined,
      unrepliedOnly: params.unrepliedOnly,
    },
    signal: params.signal,
  });
}
