import type { PublicUserProfile, PersonalUserProfile, UpdateSocialProfile, ProfileMediaKind, ProfilePostsPage } from '@/types/socialProfile';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Linking, Platform } from 'react-native';
import { completeNativeTurnstileChallenge } from './turnstileChallenge';
import { withAuthenticationProof, isPendingRegistration, type PendingRegistration } from './protectedAuthentication';
import i18n, { getCurrentMobileLanguage } from '@/i18n';
import { MobileApiError, parseMobileApiError } from '@/utils/errorMessages';
import type {
  AccountNotificationFeed,
  AccountNotificationItem,
  AccountProfile,
  AccountVerificationChallenge,
  AdminAuditLogEntry,
  AdminCommissionRule,
  AdminLedgerEntry,
  AdminRbacMatrix,
  AdminTenantOverview,
  AdminUserAccount,
  AnalyticsDashboardData,
  AuthSession,
  BalancePaymentMode,
  BookingCourtAvailability,
  BookingPaymentStatus,
  CancelBookingResult,
  CheckInHistoryItem,
  CheckInResult,
  CheckoutContactProfile,
  CheckoutProvider,
  CommissionAuditResponse,
  CommissionDebtQrResult,
  CommunityCommentItem,
  CommunityPostItem,
  CommunityReactionResult,
  CourtFloorDraft,
  CourtFloorLayout,
  CourtPlayProfile,
  CourtReviewItem,
  CustomerSchedule,
  EditorialArticle,
  EligibleBookingForReview,
  HoldSlotResult,
  LessorApplicationRecord,
  LessorBookingOrder,
  ModerationDashboardOverview,
  ModerationKycOverview,
  MyTicketRecord,
  PartnerEscrowWallet,
  PendingSettlementDispute,
  PersonalIdentityKycItem,
  PhysicalCourtUnit,
  PlatformRevenueReport,
  PriceQuote,
  PublicRankingsResponse,
  PublishedListing,
  QrInspectResult,
  ReconciliationSummary,
  ResourceGroupDetail,
  RoleCode,
  SimulationResult,
  SlotListingQuote,
  SportTypeItem,
  TenantBankKycRequestItem,
  VenueAnnouncement,
  VenueConversation,
  VenueConversationSummary,
  VenueCourtSnapshot,
  VenueMessage,
  VenueOperationsSnapshot,
  VerifiedCheckoutContact,
  PayOsReviewItem,
} from '@/types/domain';

function resolveDefaultApiBase(): string {
  const configured = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (configured && configured.trim().length > 0) {
    return configured.trim().replace(/\/$/, '');
  }
  return 'https://arenapulse.online/api/v1';
}

export const API_BASE_URL = resolveDefaultApiBase();
export const WEB_ASSET_ORIGIN =
  API_BASE_URL.replace(/\/api\/v\d+\/?$/, '') || 'https://arenapulse.online';
const SESSION_STORAGE_KEY = 'arenapulse_mobile_session_v1';

const SPORT_FALLBACK_IMAGES: Record<string, string> = {
  PICKLEBALL: '/images/real-pickleball-indoor.jpg',
  TENNIS: '/images/court-tennis-pro.jpg',
  FOOTBALL: '/images/real-football-night-turf.jpg',
  BADMINTON: '/images/real-badminton-indoor.jpg',
  BASKETBALL: '/images/real-basketball-indoor.jpg',
};

export function resolveMediaUrl(rawUrl?: string | null, sportCode?: string): string {
  const candidate =
    rawUrl && rawUrl.trim().length > 0
      ? rawUrl.trim()
      : SPORT_FALLBACK_IMAGES[(sportCode || '').toUpperCase()] || '/images/hero-fairway-complex.jpg';
  if (/^https?:\/\//i.test(candidate)) {
    return candidate;
  }
  return `${WEB_ASSET_ORIGIN}${candidate.startsWith('/') ? '' : '/'}${candidate}`;
}

function inferAddressLocation(raw: PublishedListing): { city: string; district: string } {
  if (raw.city && raw.district) {
    return { city: raw.city, district: raw.district };
  }
  const parts = (raw.venueAddress || '')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  const city = raw.city || parts[parts.length - 1] || i18n.t('common.vietnam');
  const district = raw.district || (parts.length >= 2 ? parts[parts.length - 2] : raw.venueName || '');
  return { city, district };
}

function enrichSlotQuoteItem(slot: SlotListingQuote): SlotListingQuote {
  const occ =
    slot.totalCapacity > 0
      ? Math.round(((slot.totalCapacity - slot.availableCourts) / slot.totalCapacity) * 100)
      : 0;
  const demandTag: SlotListingQuote['demandTag'] =
    slot.availableCourts <= 0
      ? 'SOLD_OUT'
      : occ >= 65
        ? 'PRIME_SURGE'
        : occ <= 25
          ? 'OFF_PEAK'
          : 'STANDARD';
  const hour = new Date(slot.slotStart).getHours();
  const timePeriod: SlotListingQuote['timePeriod'] =
    hour < 12 ? 'MORNING' : hour < 17 ? 'AFTERNOON' : 'EVENING';
  return { ...slot, occupancyPct: occ, demandTag, timePeriod };
}

function normalizeReviewItem(raw: Partial<CourtReviewItem> & { id: string; createdAt: string }): CourtReviewItem {
  const author = raw.authorDisplayName || raw.authorName || '';
  const score = raw.overallRating ?? raw.rating ?? 0;
  const body = raw.commentText ?? raw.comment ?? '';
  return {
    ...raw,
    authorName: author,
    authorDisplayName: author,
    rating: score,
    overallRating: score,
    comment: body,
    commentText: body,
  };
}

function enrichListing(raw: PublishedListing): PublishedListing {
  const slots: SlotListingQuote[] = (raw.upcomingSlots || []).map(enrichSlotQuoteItem);

  const { city, district } = inferAddressLocation(raw);
  const resolvedRating = raw.avgRating ?? raw.rating ?? 0;

  const provider = raw.provider ?? {
    providerId: raw.tenantId,
    providerName: raw.venueName,
    badge: '',
    city,
    district,
    verified: false,
    yearsPartner: 0,
    responseRatePct: null,
    responseTimeLabel: '',
    totalManagedCourts: raw.totalUnits ?? 0,
    commissionRatePct: 0,
    platformGuarantee: '',
  };

  const galleryMedia = (raw.galleryMedia || []).map((m) => ({
    ...m,
    url: resolveMediaUrl(m.url, raw.sportCode),
  }));

  return {
    ...raw,
    imageUrl: resolveMediaUrl(raw.imageUrl || galleryMedia[0]?.url, raw.sportCode),
    galleryMedia,
    city: city || provider.city || '',
    district: district || provider.district || '',
    rating: resolvedRating,
    reviewCount: raw.reviewCount ?? 0,
    provider: {
      ...provider,
      city: provider.city || city,
      district: provider.district || district,
    },
    upcomingSlots: slots,
  };
}

export async function loadStoredSession(): Promise<{
  session: AuthSession;
  activeRole: RoleCode;
} | null> {
  try {
    const raw = await AsyncStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { session: AuthSession; activeRole: RoleCode };
    if (!parsed?.session?.accessToken) return null;
    if (parsed.session.expiresAt && Date.parse(parsed.session.expiresAt) < Date.now()) {
      await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function saveStoredSession(
  session: AuthSession | null,
  activeRole: RoleCode
): Promise<void> {
  try {
    if (!session) {
      await AsyncStorage.removeItem(SESSION_STORAGE_KEY);
      return;
    }
    await AsyncStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({ session, activeRole }));
  } catch {
    // ignore storage errors
  }
}

class MobileApiClient {
  private accessToken: string | null = null;
  private unauthorizedHandler: (() => void) | null = null;

  setAccessToken(token: string | null) {
    this.accessToken = token;
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  setUnauthorizedHandler(handler: (() => void) | null) {
    this.unauthorizedHandler = handler;
  }

  private headers(extra?: Record<string, string>): Record<string, string> {
    const base: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept-Language': getCurrentMobileLanguage(),
      ...(extra || {}),
    };
    if (this.accessToken) {
      base.Authorization = `Bearer ${this.accessToken}`;
    }
    return base;
  }

  private async request<T>(
    path: string,
    options?: { method?: string; body?: unknown; timeoutMs?: number }
  ): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), options?.timeoutMs ?? 12000);
    const method = options?.method ?? (options?.body !== undefined ? 'POST' : 'GET');
    let res: Response;
    try {
      res = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers: this.headers(),
        body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
        signal: controller.signal,
      });
    } catch {
      if (controller.signal.aborted) {
        throw new MobileApiError(i18n.t('notices.timeout'), 408);
      }
      throw new MobileApiError(
        i18n.t('notices.networkError', { url: API_BASE_URL }),
        0
      );
    } finally {
      clearTimeout(timer);
    }

    if (!res.ok) {
      if (res.status === 401 && this.accessToken && !path.startsWith('/auth/')) {
        this.unauthorizedHandler?.();
      }
      throw await parseMobileApiError(res);
    }

    if (res.status === 204) {
      return undefined as T;
    }
    return (await res.json()) as T;
  }

  // ==================== AUTH & PROFILE ====================
  requestAccountDeletion(): Promise<{ id: string; requestedAt: string }> {
    return this.request('/account/privacy/deletion-request', { body: {} });
  }

  requestRegistrationEmailOtp(username: string, password: string): Promise<AccountVerificationChallenge> {
    return this.request('/auth/email/challenge', { body: { username: username.trim(), password } });
  }

  requestPasswordReset(email: string): Promise<{ challengeId: string; expiresInSeconds: number }> {
    return this.request('/auth/password-reset/request', { body: { email: email.trim() } });
  }

  completePasswordReset(challengeId: string, otpCode: string, newPassword: string): Promise<void> {
    return this.request('/auth/password-reset/complete', { body: { challengeId, otpCode, newPassword } });
  }

  async completeRegistrationEmailOtp(challengeId: string, otpCode: string): Promise<AuthSession> {
    return this.request<AuthSession>('/auth/email/verify', { body: { challengeId, otpCode } });
  }

  googleSignInStatus(): Promise<{ enabled: boolean }> {
    return this.request('/auth/google/status');
  }

  startGoogleSignIn(): Promise<{ authorizationUrl: string; proof: string }> {
    return this.request('/auth/google/start', {
      body: { platform: Platform.OS === 'android' ? 'ANDROID' : 'MOBILE', link: false },
    });
  }

  async completeGoogleSignIn(ticket: string, proof: string): Promise<AuthSession> {
    const session = await this.request<AuthSession>('/auth/google/exchange', {
      body: { ticket, proof },
    });
    this.setAccessToken(session.accessToken);
    return session;
  }

  private authenticationProofDependencies() {
    return {
      required: (error: unknown) => error instanceof MobileApiError && error.status === 403
        && error.code === 'AUTH_TURNSTILE_REQUIRED',
      solve: (action: 'login' | 'register', username: string) => completeNativeTurnstileChallenge({
        apiBaseUrl: API_BASE_URL, language: getCurrentMobileLanguage(),
        start: () => this.request('/auth/turnstile/native/start', { body: { username, action } }),
        status: (challengeId, proof, timeoutMs) => this.request('/auth/turnstile/native/status', {
          body: { challengeId, proof }, timeoutMs,
        }),
        openUrl: (url) => Linking.openURL(url),
      }),
    };
  }

  async login(username: string, password: string): Promise<AuthSession> {
    const credentials = { username: username.trim(), password };
    const session = await withAuthenticationProof('login', credentials.username,
      proof => this.request<AuthSession>('/auth/login', { body: { ...credentials, ...proof } }),
      this.authenticationProofDependencies());
    this.setAccessToken(session.accessToken);
    return session;
  }

  async register(payload: {
    username: string;
    password: string;
    email: string;
    firstName: string;
    lastName: string;
    phone?: string;
  }): Promise<PendingRegistration | AuthSession> {
    const policy = await this.request<{ enabled: boolean; registrationEnabled?: boolean }>('/auth/turnstile/config');
    if (typeof policy?.enabled !== 'boolean' || (policy.registrationEnabled !== undefined
      && typeof policy.registrationEnabled !== 'boolean')) throw new Error('Invalid security policy');
    const credentials = { ...payload, username: payload.username.trim() };
    const result = await withAuthenticationProof('register', credentials.username,
      proof => this.request<unknown>('/auth/register', { body: { ...credentials, ...proof } }),
      this.authenticationProofDependencies());
    if (!isPendingRegistration(result)) throw new Error('Invalid registration response');
    // During staged rollout, legacy login grants the email continuation permission.
    if (policy.enabled && !policy.registrationEnabled) return this.login(credentials.username, payload.password);
    return result;
  }

  async logout(): Promise<void> {
    try {
      if (this.accessToken) {
        await this.request('/auth/logout', { method: 'POST', body: {} });
      }
    } finally {
      this.setAccessToken(null);
    }
  }

  getCurrentProfile(): Promise<{ id: string; username: string; roles: AuthSession['roles'] }> {
    return this.request('/users/me');
  }

  // ==================== PUBLIC CATALOGUE & PRICING ====================
  listSportTypes(): Promise<SportTypeItem[]> {
    return this.request('/sport-types');
  }

  async listPublishedListings(): Promise<PublishedListing[]> {
    const rows = await this.request<PublishedListing[]>('/listings');
    const enriched = rows.map(enrichListing);
    const profiles = await this.getCourtPlayProfiles(enriched.map((l) => l.groupId)).catch(() => []);
    const byGroup = new Map(profiles.map((profile) => [profile.groupId, profile]));
    return enriched.map((listing) => ({
      ...listing,
      playProfile: byGroup.get(listing.groupId) ?? listing.playProfile ?? null,
    }));
  }

  async getCourtPlayProfiles(groupIds: string[]): Promise<CourtPlayProfile[]> {
    const ids = Array.from(new Set(groupIds)).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
    if (!ids.length) return [];
    const batches: string[][] = [];
    for (let i = 0; i < ids.length; i += 100) batches.push(ids.slice(i, i + 100));
    const lists = await Promise.all(
      batches.map((batch) =>
        this.request<CourtPlayProfile[]>(
          `/catalogue/court-play-profiles?groupIds=${batch.map(encodeURIComponent).join(',')}`
        )
      )
    );
    return lists.flat();
  }

  saveCourtPlayProfile(
    groupId: string,
    formatCodes: string[],
    expectedVersion: number
  ): Promise<CourtPlayProfile> {
    return this.request(`/inventory/groups/${encodeURIComponent(groupId)}/play-profile`, {
      method: 'PUT',
      body: { formatCodes, expectedVersion },
    });
  }

  async getGroupSlotsForDate(
    groupId: string,
    dateIso: string,
    durationSlots = 1
  ): Promise<SlotListingQuote[]> {
    const q = new URLSearchParams({
      date: dateIso,
      durationSlots: String(Math.max(1, durationSlots)),
    }).toString();
    const rows = await this.request<SlotListingQuote[]>(
      `/listings/${encodeURIComponent(groupId)}/slots?${q}`
    );
    return (rows || []).map(enrichSlotQuoteItem);
  }

  getCourtAvailability(
    groupId: string,
    slotStart: string,
    durationSlots = 1
  ): Promise<BookingCourtAvailability> {
    const q = new URLSearchParams({
      slotStart,
      durationSlots: String(Math.max(1, durationSlots)),
    }).toString();
    return this.request(`/listings/${encodeURIComponent(groupId)}/court-availability?${q}`);
  }

  getDynamicPriceQuote(
    groupId: string,
    slotStart: string,
    durationSlots = 1
  ): Promise<PriceQuote> {
    const q = new URLSearchParams({
      groupId,
      slotStart,
      durationSlots: String(Math.max(1, durationSlots)),
    }).toString();
    return this.request(`/pricing/quote?${q}`);
  }

  // ==================== PUBLIC ANNOUNCEMENTS, NEWS, COMMUNITY & RANKINGS ====================
  listPublicAnnouncements(): Promise<{ items: VenueAnnouncement[]; unreadCount: number }> {
    return this.request('/announcements');
  }

  markAnnouncementRead(id: string): Promise<void> {
    return this.request(`/announcements/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
      body: {},
    });
  }

  markAllAnnouncementsRead(): Promise<void> {
    return this.request('/announcements/read-all', { body: {} });
  }

  async publishPlatformAnnouncement(
    draft: Omit<VenueAnnouncement, 'id' | 'publishedAt'>
  ): Promise<VenueAnnouncement> {
    const created = await this.request<{ id: string }>('/announcements', {
      body: {
        locationId: 'ALL',
        venueName: draft.venueName,
        city: draft.city,
        targetRoles: ['ALL'],
        category: draft.category,
        severity: draft.severity,
        titleVi: draft.title,
        titleEn: draft.title,
        summaryVi: draft.summary,
        summaryEn: draft.summary,
        effectiveWindow: draft.effectiveWindow,
      },
    });
    return {
      ...draft,
      id: created.id || `ann-${Date.now()}`,
      publishedAt: new Date().toISOString(),
    };
  }

  async listEditorialNews(): Promise<EditorialArticle[]> {
    const rows = await this.request<EditorialArticle[]>('/news');
    return (rows || []).map((a) => ({
      ...a,
      coverImageUrl: resolveMediaUrl(a.coverImageUrl),
    }));
  }

  getPublicRankings(period: 'WEEK' | 'MONTH' | 'ALL_TIME' = 'WEEK'): Promise<PublicRankingsResponse> {
    return this.request(`/rankings?period=${period}`);
  }

  async listCommunityPosts(sportCode?: string): Promise<CommunityPostItem[]> {
    const q =
      sportCode && sportCode !== 'ALL'
        ? `?${new URLSearchParams({ sport: sportCode }).toString()}`
        : '';
    const res = await this.request<{ items?: CommunityPostItem[] } | CommunityPostItem[]>(
      `/community/posts${q}`
    );
    return Array.isArray(res) ? res : res.items || [];
  }

  createCommunityPost(payload: {
    postType: string;
    sportCode: string;
    title: string;
    body: string;
    districtArea?: string;
    playTimeText?: string;
    skillLevel?: string;
    slotsNeeded?: number;
  }): Promise<CommunityPostItem> {
    return this.request('/community/posts', { body: payload });
  }

  reactCommunityPost(
    postId: string,
    reactionType: 'LIKE' | 'FIRE' | 'LOVE' = 'LIKE'
  ): Promise<CommunityReactionResult> {
    return this.request(`/community/posts/${encodeURIComponent(postId)}/react`, {
      body: { reactionType },
    });
  }

  updateCommunityMatchStatus(
    postId: string,
    payload: { slotsFilled?: number; matchOpen?: boolean }
  ): Promise<CommunityPostItem> {
    return this.request(`/community/posts/${encodeURIComponent(postId)}/match-status`, {
      method: 'PATCH',
      body: payload,
    });
  }

  submitContentReport(payload: {
    targetType: 'POST' | 'COMMENT' | 'REVIEW';
    targetId: string;
    reasonCode: string;
    details?: string;
  }): Promise<{ accepted: boolean; duplicate: boolean; autoHidden: boolean }> {
    return this.request('/community/reports', { body: payload });
  }

  listPostComments(postId: string): Promise<CommunityCommentItem[]> {
    return this.request(`/community/posts/${encodeURIComponent(postId)}/comments`);
  }

  addPostComment(postId: string, body: string): Promise<CommunityCommentItem> {
    return this.request(`/community/posts/${encodeURIComponent(postId)}/comments`, {
      body: { body },
    });
  }

  async listListingReviews(groupId: string): Promise<CourtReviewItem[]> {
    const feed = await this.listListingReviewsFeed(groupId);
    return feed.items;
  }

  async listListingReviewsFeed(groupId: string): Promise<{
    items: CourtReviewItem[];
    eligibleBookings: EligibleBookingForReview[];
  }> {
    const res = await this.request<
      | {
          items?: (Partial<CourtReviewItem> & { id: string; createdAt: string })[];
          reviews?: (Partial<CourtReviewItem> & { id: string; createdAt: string })[];
          eligibleBookings?: EligibleBookingForReview[];
        }
      | (Partial<CourtReviewItem> & { id: string; createdAt: string })[]
    >(`/listings/${encodeURIComponent(groupId)}/reviews`);
    if (Array.isArray(res)) {
      return { items: res.map(normalizeReviewItem), eligibleBookings: [] };
    }
    const rawItems = res.items || res.reviews || [];
    return {
      items: rawItems.map(normalizeReviewItem),
      eligibleBookings: res.eligibleBookings || [],
    };
  }

  getReviewableBookings(): Promise<EligibleBookingForReview[]> {
    return this.request('/users/me/reviewable-bookings');
  }

  async submitCourtReview(
    groupId: string,
    payload: {
      reservationId: string;
      overallRating: number;
      surfaceRating?: number;
      lightingRating?: number;
      serviceRating?: number;
      quickTags?: string[];
      commentText?: string;
      anonymous?: boolean;
    }
  ): Promise<CourtReviewItem> {
    const created = await this.request<Partial<CourtReviewItem> & { id: string; createdAt: string }>(
      `/listings/${encodeURIComponent(groupId)}/reviews`,
      { body: payload }
    );
    return normalizeReviewItem(created);
  }

  toggleReviewHelpful(reviewId: string): Promise<{ reviewId: string; helpful: boolean; helpfulCount: number }> {
    return this.request(`/reviews/${encodeURIComponent(reviewId)}/helpful`, { body: {} });
  }

  async listLessorReviews(tenantId: string): Promise<CourtReviewItem[]> {
    const rows = await this.request<(Partial<CourtReviewItem> & { id: string; createdAt: string })[]>(
      `/lessor/reviews?tenantId=${encodeURIComponent(tenantId)}`
    );
    return (rows || []).map(normalizeReviewItem);
  }

  async replyToCourtReview(
    reviewId: string,
    replyText: string,
    tenantId: string
  ): Promise<CourtReviewItem> {
    const updated = await this.request<Partial<CourtReviewItem> & { id: string; createdAt: string }>(
      `/lessor/reviews/${encodeURIComponent(reviewId)}/reply?tenantId=${encodeURIComponent(tenantId)}`,
      { body: { replyText } }
    );
    return normalizeReviewItem(updated);
  }

  // ==================== CUSTOMER BOOKING & PAYMENTS ====================
  holdCourtSlot(payload: {
    groupId: string;
    slotStart: string;
    durationSlots?: number;
    userId: string;
    priceLockToken: string;
    idempotencyKey: string;
    unitId?: string;
  }): Promise<HoldSlotResult> {
    return this.request('/bookings/hold', {
      body: { ...payload, durationSlots: Math.max(1, payload.durationSlots ?? 1) },
    });
  }

  getCheckoutContactProfile(): Promise<CheckoutContactProfile> {
    return this.request('/account/checkout-contact');
  }

  async getCheckoutContactVerification(reservationId: string): Promise<VerifiedCheckoutContact | null> {
    const res = await this.request<{ verification: VerifiedCheckoutContact | null }>(
      `/bookings/${encodeURIComponent(reservationId)}/contact-verification`
    );
    return res?.verification ?? null;
  }

  requestCheckoutContactOtp(
    reservationId: string,
    channel: 'EMAIL' | 'PHONE',
    targetValue: string,
    phoneCountry = 'VN',
    deliveryChannel: 'sms' | 'zalo' = 'sms'
  ): Promise<AccountVerificationChallenge> {
    return this.request(
      `/bookings/${encodeURIComponent(reservationId)}/contact-verification/request`,
      { body: { channel, targetValue: targetValue.trim(), phoneCountry, deliveryChannel }, timeoutMs: 50_000 }
    );
  }

  verifyCheckoutContactOtp(
    reservationId: string,
    challengeId: string,
    otpCode: string
  ): Promise<VerifiedCheckoutContact> {
    return this.request(
      `/bookings/${encodeURIComponent(reservationId)}/contact-verification/verify`,
      { body: { challengeId, otpCode: otpCode.trim() } }
    );
  }

  getCheckoutProviders(groupId: string): Promise<CheckoutProvider[]> {
    return this.request(`/payments/providers?groupId=${encodeURIComponent(groupId)}`);
  }

  createPayOsPayment(payload: {
    reservationId: string;
    amount: number;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    needVatInvoice?: boolean;
    vatCompanyName?: string;
    vatTaxCode?: string;
    bookingNote?: string;
  }): Promise<BookingPaymentStatus> {
    return this.request('/payments/payos/create', { body: payload });
  }

  confirmPayAtVenue(reservationId: string, contact?: {
    customerName: string;
    customerPhone: string;
    customerEmail: string;
    needVatInvoice?: boolean;
    vatCompanyName?: string;
    vatTaxCode?: string;
    bookingNote?: string;
  }): Promise<void> {
    return this.request(`/bookings/${encodeURIComponent(reservationId)}/confirm-at-venue`, { body: contact ?? {} });
  }

  getBookingPaymentStatus(reservationId: string): Promise<BookingPaymentStatus> {
    return this.request(`/bookings/${encodeURIComponent(reservationId)}/payment-status`);
  }

  createPayOsBalance(reservationId: string): Promise<BookingPaymentStatus> {
    return this.request(`/payments/balance/${encodeURIComponent(reservationId)}/payos`, {
      body: {},
    });
  }

  openSettlementDispute(reservationId: string, reason: string): Promise<void> {
    return this.request(`/bookings/${encodeURIComponent(reservationId)}/settlement-dispute`, {
      body: { reason: reason.trim() },
    });
  }

  cancelBooking(reservationId: string, reason?: string): Promise<CancelBookingResult> {
    return this.request(`/bookings/${encodeURIComponent(reservationId)}/cancel`, {
      body: { reason: reason || 'USER_CANCELLED_MOBILE' },
    });
  }

  resendQrEmail(
    reservationId: string,
    recipientEmail: string
  ): Promise<{ sentOverSmtp: boolean; detailMessage: string }> {
    return this.request(`/bookings/${encodeURIComponent(reservationId)}/resend-qr-email`, {
      body: { recipientEmail },
    });
  }

  getMySchedule(weekStart?: string): Promise<CustomerSchedule> {
    const query = weekStart ? `?${new URLSearchParams({ weekStart })}` : '';
    return this.request(`/bookings/my-schedule${query}`);
  }

  getMyTickets(page = 0, size = 30, reservationId?: string): Promise<MyTicketRecord[]> {
    const q = new URLSearchParams({ page: String(page), size: String(size) });
    if (reservationId) q.set('reservationId', reservationId);
    return this.request(`/bookings/my-tickets?${q}`);
  }

  getPaymentHistory(page = 0, size = 30): Promise<MyTicketRecord[]> {
    const q = new URLSearchParams({ page: String(page), size: String(size) }).toString();
    return this.request(`/payments/history?${q}`);
  }

  // ==================== ACCOUNT CENTER ====================
  getPublicUserProfile(userId: string): Promise<PublicUserProfile> {
    return this.request(`/community/profiles/${encodeURIComponent(userId)}`);
  }
  getPersonalUserProfile(): Promise<PersonalUserProfile> {
    return this.request('/account/social-profile');
  }
  updateSocialProfile(value: UpdateSocialProfile): Promise<PersonalUserProfile> {
    return this.request('/account/social-profile', { method: 'PATCH', body: value });
  }
  getUserProfilePosts(userId: string, cursor?: string | null): Promise<ProfilePostsPage> {
    const query = new URLSearchParams({ limit: '15' }); if (cursor) query.set('cursor', cursor);
    return this.request(`/community/profiles/${encodeURIComponent(userId)}/posts?${query}`);
  }
  async uploadUserProfilePhoto(kind: ProfileMediaKind, file: { uri: string; name: string; type: string }): Promise<PersonalUserProfile> {
    const form = new FormData(); form.append('file', file as unknown as Blob);
    const headers = this.headers(); delete headers['Content-Type'];
    const controller = new AbortController(); const timer = setTimeout(() => controller.abort(), 30000);
    let response: Response;
    try {
      response = await fetch(`${API_BASE_URL}/account/social-profile/media/${kind}`, { method: 'POST', headers, body: form, signal: controller.signal });
    } catch { throw new MobileApiError(i18n.t('socialProfile:errors.mediaFailed'), 0); }
    finally { clearTimeout(timer); }
    if (!response.ok) { if (response.status === 401) this.unauthorizedHandler?.(); throw await parseMobileApiError(response); }
    return response.json();
  }
  removeUserProfilePhoto(kind: ProfileMediaKind): Promise<PersonalUserProfile> {
    return this.request(`/account/social-profile/media/${kind}`, { method: 'DELETE' });
  }

  getAccountProfile(): Promise<AccountProfile> {
    return this.request('/account/profile');
  }

  updateAccountProfile(payload: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string | null;
    currentPassword?: string;
  }): Promise<AccountProfile> {
    return this.request('/account/profile', { method: 'PATCH', body: payload });
  }

  getPhoneChannels(): Promise<{ enabled: boolean; channels: string[] }> {
    return this.request('/account/verification/phone-channels');
  }

  requestAccountVerification(
    channel: 'EMAIL' | 'PHONE',
    targetValue?: string,
    deliveryChannel?: 'sms' | 'zalo'
  ): Promise<AccountVerificationChallenge> {
    return this.request('/account/verification/request', {
      body: { channel, targetValue: targetValue?.trim() || undefined, ...(channel === 'PHONE' ? { deliveryChannel: deliveryChannel ?? 'sms' } : {}) },
      timeoutMs: channel === 'PHONE' ? 50_000 : 12_000,
    });
  }

  verifyAccountOtp(challengeId: string, otpCode: string): Promise<AccountProfile> {
    return this.request('/account/verification/verify', {
      body: { challengeId, otpCode: otpCode.trim() },
    });
  }

  updateAccountSettings(payload: {
    emailTicketEnabled: boolean;
    emailReceiptEnabled: boolean;
    inAppNotificationsEnabled: boolean;
    defaultCheckinNote?: string | null;
  }): Promise<AccountProfile> {
    return this.request('/account/settings', { method: 'PATCH', body: payload });
  }

  async changeAccountPassword(payload: {
    currentPassword: string;
    newPassword: string;
    revokeOtherSessions: boolean;
  }): Promise<{ changed: boolean; accessToken?: string | null; message: string }> {
    const res = await this.request<{ changed: boolean; accessToken?: string | null; message: string }>(
      '/account/change-password',
      { body: payload }
    );
    if (res.accessToken) {
      this.setAccessToken(res.accessToken);
    }
    return res;
  }

  getAccountNotifications(unreadOnly = false, page = 0, size = 30): Promise<AccountNotificationFeed> {
    const q = new URLSearchParams({
      unreadOnly: String(unreadOnly),
      page: String(page),
      size: String(size),
    }).toString();
    return this.request(`/account/notifications?${q}`);
  }

  markNotificationRead(id: string): Promise<AccountNotificationItem> {
    return this.request(`/account/notifications/${encodeURIComponent(id)}/read`, {
      method: 'PATCH',
      body: {},
    });
  }

  markAllNotificationsRead(): Promise<{ unreadCount: number }> {
    return this.request('/account/notifications/read-all', { body: {} });
  }

  listMyIdentityKyc(): Promise<PersonalIdentityKycItem[]> {
    return this.request('/users/me/identity-kyc');
  }

  submitPersonalIdentityKyc(payload: {
    fullName: string;
    cccdNumber: string;
    dateOfBirth?: string | null;
    gender?: string;
    permanentAddress?: string;
    verificationNote?: string;
  }): Promise<PersonalIdentityKycItem> {
    return this.request('/users/me/identity-kyc', { body: payload });
  }

  // ==================== REALTIME CHAT ====================
  listConversations(tenantId?: string): Promise<VenueConversation[]> {
    return this.request(
      tenantId ? `/conversations?tenantId=${encodeURIComponent(tenantId)}` : '/conversations'
    );
  }

  listConversationSummaries(tenantId?: string): Promise<VenueConversationSummary[]> {
    return this.request(
      tenantId
        ? `/conversations/summaries?tenantId=${encodeURIComponent(tenantId)}`
        : '/conversations/summaries'
    );
  }

  openConversation(tenantId: string): Promise<VenueConversation> {
    return this.request('/conversations', { body: { tenantId } });
  }

  listMessages(conversationId: string): Promise<VenueMessage[]> {
    return this.request(`/conversations/${encodeURIComponent(conversationId)}/messages`);
  }

  sendMessage(conversationId: string, body: string): Promise<VenueMessage> {
    return this.request(`/conversations/${encodeURIComponent(conversationId)}/messages`, {
      body: { body },
    });
  }

  // ==================== LESSOR (MANAGER) ====================
  async getManagedListings(tenantId: string): Promise<PublishedListing[]> {
    const rows = await this.request<PublishedListing[]>(
      `/inventory/groups?tenantId=${encodeURIComponent(tenantId)}`
    );
    return rows.map(enrichListing);
  }

  async createManagedGroup(payload: {
    tenantId: string;
    code: string;
    name: string;
    sportCode: string;
    totalUnits: number;
    basePrice: number;
    minPrice: number;
    maxPrice: number;
    depositPercent: number;
    slotMinutes: number;
    checkinMode: 'QR_STAFF' | 'PIN_COUNTER' | 'QR_AND_PIN' | 'MANUAL';
    balancePaymentMode?: BalancePaymentMode;
  }): Promise<{ id: string }> {
    let cancellationPolicyId: string | undefined;
    if (payload.depositPercent > 0) {
      try {
        const policies = await this.request<{ id: string; status: string }[]>(
          `/cancellation-policies?tenantId=${encodeURIComponent(payload.tenantId)}`
        );
        cancellationPolicyId = policies.find((p) => p.status === 'ACTIVE')?.id;
      } catch {
        // optional if tenant has default policy
      }
    }
    return this.request('/inventory/groups', {
      body: {
        ...payload,
        cancellationPolicyId,
        balancePaymentMode: payload.balancePaymentMode ?? 'AT_VENUE',
      },
    });
  }

  getResourceGroup(groupId: string): Promise<ResourceGroupDetail> {
    return this.request(`/inventory/groups/${encodeURIComponent(groupId)}`);
  }

  updateGroupSettings(groupId: string, patch: object): Promise<void> {
    return this.request(`/inventory/groups/${encodeURIComponent(groupId)}/settings`, {
      method: 'PATCH',
      body: patch,
    });
  }

  publishGroup(groupId: string, publish: boolean): Promise<void> {
    return this.request(
      `/inventory/groups/${encodeURIComponent(groupId)}/${publish ? 'publish' : 'unpublish'}`,
      { body: {} }
    );
  }

  getGroupUnits(groupId: string): Promise<PhysicalCourtUnit[]> {
    return this.request(`/inventory/groups/${encodeURIComponent(groupId)}/units`);
  }

  addGroupUnits(
    groupId: string,
    payload: { count?: number; prefix?: string; unitNumbers?: string[] }
  ): Promise<PhysicalCourtUnit[]> {
    return this.request(`/inventory/groups/${encodeURIComponent(groupId)}/units`, {
      body: payload,
    });
  }

  updateGroupUnit(
    unitId: string,
    patch: { unitNumber?: string; status?: 'ACTIVE' | 'MAINTENANCE' | 'RETIRED' }
  ): Promise<PhysicalCourtUnit> {
    return this.request(`/inventory/units/${encodeURIComponent(unitId)}`, {
      method: 'PATCH',
      body: patch,
    });
  }

  createBusinessSlot(groupId: string, slotStart: string, slotEnd: string): Promise<void> {
    return this.request('/inventory/slots', { body: { groupId, slotStart, slotEnd } });
  }

  getFloorPlan(
    tenantId: string,
    groupId: string
  ): Promise<{ layout: CourtFloorLayout | null; units: { id: string; unitNumber: string }[] }> {
    return this.request(
      `/inventory/groups/${encodeURIComponent(groupId)}/floor-plan?tenantId=${encodeURIComponent(tenantId)}`
    );
  }

  saveFloorPlan(
    tenantId: string,
    groupId: string,
    draft: CourtFloorDraft
  ): Promise<CourtFloorLayout> {
    return this.request(
      `/inventory/groups/${encodeURIComponent(groupId)}/floor-plan?tenantId=${encodeURIComponent(tenantId)}`,
      { method: 'PUT', body: draft }
    );
  }

  fetchLessorAnalytics(days: number, tenantId: string): Promise<AnalyticsDashboardData> {
    const q = new URLSearchParams({ days: String(days), tenantId }).toString();
    return this.request(`/analytics/lessor?${q}`);
  }

  getTenantEscrowWallet(tenantId: string): Promise<PartnerEscrowWallet> {
    return this.request(`/tenants/${encodeURIComponent(tenantId)}/escrow-wallet`);
  }

  submitTenantPayoutRequest(
    tenantId: string,
    payload: { amount: number; note?: string }
  ): Promise<{ requestCode: string; status: string }> {
    return this.request(`/tenants/${encodeURIComponent(tenantId)}/payout-requests`, {
      body: payload,
    });
  }

  requestCommissionDebtQr(tenantId: string): Promise<CommissionDebtQrResult> {
    return this.request(`/tenants/${encodeURIComponent(tenantId)}/commission-debt/qr`, {
      body: {},
    });
  }

  submitTenantBankKycRequest(
    tenantId: string,
    payload: {
      bankCode: string;
      bankName?: string;
      bankAccountNumber: string;
      bankAccountHolder: string;
      representativeCccd: string;
      representativeName: string;
      taxCode?: string;
      proofNote?: string;
    }
  ): Promise<TenantBankKycRequestItem> {
    return this.request(`/tenants/${encodeURIComponent(tenantId)}/bank-kyc-request`, {
      body: payload,
    });
  }

  toggleTenantDirectTransfer(
    tenantId: string,
    enabled: boolean
  ): Promise<{ tenantId: string; directTransferEnabled: boolean; bankVerified: boolean }> {
    return this.request(`/tenants/${encodeURIComponent(tenantId)}/direct-transfer`, {
      method: 'PATCH',
      body: { enabled },
    });
  }

  getVenueStaff(
    tenantId: string
  ): Promise<{ id: string; username: string; email: string; firstName: string; lastName: string; status: string }[]> {
    return this.request(`/tenants/${encodeURIComponent(tenantId)}/staff`);
  }

  createVenueStaff(
    tenantId: string,
    payload: { username: string; password: string; email: string; firstName: string; lastName: string; phone?: string }
  ): Promise<unknown> {
    return this.request(`/tenants/${encodeURIComponent(tenantId)}/staff`, { body: payload });
  }

  updateVenueSettings(tenantId: string, patch: { isStaffChatEnabled?: boolean }): Promise<void> {
    return this.request(`/tenants/${encodeURIComponent(tenantId)}/settings`, {
      method: 'PATCH',
      body: patch,
    });
  }

  runSimulation(payload: {
    totalCustomers: number;
    simulationDays: number;
    courtsCount: number;
    basePrice: number;
    minPrice: number;
    maxPrice: number;
  }): Promise<SimulationResult> {
    return this.request('/simulations/run', { body: payload });
  }

  // ==================== STAFF & OPS CHECK-IN ====================
  getVenueOperationsDashboard(tenantId: string): Promise<VenueOperationsSnapshot> {
    return this.request(`/checkins/dashboard?tenantId=${encodeURIComponent(tenantId)}`);
  }

  getVenueCourtStatus(tenantId: string): Promise<VenueCourtSnapshot> {
    return this.request(`/checkins/court-status?tenantId=${encodeURIComponent(tenantId)}`);
  }

  async getVenueOrders(tenantId: string): Promise<LessorBookingOrder[]> {
    const pageSize = 100;
    const allRows = new Map<string, LessorBookingOrder>();
    for (let page = 0; page < 20; page += 1) {
      const q = new URLSearchParams({
        tenantId,
        page: String(page),
        size: String(pageSize),
      }).toString();
      const rows = await this.request<LessorBookingOrder[]>(`/checkins/orders?${q}`);
      const prevSize = allRows.size;
      for (const order of rows || []) {
        allRows.set(order.reservationId, order);
      }
      if (!rows || rows.length < pageSize || allRows.size === prevSize) break;
    }
    return [...allRows.values()];
  }

  getCheckInHistory(tenantId: string, method?: string, limit = 40): Promise<CheckInHistoryItem[]> {
    const params = new URLSearchParams({ tenantId, limit: String(limit) });
    if (method && method !== 'ALL') params.set('method', method);
    return this.request(`/checkins/history?${params.toString()}`);
  }

  inspectQrTicket(qrToken: string): Promise<QrInspectResult> {
    return this.request('/checkins/inspect', { body: { qrToken: qrToken.trim() } });
  }

  scanQrCheckIn(qrToken: string, phoneLast4?: string, counterAmount?: number): Promise<CheckInResult> {
    return this.request('/checkins/scan', {
      body: { qrToken: qrToken.trim(), counterAmount, phoneLast4: phoneLast4?.trim() || undefined },
    });
  }

  verifyPinCheckIn(
    reservationId: string,
    pinCode: string,
    phoneLast4?: string,
    counterAmount?: number
  ): Promise<CheckInResult> {
    return this.request('/checkins/verify-pin', {
      body: {
        reservationId,
        pinCode: pinCode.trim(),
        counterAmount,
        phoneLast4: phoneLast4?.trim() || undefined,
      },
    });
  }

  manualCheckIn(reservationId: string, counterAmount: number): Promise<CheckInResult> {
    return this.request(`/checkins/${encodeURIComponent(reservationId)}/manual?counterAmount=${counterAmount}`, { body: {} });
  }

  markNoShow(reservationId: string): Promise<{ reservationId: string; status: string }> {
    return this.request(`/checkins/${encodeURIComponent(reservationId)}/no-show`, { body: {} });
  }

  // ==================== ACCOUNTANT ====================
  getReconciliation(tenantId?: string): Promise<ReconciliationSummary> {
    const qs = tenantId && tenantId !== 'ALL' ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
    return this.request(`/finance/reconciliation${qs}`);
  }

  fetchPlatformRevenueReport(params?: { tenantId?: string }): Promise<PlatformRevenueReport> {
    const qs = params?.tenantId ? `?tenantId=${encodeURIComponent(params.tenantId)}` : '';
    return this.request(`/finance/revenue-report${qs}`);
  }

  fetchCommissionAudit(params?: {
    tenantId?: string;
    from?: string;
    to?: string;
    page?: number;
    size?: number;
  }): Promise<CommissionAuditResponse> {
    const qs = new URLSearchParams();
    if (params?.tenantId) qs.set('tenantId', params.tenantId);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    if (typeof params?.page === 'number') qs.set('page', String(params.page));
    if (typeof params?.size === 'number') qs.set('size', String(params.size));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request(`/finance/commission-audit${suffix}`);
  }

  recordPartnerPayout(payload: {
    tenantId: string;
    amount: number;
    bankTransferRef: string;
    requestId?: string;
    settlementPeriodLabel?: string;
    note?: string;
  }): Promise<{ journalId: string; disbursedAmount: number; remainingPayableAfter: number }> {
    return this.request('/finance/settlements/payout', { body: payload });
  }

  rejectPayoutRequest(requestId: string, note: string): Promise<void> {
    return this.request(`/finance/payout-requests/${encodeURIComponent(requestId)}/reject`, {
      body: { note: note.trim() },
    });
  }

  listPendingSettlementDisputes(): Promise<PendingSettlementDispute[]> {
    return this.request('/finance/settlement-disputes');
  }

  releaseSettlementDispute(reservationId: string, reason: string): Promise<void> {
    return this.request(
      `/finance/settlement-disputes/${encodeURIComponent(reservationId)}/release`,
      { body: { reason: reason.trim() } }
    );
  }

  issueVatInvoice(
    bookingId: string,
    payload: { invoiceNumber: string; companyName?: string; taxCode?: string; note?: string }
  ): Promise<{ bookingId: string; invoiceNumber: string }> {
    return this.request(`/finance/vat-invoices/${encodeURIComponent(bookingId)}/issue`, {
      body: payload,
    });
  }

  getPayOsReviewQueue(): Promise<PayOsReviewItem[]> {
    return this.request('/payments/payos/review');
  }

  closePayOsReview(id: string, note: string): Promise<void> {
    return this.request(`/payments/payos/review/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { note },
    });
  }

  fetchCommissionRules(): Promise<AdminCommissionRule[]> {
    return this.request('/admin/commission-rules');
  }

  createCommissionRule(payload: {
    tenantId?: string | null;
    ratePercent: number;
    commissionBasis: 'LOCKED_PRICE' | 'COLLECTED_DEPOSIT';
    appliesToForfeit: boolean;
    effectiveFrom: string;
    effectiveTo: string;
  }): Promise<void> {
    return this.request('/finance/commission-rules', { body: payload });
  }

  fetchLedgerEntries(tenantId?: string, limit = 60): Promise<AdminLedgerEntry[]> {
    const q = new URLSearchParams({ limit: String(limit) });
    if (tenantId) q.set('tenantId', tenantId);
    return this.request(`/admin/ledger-entries?${q.toString()}`);
  }

  // ==================== ADMIN ====================
  fetchPlatformAnalytics(days = 14): Promise<AnalyticsDashboardData> {
    return this.request(`/analytics/platform?days=${days}`);
  }

  triggerReindex(): Promise<{ indexedBookings: number; indexedCourts: number; message: string }> {
    return this.request('/analytics/reindex', { body: {} });
  }

  fetchAdminTenants(): Promise<AdminTenantOverview[]> {
    return this.request('/admin/tenants');
  }

  updateAdminTenantStatus(tenantId: string, status: 'ACTIVE' | 'SUSPEND'): Promise<AdminTenantOverview> {
    return this.request(`/admin/tenants/${encodeURIComponent(tenantId)}/status`, {
      method: 'PATCH',
      body: { status },
    });
  }

  async fetchAdminUsers(q?: string, status?: string): Promise<AdminUserAccount[]> {
    const params = new URLSearchParams();
    if (q?.trim()) params.set('q', q.trim());
    if (status && status !== 'ALL') params.set('status', status);
    const pageSize = 100;
    params.set('size', String(pageSize));
    const accounts = new Map<string, AdminUserAccount>();
    for (let page = 0; ; page += 1) {
      params.set('page', String(page));
      const rows = await this.request<AdminUserAccount[]>(`/admin/users?${params}`);
      const before = accounts.size;
      for (const account of rows) accounts.set(account.id, account);
      if (rows.length < pageSize) return [...accounts.values()];
      if (accounts.size === before) throw new Error('Unable to load the complete account directory. Please reload.');
    }
  }

  createAdminUser(payload: {
    username: string;
    email: string;
    password: string;
    firstName: string;
    lastName: string;
    phone?: string;
    roleCode: RoleCode;
    tenantId?: string | null;
  }): Promise<{ username: string }> {
    return this.request('/admin/users', { body: payload });
  }

  updateAdminUserStatus(userId: string, status: 'ACTIVE' | 'INACTIVE'): Promise<void> {
    return this.request(`/admin/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
      body: { status },
    });
  }

  assignAdminUserRole(userId: string, roleCode: RoleCode, tenantId?: string | null): Promise<void> {
    return this.request(`/admin/users/${encodeURIComponent(userId)}/roles`, {
      body: { roleCode, tenantId: tenantId || null },
    });
  }

  fetchAdminRbacMatrix(): Promise<AdminRbacMatrix> {
    return this.request('/admin/rbac-matrix');
  }

  listLessorApplications(): Promise<LessorApplicationRecord[]> {
    return this.request('/internal/lessor-applications');
  }

  reviewLessorApplication(
    applicationId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNote: string
  ): Promise<LessorApplicationRecord> {
    return this.request(`/internal/lessor-applications/${encodeURIComponent(applicationId)}/review`, {
      body: { decision, reviewNote },
    });
  }

  createSportType(code: string, name: string): Promise<SportTypeItem> {
    return this.request('/sport-types', { body: { code, name } });
  }

  fetchAdminAuditLogs(action?: string, tenantId?: string, limit = 60): Promise<AdminAuditLogEntry[]> {
    const q = new URLSearchParams({ limit: String(limit) });
    if (action && action !== 'ALL') q.set('action', action);
    if (tenantId) q.set('tenantId', tenantId);
    return this.request(`/admin/audit-logs?${q.toString()}`);
  }

  // ==================== MODERATOR & TRUST/SAFETY ====================
  getModerationOverview(): Promise<ModerationDashboardOverview> {
    return this.request('/moderation/overview');
  }

  getModerationKycOverview(): Promise<ModerationKycOverview> {
    return this.request('/moderation/kyc-overview');
  }

  decideModerationPost(
    postId: string,
    action: 'APPROVE' | 'REJECT' | 'HIDE',
    note?: string
  ): Promise<CommunityPostItem> {
    return this.request(`/moderation/posts/${encodeURIComponent(postId)}/decision`, {
      body: { action, note },
    });
  }

  resolveModerationReport(
    reportId: string,
    action: 'ACTION' | 'DISMISS',
    note?: string
  ): Promise<{ reportId: string; status: string }> {
    return this.request(`/moderation/reports/${encodeURIComponent(reportId)}/resolve`, {
      body: { action, note },
    });
  }

  decideModerationBankKyc(
    requestId: string,
    action: 'APPROVE' | 'REJECT',
    note?: string
  ): Promise<TenantBankKycRequestItem> {
    return this.request(`/moderation/bank-kyc/${encodeURIComponent(requestId)}/decision`, {
      body: { action, note },
    });
  }

  decideModerationIdentityKyc(
    submissionId: string,
    action: 'VERIFIED' | 'REJECTED',
    note?: string
  ): Promise<PersonalIdentityKycItem> {
    return this.request(`/moderation/identity-kyc/${encodeURIComponent(submissionId)}/decision`, {
      body: { action, note },
    });
  }
}

export const mobileApiClient = new MobileApiClient();
