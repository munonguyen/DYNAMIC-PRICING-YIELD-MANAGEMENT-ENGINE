import { registrationPayload, registerPendingAccount, type RegistrationInput } from './authentication';
import type { TurnstileConfig } from '@shared/types/authSecurity';
import { getTurnstileCopy } from '@shared/i18n/turnstile';
import type { CourtPlayProfile, CourtFormatOption, CourtDiscoveryFilters } from '@shared/types/marketplace';
import type { PublicUserProfile, PersonalUserProfile, UpdateSocialProfile, ProfileMediaKind, ProfilePostsPage } from '@shared/types/socialProfile';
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
  AdminVenueGroup,
  AnalyticsDashboardData,
  AuthSession,
  BookingContactDetails,
  CheckoutContactProfile,
  VerifiedCheckoutContact,
  CancelBookingResult,
  ChangePasswordResult,
  CheckInResult,
  CommissionAuditResponse,
  CourtMediaItem,
  CourtFloorDraft,
  CourtFloorEditorData,
  CourtFloorLayout,
  CourtRatingSummaries,
  CourtRatingSummary,
  CourtReviewFeedResponse,
  CourtReviewItem,
  EligibleBookingForReview,
  NewsArticleItem,
  PublicRankings,
  PublishNewsArticle,
  RankingPeriod,
  SubmitCourtReviewPayload,
  CommunityCommentItem,
  CommunityFeedResponse,
  CommunityPostItem,
  CreateCommunityPostPayload,
  ModerationDashboardOverview,
  ModerationKycOverview,
  PersonalIdentityKycItem,
  TenantBankKycRequestItem,
  ToxicKeywordRuleItem,
  UserCommunitySafety,
  PhysicalCourtUnit,
  UnitRetirementResult,
  BookingCourtAvailability,
  CourtSearchResponseData,
  CustomerSchedule,
  HoldSlotResult,
  LessorApplicationPayload,
  LessorApplicationReceipt,
  LessorApplicationRecord,
  LessorBookingOrder,
  MyTicketRecord,
  OtpChallengeResult,
  PriceQuote,
  ProvisionedAccountHint,
  PublishedListing,
  QrCodeTicket,
  ReconciliationSummary,
  ReindexResultData,
  ResourceGroupDetail,
  RoleCode,
  SimulationResult,
  SlotListingQuote,
  SportTypeItem,
  VenueCourtSnapshot,
  VenueFloorEditorData,
  VenueFloorSave,
  VenueMasterFloor,
  VenueOperationsSnapshot,
  VenueProviderInfo,
} from '@shared/types/marketplace';
import i18n, { getCurrentLanguage } from '@shared/i18n';
import {
  ApiRequestError,
  parseApiError,
} from '@shared/utils/systemMessages';

const venueBookingDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
});
const venueBookingHour = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hourCycle: 'h23',
});

export function applyGalleryMediaToListing(
  listing: PublishedListing,
  mediaItems: CourtMediaItem[]
): PublishedListing {
  if (!mediaItems || mediaItems.length === 0) {
    return listing;
  }
  const sorted = [...mediaItems].sort((a, b) => Number(b.isCover) - Number(a.isCover));
  const urls = sorted.map((m) => m.url);
  const captions = sorted.map(
    (m) => m.caption || i18n.t('sharedExtra.api.defaultMediaCaption')
  );
  return {
    ...listing,
    imageUrl: urls[0],
    galleryImages: urls,
    galleryCaptions: captions,
    galleryMedia: sorted,
  };
}

function buildBaselineMediaItems(listing: PublishedListing): CourtMediaItem[] {
  if (listing.galleryMedia && listing.galleryMedia.length > 0) {
    return listing.galleryMedia;
  }
  const imgs =
    listing.galleryImages && listing.galleryImages.length > 0
      ? listing.galleryImages
      : listing.imageUrl
        ? [listing.imageUrl]
        : [];
  return imgs.map((url, idx) => ({
    mediaId: `static-${listing.groupId}-${idx}`,
    groupId: listing.groupId,
    url,
    caption:
      listing.galleryCaptions?.[idx] ||
      i18n.t('sharedExtra.api.baselineMediaCaption'),
    sourceType: 'STATIC_ASSET',
    isCover: idx === 0,
    displayOrder: idx,
  }));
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
  const h = new Date(slot.slotStart).getHours();
  const timePeriod: SlotListingQuote['timePeriod'] =
    h < 12 ? 'MORNING' : h < 17 ? 'AFTERNOON' : 'EVENING';
  return { ...slot, occupancyPct: occ, demandTag, timePeriod };
}

function enrichListingVisuals(listing: PublishedListing, index: number): PublishedListing {
  const sportImageMap: Record<string, string> = {
    PICKLEBALL: '/images/real-pickleball-outdoor.jpg',
    FOOTBALL: '/images/real-football-turf.jpg',
    BADMINTON: '/images/real-badminton-indoor.jpg',
    TENNIS: '/images/sport-tennis-sunny.jpg',
    BASKETBALL: '/images/real-basketball-indoor.jpg',
  };
  const fallbackImages = [
    '/images/real-pickleball-outdoor.jpg',
    '/images/real-football-turf.jpg',
    '/images/real-badminton-indoor.jpg',
    '/images/sport-tennis-sunny.jpg',
    '/images/real-basketball-indoor.jpg',
  ];
  const slots: SlotListingQuote[] =
    listing.upcomingSlots && listing.upcomingSlots.length > 0
      ? listing.upcomingSlots.map(enrichSlotQuoteItem)
      : [];

  const backendMedia = listing.galleryMedia && listing.galleryMedia.length > 0 ? listing.galleryMedia : null;
  const coverFromMedia = backendMedia?.find((m) => m.isCover)?.url ?? backendMedia?.[0]?.url;

  const mainImg =
    coverFromMedia ||
    listing.imageUrl ||
    sportImageMap[listing.sportCode] ||
    fallbackImages[index % fallbackImages.length];

  const baseEnriched: PublishedListing = {
    ...listing,
    city: listing.city || '',
    district: listing.district || '',
    imageUrl: mainImg,
    galleryImages:
      backendMedia
        ? backendMedia.map((m) => m.url)
        : listing.galleryImages && listing.galleryImages.length > 0
          ? listing.galleryImages
          : [mainImg],
    galleryCaptions:
      backendMedia
        ? backendMedia.map((m) => m.caption || i18n.t('sharedExtra.api.uploadedMediaCaption'))
        : listing.galleryCaptions,
    galleryMedia: backendMedia ?? undefined,
    provider: listing.provider ?? {
      providerId: listing.tenantId, providerName: listing.venueName, badge: '', city: listing.city || '',
      district: listing.district || '', verified: false, yearsPartner: 0, responseRatePct: 0,
      responseTimeLabel: i18n.t('sharedExtra.api.noDataYet'), totalManagedCourts: 0, commissionRatePct: 0, platformGuarantee: '',
    },
    architecturalBadge:
      listing.architecturalBadge ||
      (listing.checkinMode === 'QR_STAFF'
        ? i18n.t('sharedExtra.api.qrCheckinBadge')
        : i18n.t('sharedExtra.api.selfCheckinBadge')),
    rating: listing.avgRating ?? listing.rating ?? 0,
    reviewCount: listing.reviewCount ?? 0,
    upcomingSlots: slots,
  };
  return applyGalleryMediaToListing(baseEnriched, buildBaselineMediaItems(baseEnriched));
}

export interface VenueStaffAccount {
  id: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  status: string;
}

export interface VenueConversation {
  id: string;
  tenantId: string;
  userId: string;
}

export interface VenueConversationSummary {
  id: string;
  tenantId: string;
  venueName: string;
  userId: string;
  customerName: string;
  customerPhoneLast4?: string;
  bookingId?: string | null;
  status: string;
  lastMessageAt?: string | null;
  lastMessageBody?: string | null;
  lastSenderRole?: string | null;
  unreadCount: number;
}

export interface VenueMessage {
  id: { id: string; createdAt: string };
  conversationId?: string;
  senderUserId: string;
  senderRole: string;
  body: string;
}

class MarketplaceApiClient {
  private accessToken: string | null = null;
  private unauthorizedHandler: (() => void) | null = null;
  public backendConnected = false;

  setAccessToken(token: string | null) {
    this.accessToken = token;
  }

  getAccessToken(): string | null {
    return this.accessToken;
  }

  setUnauthorizedHandler(handler: (() => void) | null) {
    this.unauthorizedHandler = handler;
  }

  private notifyIfSessionExpired(status: number, path: string) {
    if (status === 401 && this.accessToken && !path.startsWith('/auth/') && !path.includes('/auth/')) {
      this.unauthorizedHandler?.();
    }
  }

  private headers(extra?: Record<string, string>): HeadersInit {
    const base: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept-Language': getCurrentLanguage(),
      ...(extra || {}),
    };
    if (this.accessToken) {
      base.Authorization = `Bearer ${this.accessToken}`;
    }
    return base;
  }

  async checkBackendAndLoadCatalogue(): Promise<{ live: boolean; sports: SportTypeItem[]; listings: PublishedListing[] }> {
    try {
      const [sports, listings] = await Promise.all([
        this.checkoutRequest<SportTypeItem[]>('/sport-types'), this.checkoutRequest<PublishedListing[]>('/listings'),
      ]);
      this.backendConnected = true;
      const enriched = listings.map(enrichListingVisuals);
      const profiles = await this.getCourtPlayProfiles(enriched.map(l => l.groupId)).catch(() => []);
      const byGroup = new Map(profiles.map(profile => [profile.groupId, profile]));
      return { live: true, sports, listings: enriched.map(listing => ({ ...listing, playProfile: byGroup.get(listing.groupId) })) };
    } catch {
      this.backendConnected = false;
      return { live: false, sports: [], listings: [] };
    }
  }

  async getCourtPlayProfiles(groupIds: string[]): Promise<CourtPlayProfile[]> {
    const ids = Array.from(new Set(groupIds)).filter(id => /^[0-9a-f-]{36}$/i.test(id));
    const batches: string[][] = [];
    for (let i = 0; i < ids.length; i += 100) batches.push(ids.slice(i, i + 100));
    return (await Promise.all(batches.map(batch => this.checkoutRequest<CourtPlayProfile[]>(
      `/catalogue/court-play-profiles?groupIds=${batch.map(encodeURIComponent).join(',')}`
    )))).flat();
  }

  getCourtFormatCatalogue(): Promise<{ version: number; formats: CourtFormatOption[] }> {
    return this.checkoutRequest('/catalogue/court-formats');
  }

  getCourtPlayProfile(groupId: string): Promise<CourtPlayProfile> {
    return this.checkoutRequest(`/inventory/groups/${encodeURIComponent(groupId)}/play-profile`);
  }

  saveCourtPlayProfile(groupId: string, formatCodes: string[], expectedVersion: number): Promise<CourtPlayProfile> {
    return this.checkoutRequest(`/inventory/groups/${encodeURIComponent(groupId)}/play-profile`, { formatCodes, expectedVersion }, undefined, 'PUT');
  }

  async uploadCourtPhoto(groupId: string, file: File, caption: string, isCover: boolean):
    Promise<{ item: CourtMediaItem; persistedToBackend: boolean }> {
    const form = new FormData();
    form.append('file', file);
    if (caption.trim()) form.append('caption', caption.trim());
    form.append('isCover', String(isCover));
    const item = await this.uploadForm<CourtMediaItem>(`/listings/${groupId}/media`, form);
    return { item, persistedToBackend: true };
  }

  async setCoverCourtPhoto(groupId: string, mediaId: string): Promise<boolean> {
    await this.checkoutRequest(`/listings/${groupId}/media/${mediaId}/cover`, undefined, undefined, 'PATCH');
    return true;
  }

  async deleteCourtPhoto(groupId: string, mediaId: string): Promise<boolean> {
    await this.checkoutRequest(`/listings/${groupId}/media/${mediaId}`, undefined, undefined, 'DELETE');
    return true;
  }

  private async uploadForm<T>(path: string, form: FormData): Promise<T> {
    let res: Response;
    const uploadHeaders: Record<string, string> = {
      'Accept-Language': getCurrentLanguage(),
    };
    if (this.accessToken) {
      uploadHeaders.Authorization = `Bearer ${this.accessToken}`;
    }
    try {
      res = await fetch(`/api/v1${path}`, {
        method: 'POST',
        headers: uploadHeaders,
        body: form,
      });
    } catch {
      throw new ApiRequestError(i18n.t('notices.uploadNetworkError'), 0);
    }
    if (!res.ok) {
      this.notifyIfSessionExpired(res.status, path);
      throw await parseApiError(res);
    }
    return res.json();
  }

  getPublicRankings(period: RankingPeriod, signal?: AbortSignal): Promise<PublicRankings> {
    return this.checkoutRequest(`/rankings?${new URLSearchParams({ period })}`, undefined, signal);
  }

  getCourtRatingSummaries(signal?: AbortSignal): Promise<CourtRatingSummaries> {
    return this.getAllRatingSummaries(signal);
  }

  listNews(signal?: AbortSignal): Promise<NewsArticleItem[]> {
    return this.checkoutRequest('/news', undefined, signal);
  }

  getNewsArticle(slug: string, signal?: AbortSignal): Promise<NewsArticleItem> {
    return this.checkoutRequest(`/news/${encodeURIComponent(slug)}`, undefined, signal);
  }

  publishNewsArticle(draft: PublishNewsArticle): Promise<NewsArticleItem> {
    return this.checkoutRequest('/news', draft);
  }

  async getPriceQuote(
    listing: PublishedListing,
    slotStart: string,
    durationSlots = 1
  ): Promise<{ quote: PriceQuote; live: boolean }> {
    const params = new URLSearchParams({
      groupId: listing.groupId,
      slotStart,
      durationSlots: String(Math.max(1, durationSlots)),
    });
    const quote = await this.checkoutRequest<PriceQuote>(`/pricing/quote?${params}`);
    return { quote, live: true };
  }

  async holdCourtSlot(
    listing: PublishedListing,
    quote: PriceQuote,
    userId: string,
    unitId?: string,
  ): Promise<{ hold: HoldSlotResult; live: boolean; idempotencyKey: string }> {
    const idempotencyKey = `idem-${quote.tokenJti}`;
    const hold = await this.checkoutRequest<HoldSlotResult>('/bookings/hold', {
      groupId: listing.groupId,
      slotStart: quote.slotStart,
      durationSlots: quote.durationSlots ?? 1,
      userId,
      priceLockToken: quote.priceLockToken,
      idempotencyKey,
      unitId,
    });
    return { hold, live: true, idempotencyKey };
  }

  getBookingCourtAvailability(
    groupId: string,
    slotStart: string,
    signal: AbortSignal,
    durationSlots = 1
  ): Promise<BookingCourtAvailability> {
    const query = new URLSearchParams({
      slotStart,
      durationSlots: String(Math.max(1, durationSlots)),
    });
    return this.checkoutRequest(`/listings/${groupId}/court-availability?${query}`, undefined, signal);
  }

  async getGroupSlotsForDate(
    groupId: string,
    dateIso: string,
    durationSlots = 1,
    signal?: AbortSignal
  ): Promise<SlotListingQuote[]> {
    const query = new URLSearchParams({
      date: dateIso,
      durationSlots: String(Math.max(1, durationSlots)),
    });
    const list = await this.checkoutRequest<SlotListingQuote[]>(
      `/listings/${groupId}/slots?${query}`,
      undefined,
      signal
    );
    return list.map(enrichSlotQuoteItem);
  }

  private async checkoutRequest<T>(
    path: string, body?: object, signal?: AbortSignal, method = body ? 'POST' : 'GET'
  ): Promise<T> {
    const timeoutController = signal ? null : new AbortController();
    const timeoutId = timeoutController
      ? window.setTimeout(() => timeoutController.abort(), 12000)
      : null;
    const effectiveSignal = signal ?? timeoutController?.signal;
    let response: Response;
    try {
      response = await fetch(`/api/v1${path}`, {
        method, headers: this.headers(), body: body ? JSON.stringify(body) : undefined, signal: effectiveSignal,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      if (timeoutController?.signal.aborted) {
        throw new ApiRequestError(i18n.t('notices.timeout'), 408);
      }
      throw new ApiRequestError(i18n.t('notices.networkError'), 0);
    } finally {
      if (timeoutId !== null) window.clearTimeout(timeoutId);
    }
    if (!response.ok) {
      this.notifyIfSessionExpired(response.status, path);
      throw await parseApiError(response);
    }
    if (response.status === 204) return undefined as T;
    try {
      return await response.json();
    } catch (error) {
      if (signal?.aborted) throw error;
      if (timeoutController?.signal.aborted) {
        throw new ApiRequestError(i18n.t('notices.timeout'), 408);
      }
      throw new ApiRequestError(i18n.t('notices.invalidJson'), 500);
    }
  }

  async getCheckoutProviders(
    signalOrTenantId?: AbortSignal | string,
    tenantIdOrGroupId?: string,
    groupId?: string
  ): Promise<import('@shared/types/marketplace').CheckoutProvider[]> {
    const signal = typeof signalOrTenantId === 'string' ? undefined : signalOrTenantId;
    const tenantId = typeof signalOrTenantId === 'string' ? signalOrTenantId : tenantIdOrGroupId;
    const resolvedGroupId = typeof signalOrTenantId === 'string' ? tenantIdOrGroupId : groupId;
    const params = new URLSearchParams();
    if (tenantId) params.set('tenantId', tenantId);
    if (resolvedGroupId) params.set('groupId', resolvedGroupId);
    const suffix = params.toString() ? `?${params.toString()}` : '';
    const providers = await this.checkoutRequest<import('@shared/types/marketplace').CheckoutProvider[]>(
      `/payments/providers${suffix}`, undefined, signal,
    );
    if (!Array.isArray(providers)) throw new Error(i18n.t('sharedExtra.api.invalidPaymentProviders'));
    return providers;
  }

  requestCommissionDebtQr(tenant: string): Promise<{ reference: string; amount: number; payload: string; expiresAt: string; sandbox: boolean }> {
    return this.checkoutRequest(`/tenants/${tenant}/commission-debt/qr`, {});
  }

  openSettlementDispute(id: string, reason: string): Promise<void> {
    return this.checkoutRequest(`/bookings/${id}/settlement-dispute`, {reason});
  }

  pendingSettlementDisputes(): Promise<{reservationId: string; reason: string; openedAt: string}[]> {
    return this.checkoutRequest('/finance/settlement-disputes');
  }

  releaseDispute(id: string, reason: string): Promise<void> {
    return this.checkoutRequest(`/finance/settlement-disputes/${id}/release`, {reason});
  }

  rejectPayout(id: string, note: string): Promise<void> {
    return this.checkoutRequest(`/finance/payout-requests/${id}/reject`, { note });
  }

  confirmPayAtVenue(reservationId: string, contact: BookingContactDetails): Promise<void> {
    return this.checkoutRequest(`/bookings/${reservationId}/confirm-at-venue`, contact);
  }

  getBookingPaymentStatus(reservationId: string, signal?: AbortSignal): Promise<import('@shared/types/marketplace').BookingPaymentStatus> {
    return this.checkoutRequest(`/bookings/${reservationId}/payment-status`, undefined, signal);
  }

  createPayOsBalance(reservationId: string, signal?: AbortSignal): Promise<import('@shared/types/marketplace').BookingPaymentStatus> {
    return this.checkoutRequest(`/payments/balance/${encodeURIComponent(reservationId)}/payos`, {}, signal);
  }

  resendQrTicketEmail(reservationId: string, recipientEmail: string):
    Promise<{ sentOverSmtp: boolean; detailMessage: string }> {
    return this.checkoutRequest(`/bookings/${reservationId}/resend-qr-email`, { recipientEmail });
  }

  async createInlineQrPayment(
    provider: 'PAYOS',
    hold: HoldSlotResult,
    options: {
      amount: number;
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string;
      needVatInvoice?: boolean;
      vatCompanyName?: string;
      vatTaxCode?: string;
      bookingNote?: string;
    }
  ): Promise<void> {
    if (provider !== 'PAYOS') throw new Error('Unsupported payment provider.');
    const path = '/payments/payos/create';
    await this.checkoutRequest<{ paymentUrl?: string }>(path, { reservationId: hold.reservationId, ...options });
  }

  getPayOsReviewQueue(signal?: AbortSignal): Promise<import('@shared/types/marketplace').PayOsReviewItem[]> {
    return this.checkoutRequest('/payments/payos/review', undefined, signal);
  }

  async closePayOsReview(id: string, note: string): Promise<void> {
    await this.checkoutRequest(`/payments/payos/review/${encodeURIComponent(id)}`, { note }, undefined, 'PATCH');
  }

  getMySchedule(weekStart: string, signal?: AbortSignal): Promise<CustomerSchedule> {
    const query = new URLSearchParams({ weekStart });
    return this.checkoutRequest(`/bookings/my-schedule?${query}`, undefined, signal);
  }

  async getMyTicket(reservationId: string, signal?: AbortSignal): Promise<MyTicketRecord | null> {
    const query = new URLSearchParams({ reservationId });
    const tickets = await this.checkoutRequest<MyTicketRecord[]>(`/bookings/my-tickets?${query}`, undefined, signal);
    return tickets[0] ?? null;
  }

  getPaymentHistory(page: number, size: number, signal?: AbortSignal): Promise<MyTicketRecord[]> {
    const query = new URLSearchParams({ page: String(page), size: String(size) });
    return this.checkoutRequest(`/payments/history?${query}`, undefined, signal);
  }

  getMyBookings(page: number, size: number, signal?: AbortSignal): Promise<MyTicketRecord[]> {
    const query = new URLSearchParams({ page: String(page), size: String(size) });
    return this.checkoutRequest(`/bookings/my-tickets?${query}`, undefined, signal);
  }

  cancelBookingReservation(reservationId: string, reason?: string): Promise<CancelBookingResult> {
    return this.checkoutRequest(`/bookings/${reservationId}/cancel`, { reason: reason || 'USER_CANCELLED' });
  }

  getPublicUserProfile(userId: string, signal?: AbortSignal): Promise<PublicUserProfile> {
    return this.checkoutRequest(`/community/profiles/${encodeURIComponent(userId)}`, undefined, signal);
  }
  getPersonalUserProfile(signal?: AbortSignal): Promise<PersonalUserProfile> {
    return this.checkoutRequest('/account/social-profile', undefined, signal);
  }
  updateSocialProfile(value: UpdateSocialProfile): Promise<PersonalUserProfile> {
    return this.checkoutRequest('/account/social-profile', value, undefined, 'PATCH');
  }
  getUserProfilePosts(userId: string, cursor?: string | null, signal?: AbortSignal): Promise<ProfilePostsPage> {
    const query = new URLSearchParams({ limit: '15' });
    if (cursor) query.set('cursor', cursor);
    return this.checkoutRequest(`/community/profiles/${encodeURIComponent(userId)}/posts?${query}`, undefined, signal);
  }
  uploadUserProfilePhoto(kind: ProfileMediaKind, file: File): Promise<PersonalUserProfile> {
    const form = new FormData(); form.append('file', file);
    return this.uploadForm(`/account/social-profile/media/${kind}`, form);
  }
  removeUserProfilePhoto(kind: ProfileMediaKind): Promise<PersonalUserProfile> {
    return this.checkoutRequest(`/account/social-profile/media/${kind}`, undefined, undefined, 'DELETE');
  }

  getAccountProfile(signal?: AbortSignal): Promise<AccountProfile> {
    return this.checkoutRequest('/account/profile', undefined, signal);
  }

  getCheckoutContactProfile(signal?: AbortSignal): Promise<CheckoutContactProfile> {
    return this.checkoutRequest('/account/checkout-contact', undefined, signal);
  }

  async getCheckoutContactVerification(reservationId: string, signal?: AbortSignal): Promise<VerifiedCheckoutContact | null> {
    const result = await this.checkoutRequest<{ verification: VerifiedCheckoutContact | null }>(
      `/bookings/${encodeURIComponent(reservationId)}/contact-verification`, undefined, signal);
    return result.verification;
  }

  requestCheckoutContactOtp(reservationId: string, channel: 'EMAIL' | 'PHONE', targetValue: string, phoneCountry: string): Promise<AccountVerificationChallenge> {
    return this.checkoutRequest(`/bookings/${encodeURIComponent(reservationId)}/contact-verification/request`,
      { channel, targetValue, phoneCountry });
  }

  verifyCheckoutContactOtp(reservationId: string, challengeId: string, otpCode: string): Promise<VerifiedCheckoutContact> {
    return this.checkoutRequest(`/bookings/${encodeURIComponent(reservationId)}/contact-verification/verify`,
      { challengeId, otpCode });
  }

  updateAccountProfile(payload: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string | null;
    currentPassword?: string;
  }): Promise<AccountProfile> {
    return this.checkoutRequest('/account/profile', payload, undefined, 'PATCH');
  }

  requestAccountVerification(channel: 'EMAIL' | 'PHONE', targetValue?: string): Promise<AccountVerificationChallenge> {
    return this.checkoutRequest('/account/verification/request', {
      channel,
      targetValue: targetValue?.trim() ? targetValue.trim() : undefined,
    });
  }

  verifyAccountOtp(challengeId: string, otpCode: string): Promise<AccountProfile> {
    return this.checkoutRequest('/account/verification/verify', { challengeId, otpCode: otpCode.trim() });
  }

  updateAccountSettings(payload: {
    emailTicketEnabled: boolean;
    emailReceiptEnabled: boolean;
    inAppNotificationsEnabled: boolean;
    defaultCheckinNote?: string | null;
  }): Promise<AccountProfile> {
    return this.checkoutRequest('/account/settings', payload, undefined, 'PATCH');
  }

  async changeAccountPassword(payload: {
    currentPassword: string;
    newPassword: string;
    revokeOtherSessions: boolean;
  }): Promise<ChangePasswordResult> {
    const res = await this.checkoutRequest<ChangePasswordResult>('/account/change-password', payload);
    if (res.accessToken) {
      this.setAccessToken(res.accessToken);
    }
    return res;
  }

  getAccountNotifications(
    unreadOnly = false,
    page = 0,
    size = 25,
    signal?: AbortSignal,
    roleScope?: string
  ): Promise<AccountNotificationFeed> {
    const query = new URLSearchParams({
      unreadOnly: String(unreadOnly),
      page: String(page),
      size: String(size),
    });
    if (roleScope && roleScope !== 'ALL') {
      query.set('roleScope', roleScope);
    }
    return this.checkoutRequest(`/account/notifications?${query}`, undefined, signal);
  }

  markAccountNotificationRead(notificationId: string): Promise<AccountNotificationItem> {
    return this.checkoutRequest(`/account/notifications/${notificationId}/read`, {}, undefined, 'PATCH');
  }

  markAllAccountNotificationsRead(roleScope?: string): Promise<{ unreadCount: number }> {
    const query = roleScope && roleScope !== 'ALL'
      ? `?roleScope=${encodeURIComponent(roleScope)}`
      : '';
    return this.checkoutRequest(`/account/notifications/read-all${query}`, {});
  }

  async getAnnouncements(
    role?: string,
    locationId?: string,
    category?: string,
    signal?: AbortSignal
  ): Promise<{ items: import('@shared/types/marketplace').VenueAnnouncement[]; unreadCount: number }> {
    const query = new URLSearchParams();
    if (role && role !== 'ALL') query.set('role', role);
    if (locationId && locationId !== 'ALL') query.set('locationId', locationId);
    if (category && category !== 'ALL') query.set('category', category);
    const suffix = query.toString() ? `?${query}` : '';
    const res = await this.checkoutRequest<{
      items: Array<{
        id: string;
        tenantId?: string | null;
        locationId: string;
        venueName: string;
        city: string;
        targetRoles?: string[];
        category: string;
        severity: string;
        pinned: boolean;
        title: string;
        summary: string;
        effectiveWindow?: string | null;
        relatedSportCode?: string | null;
        actionLabel?: string | null;
        actionTargetPage?: string | null;
        authorName?: string | null;
        read: boolean;
        activeFrom?: string;
        expiresAt?: string | null;
        createdAt?: string;
      }>;
      unreadCount: number;
    }>(`/announcements${suffix}`, undefined, signal);

    return {
      unreadCount: res.unreadCount ?? 0,
      items: (res.items ?? []).map((a) => ({
        id: a.id,
        tenantId: a.tenantId ?? null,
        locationId: a.locationId || 'ALL',
        venueName: a.venueName,
        city: a.city || i18n.t('sharedExtra.api.nationwide'),
        audience: 'ALL_USERS',
        targetRoles: a.targetRoles ?? ['ALL'],
        category: a.category as import('@shared/types/marketplace').AnnouncementCategory,
        severity: (a.severity || 'INFO') as import('@shared/types/marketplace').AnnouncementSeverity,
        pinned: Boolean(a.pinned),
        read: Boolean(a.read),
        title: a.title,
        summary: a.summary,
        effectiveWindow: a.effectiveWindow || '',
        relatedSportCode: a.relatedSportCode ?? undefined,
        actionLabel: a.actionLabel ?? undefined,
        actionTargetPage: (a.actionTargetPage ?? undefined) as import('@shared/types/marketplace').AppPageId | undefined,
        authorName: a.authorName ?? undefined,
        publishedAt: a.activeFrom || a.createdAt || new Date().toISOString(),
        activeFrom: a.activeFrom,
        expiresAt: a.expiresAt ?? null,
        createdAt: a.createdAt,
      })),
    };
  }

  publishAnnouncement(payload: {
    tenantId?: string | null;
    locationId?: string;
    venueName?: string;
    city?: string;
    targetRoles?: string[];
    category: string;
    severity?: string;
    pinned?: boolean;
    titleVi: string;
    titleEn?: string;
    summaryVi: string;
    summaryEn?: string;
    effectiveWindow?: string;
    relatedSportCode?: string;
    actionLabel?: string;
    actionTargetPage?: string;
    expiresAt?: string | null;
  }) {
    return this.checkoutRequest<{ id: string }>('/announcements', payload);
  }

  markAnnouncementRead(announcementId: string): Promise<{ read: boolean }> {
    return this.checkoutRequest(`/announcements/${announcementId}/read`, {}, undefined, 'PATCH');
  }

  markAllAnnouncementsRead(): Promise<{ ok: boolean }> {
    return this.checkoutRequest('/announcements/read-all', {});
  }

  deleteAnnouncement(announcementId: string): Promise<void> {
    return this.checkoutRequest(`/announcements/${announcementId}`, {}, undefined, 'DELETE');
  }

  async inspectQrTicket(rawInput: string, providerOrders: LessorBookingOrder[]): Promise<import('@shared/types/marketplace').QrInspectResult> {
    const inspected = await this.checkoutRequest<import('@shared/types/marketplace').QrInspectResult & {
      slotStart?: string; slotEnd?: string;
    }>('/checkins/inspect', { qrToken: rawInput.trim() });
    return {
      ...inspected,
      orderId: providerOrders.find(order => order.reservationId === inspected.reservationId)?.orderId ?? inspected.reservationId,
      slotLabel: inspected.slotStart ? formatSlotWindow(inspected.slotStart, inspected.slotEnd) : undefined,
    };
  }

  async confirmQrCheckInWithPhoneChallenge(
    qrToken: string, phoneLast4: string, counterAmount?: number
  ): Promise<{ ok: boolean; message: string }> {
    try {
      await this.checkoutRequest<CheckInResult>('/checkins/scan', { counterAmount, qrToken: qrToken.trim(), phoneLast4: phoneLast4.trim() || undefined });
      return { ok: true, message: i18n.t('sharedExtra.api.checkinConfirmed') };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : i18n.t('sharedExtra.api.ticketVerifyFailed') };
    }
  }

  async verifyPinAtVenue(order: LessorBookingOrder, pinCode: string, phoneLast4?: string, counterAmount?: number):
    Promise<{ ok: boolean; message: string; remainingAttempts?: number; locked?: boolean }> {
    try {
      await this.checkoutRequest<CheckInResult>('/checkins/verify-pin', {
        reservationId: order.reservationId, counterAmount, pinCode, phoneLast4: phoneLast4?.trim() || undefined,
      });
      return { ok: true, message: i18n.t('sharedExtra.api.checkinConfirmed') };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : i18n.t('sharedExtra.api.pinVerifyFailed') };
    }
  }

  cancelReservation(hold: HoldSlotResult, venueInitiated: boolean): Promise<CancelBookingResult> {
    return this.checkoutRequest(`/bookings/${hold.reservationId}/cancel`, {
      slotStart: hold.slotStart,
      reason: venueInitiated
        ? i18n.t('sharedExtra.api.cancelReasonVenue')
        : i18n.t('sharedExtra.api.cancelReasonPlayer'),
    });
  }

  async runMonteCarloSimulation(
    totalCustomers = 1500,
    simulationDays = 7
  ): Promise<{ result: SimulationResult; live: boolean }> {
    try {
      const res = await fetch('/api/v1/simulations/run', {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          totalCustomers,
          simulationDays,
          courtsCount: 10,
          basePrice: 200000,
          minPrice: 120000,
          maxPrice: 350000,
        }),
      });
      if (res.ok) {
        const result: SimulationResult = await res.json();
        return { result, live: true };
      }
    } catch {
      // Fallback simulation
    }

    const totalSlotHours = simulationDays * 10 * 14;
    const fixedBookings = Math.round(totalSlotHours * 0.56);
    const dynamicBookings = Math.round(totalSlotHours * 0.74);
    const fixedRev = fixedBookings * 200_000;
    const dynamicRev = Math.round(dynamicBookings * 218_500);
    const uplift = Number((((dynamicRev - fixedRev) / fixedRev) * 100).toFixed(2));

    return {
      live: false,
      result: {
        totalSimulatedUsers: totalCustomers,
        simulationDays,
        totalCourts: 10,
        totalSlotHours,
        fixedPricing: {
          modelName: 'Fixed Static Tariff (200,000₫/h)',
          totalBookings: fixedBookings,
          occupancyRate: Number(((fixedBookings / totalSlotHours) * 100).toFixed(1)),
          totalRevenue: fixedRev,
          revPar: Math.round(fixedRev / totalSlotHours),
        },
        dynamicPricing: {
          modelName: 'Multi-Factor Yield Engine V3',
          totalBookings: dynamicBookings,
          occupancyRate: Number(((dynamicBookings / totalSlotHours) * 100).toFixed(1)),
          totalRevenue: dynamicRev,
          revPar: Math.round(dynamicRev / totalSlotHours),
        },
        revenueUpliftPct: uplift,
        revParUpliftPct: uplift,
        summaryMessage: i18n.t('sharedExtra.api.simulationSummary', {
          totalCustomers: totalCustomers.toLocaleString(getCurrentLanguage() === 'en' ? 'en-US' : 'vi-VN'),
          days: simulationDays,
          uplift,
        }),
      },
    };
  }

  async turnstileConfig(signal?: AbortSignal): Promise<TurnstileConfig> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) controller.abort();
    const timer = window.setTimeout(abort, 12000);
    try {
      const response = await fetch('/api/v1/auth/turnstile/config', {
        headers: this.headers(), cache: 'no-store', signal: controller.signal,
      });
      if (!response.ok) throw await parseApiError(response);
      const policy: unknown = await response.json();
      if (!policy || typeof policy !== 'object') throw new Error('Invalid security policy');
      const config = policy as Partial<TurnstileConfig>;
      if (typeof config.enabled !== 'boolean' || config.action !== 'login'
          || ((config.enabled || config.registrationEnabled) && (typeof config.siteKey !== 'string' || !config.siteKey.trim()))) {
        throw new Error('Invalid security policy');
      }
      if (config.registrationEnabled !== undefined && typeof config.registrationEnabled !== 'boolean') {
        throw new Error('Invalid registration protection policy');
      }
      return { enabled: config.enabled, action: 'login', siteKey: config.enabled || config.registrationEnabled ? config.siteKey! : null,
        registrationEnabled: config.registrationEnabled ?? false };
    } catch (cause) {
      if (signal?.aborted) throw cause;
      if (cause instanceof ApiRequestError) throw cause;
      throw new ApiRequestError(getTurnstileCopy(getCurrentLanguage()).configError, controller.signal.aborted ? 408 : 0);
    } finally {
      window.clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
    }
  }

  registerAccount(input: RegistrationInput) {
    return registerPendingAccount(input, body => this.checkoutRequest('/auth/register', body));
  }

  async authenticate(
    username: string,
    password: string,
    mode: 'LOGIN' | 'REGISTER' = 'LOGIN',
    profile?: { fullName?: string; email?: string; phone?: string },
    turnstileToken?: string
  ): Promise<AuthSession> {
    const cleanUser = username.trim();
    if (mode === 'REGISTER') {
      await this.checkoutRequest('/auth/register', registrationPayload({ username: cleanUser, password, ...profile }));
    }
    const session = await this.checkoutRequest<AuthSession>('/auth/login', {
      username: cleanUser, password,
      ...(turnstileToken ? { turnstileToken } : {}),
    });
    this.setAccessToken(session.accessToken);
    return session;
  }

  logout(): Promise<void> {
    return this.checkoutRequest('/auth/logout', {}, undefined, 'POST');
  }

  requestRegistrationEmailOtp(username: string, password: string): Promise<AccountVerificationChallenge> {
    return this.checkoutRequest('/auth/email/challenge', { username: username.trim(), password });
  }

  requestPasswordReset(email: string): Promise<{ challengeId: string; expiresInSeconds: number }> {
    return this.checkoutRequest('/auth/password-reset/request', { email: email.trim() });
  }

  completePasswordReset(challengeId: string, otpCode: string, newPassword: string): Promise<void> {
    return this.checkoutRequest('/auth/password-reset/complete', { challengeId, otpCode, newPassword });
  }

  async completeRegistrationEmailOtp(challengeId: string, otpCode: string): Promise<AuthSession> {
    return this.checkoutRequest<AuthSession>('/auth/email/verify', { challengeId, otpCode });
  }

  googleSignInStatus(): Promise<{ enabled: boolean }> {
    return this.checkoutRequest('/auth/google/status');
  }

  startGoogleSignIn(): Promise<{ authorizationUrl: string; proof: string }> {
    return this.checkoutRequest('/auth/google/start', { platform: 'WEB', link: false });
  }

  async completeGoogleSignIn(ticket: string, proof: string): Promise<AuthSession> {
    const session = await this.checkoutRequest<AuthSession>('/auth/google/exchange', { ticket, proof });
    this.setAccessToken(session.accessToken);
    return session;
  }

  requestLessorOtp(contactPhone: string, contactEmail: string): Promise<OtpChallengeResult> {
    return this.checkoutRequest('/lessor-applications/otp/request', { contactPhone, contactEmail });
  }

  verifyLessorOtp(challengeId: string, otpCode: string): Promise<{ verified: boolean; verificationToken: string }> {
    return this.checkoutRequest('/lessor-applications/otp/verify', { challengeId, otpCode });
  }

  async submitLessorApplication(
    payload: LessorApplicationPayload,
    files: { cccdFront: File; cccdBack: File; businessDoc: File; courtPhoto: File }
  ): Promise<{ receipt: LessorApplicationReceipt; live: boolean }> {
    const form = new FormData();
    form.append('payload', new Blob([JSON.stringify(payload)], { type: 'application/json' }));
    for (const [key, file] of Object.entries(files)) form.append(key, file);
    const receipt = await this.uploadForm<LessorApplicationReceipt>('/lessor-applications', form);
    return { receipt, live: true };
  }

  listLessorApplicationsInternal(): Promise<LessorApplicationRecord[]> {
    return this.checkoutRequest('/internal/lessor-applications');
  }

  reviewLessorApplicationInternal(
    id: string, decision: 'APPROVED' | 'REJECTED', reviewNote: string
  ): Promise<LessorApplicationRecord> {
    return this.checkoutRequest(`/internal/lessor-applications/${id}/review`, { decision, reviewNote });
  }

  getReconciliation(signal?: AbortSignal): Promise<ReconciliationSummary> {
    return this.checkoutRequest('/finance/reconciliation', undefined, signal);
  }

  fetchLessorAnalytics(days: number, tenantId: string): Promise<AnalyticsDashboardData> {
    const params = new URLSearchParams({ days: String(days), tenantId });
    return this.checkoutRequest(`/analytics/lessor?${params}`);
  }

  fetchPlatformAnalytics(days: number, _listings?: PublishedListing[]): Promise<AnalyticsDashboardData> {
    return this.checkoutRequest(`/analytics/platform?days=${days}`);
  }

  async searchCourtsFast(
    query: string,
    sportCode: string,
    filters: CourtDiscoveryFilters = {},
    signal?: AbortSignal
  ): Promise<CourtSearchResponseData | null> {
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (sportCode && sportCode !== 'ALL') params.set('sport', sportCode);
      if (filters.formatCode) params.set('formatCode', filters.formatCode);
      if (filters.players) params.set('players', String(filters.players));
      if (filters.rentalMode) params.set('rentalMode', filters.rentalMode);
      params.set('limit', '100');
      const res = await fetch(`/api/v1/search/courts?${params.toString()}`, {
        signal,
        headers: this.headers(),
      });
      if (res.ok) {
        this.backendConnected = true;
        return await res.json();
      }
    } catch {
      // Backend offline -> client index filter will apply
    }
    return null;
  }

  async triggerElasticsearchReindex(): Promise<ReindexResultData> {
    const t0 = performance.now();
    try {
      const res = await fetch('/api/v1/analytics/reindex', {
        method: 'POST',
        headers: this.headers(),
      });
      if (res.ok) {
        this.backendConnected = true;
        return await res.json();
      }
    } catch {
      // Backend unreachable
    }
    return {
      elasticsearchReachable: false,
      indexedBookings: 0,
      indexedCourts: 0,
      durationMs: Math.max(1, Math.round(performance.now() - t0)),
      message: i18n.t('sharedExtra.api.offlineReindexMessage'),
    };
  }

  private async fetchStrictJson<T>(url: string, init?: RequestInit): Promise<T> {
    let res: Response;
    try {
      res = await fetch(url, {
        ...init,
        headers: this.headers(init?.headers as Record<string, string> | undefined),
      });
    } catch {
      throw new ApiRequestError(i18n.t('notices.strictConnectError'), 0);
    }

    if (!res.ok) {
      this.notifyIfSessionExpired(res.status, url);
      if (res.status === 401) {
        throw new ApiRequestError(i18n.t('notices.strictUnauthorized'), 401);
      }
      if (res.status === 403) {
        throw new ApiRequestError(i18n.t('notices.strictForbidden'), 403);
      }
      throw await parseApiError(res, i18n.t('notices.strictError', { status: res.status }));
    }
    this.backendConnected = true;
    return (await res.json()) as T;
  }

  async fetchPlatformAnalyticsStrict(days: number): Promise<AnalyticsDashboardData> {
    return this.fetchStrictJson<AnalyticsDashboardData>(`/api/v1/analytics/platform?days=${days}`);
  }

  async getReconciliationStrict(
    tenantId?: string,
    fromIso?: string,
    toIso?: string
  ): Promise<ReconciliationSummary> {
    const params = new URLSearchParams();
    if (tenantId && tenantId !== 'ALL') params.set('tenantId', tenantId);
    if (fromIso) params.set('from', fromIso);
    if (toIso) params.set('to', toIso);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.fetchStrictJson<ReconciliationSummary>(`/api/v1/finance/reconciliation${qs}`);
  }

  async listLessorApplicationsStrict(): Promise<LessorApplicationRecord[]> {
    return this.fetchStrictJson<LessorApplicationRecord[]>('/api/v1/internal/lessor-applications');
  }

  async reviewLessorApplicationStrict(
    applicationId: string,
    decision: 'APPROVED' | 'REJECTED',
    reviewNote: string
  ): Promise<LessorApplicationRecord> {
    return this.fetchStrictJson<LessorApplicationRecord>(
      `/api/v1/internal/lessor-applications/${encodeURIComponent(applicationId)}/review`,
      {
        method: 'POST',
        body: JSON.stringify({ decision, reviewNote }),
      }
    );
  }

  async fetchAdminTenantsStrict(): Promise<AdminTenantOverview[]> {
    return this.fetchStrictJson<AdminTenantOverview[]>('/api/v1/admin/tenants');
  }

  async updateAdminTenantStatusStrict(
    tenantId: string,
    status: 'ACTIVE' | 'SUSPEND'
  ): Promise<AdminTenantOverview> {
    return this.fetchStrictJson<AdminTenantOverview>(
      `/api/v1/admin/tenants/${encodeURIComponent(tenantId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    );
  }

  async fetchAdminVenueGroupsStrict(tenantId?: string): Promise<AdminVenueGroup[]> {
    const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
    return this.fetchStrictJson<AdminVenueGroup[]>(`/api/v1/admin/resource-groups${qs}`);
  }

  fetchCustomerRefunds(page = 0, pendingOnly = true): Promise<import('@shared/types/refunds').RefundObligation[]> {
    return this.checkoutRequest(`/finance/refunds?page=${page}&size=50&pendingOnly=${pendingOnly}`);
  }

  fetchCustomerRefundReceipts(id: string): Promise<import('@shared/types/refunds').BankRefundReceipt[]> {
    return this.checkoutRequest(`/finance/refunds/${encodeURIComponent(id)}/receipts`);
  }

  recordCustomerBankRefund(id: string, body: import('@shared/types/refunds').RecordBankRefund): Promise<import('@shared/types/refunds').BankRefundReceipt> {
    return this.checkoutRequest(`/finance/refunds/${encodeURIComponent(id)}/receipts`, body);
  }

  async fetchAdminUsersStrict(q?: string, status?: string): Promise<AdminUserAccount[]> {
    const params = new URLSearchParams();
    if (q?.trim()) params.set('q', q.trim());
    if (status && status !== 'ALL') params.set('status', status);
    const pageSize = 100;
    params.set('size', String(pageSize));
    const accounts = new Map<string, AdminUserAccount>();
    for (let page = 0; ; page += 1) {
      params.set('page', String(page));
      const rows = await this.fetchStrictJson<AdminUserAccount[]>(`/api/v1/admin/users?${params}`);
      const before = accounts.size;
      for (const account of rows) accounts.set(account.id, account);
      if (rows.length < pageSize) return [...accounts.values()];
      if (accounts.size === before) throw new Error('Unable to load the complete account directory. Please reload.');
    }
  }

  async updateAdminUserStatusStrict(
    userId: string,
    status: 'ACTIVE' | 'INACTIVE'
  ): Promise<void> {
    await this.fetchStrictJson(`/api/v1/admin/users/${encodeURIComponent(userId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  }

  async assignAdminUserRoleStrict(
    userId: string,
    roleCode: string,
    tenantId?: string | null
  ): Promise<void> {
    await this.fetchStrictJson(`/api/v1/admin/users/${encodeURIComponent(userId)}/roles`, {
      method: 'POST',
      body: JSON.stringify({ roleCode, tenantId: tenantId || null }),
    });
  }

  async fetchAdminRbacMatrixStrict(): Promise<AdminRbacMatrix> {
    return this.fetchStrictJson<AdminRbacMatrix>('/api/v1/admin/rbac-matrix');
  }

  async fetchAdminCommissionRulesStrict(): Promise<AdminCommissionRule[]> {
    return this.fetchStrictJson<AdminCommissionRule[]>('/api/v1/admin/commission-rules');
  }

  async createCommissionRuleStrict(payload: {
    tenantId?: string | null;
    sportTypeId?: number | null;
    ratePercent: number;
    commissionBasis?: 'LOCKED_PRICE' | 'COLLECTED_DEPOSIT';
    appliesToForfeit?: boolean;
    effectiveFrom: string;
    effectiveTo: string;
  }): Promise<void> {
    await this.fetchStrictJson('/api/v1/finance/commission-rules', {
      method: 'POST',
      body: JSON.stringify({
        tenantId: payload.tenantId || null,
        sportTypeId: payload.sportTypeId || null,
        ratePercent: payload.ratePercent,
        commissionBasis: payload.commissionBasis || 'COLLECTED_DEPOSIT',
        appliesToForfeit: payload.appliesToForfeit ?? true,
        effectiveFrom: payload.effectiveFrom,
        effectiveTo: payload.effectiveTo,
      }),
    });
  }

  async fetchPlatformRevenueReportStrict(params?: {
    tenantId?: string;
    from?: string;
    to?: string;
  }): Promise<import('@shared/types/marketplace').PlatformRevenueReport> {
    const qs = new URLSearchParams();
    if (params?.tenantId) qs.set('tenantId', params.tenantId);
    if (params?.from) qs.set('from', params.from);
    if (params?.to) qs.set('to', params.to);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.fetchStrictJson<import('@shared/types/marketplace').PlatformRevenueReport>(
      `/api/v1/finance/revenue-report${suffix}`
    );
  }

  async fetchCommissionAuditStrict(params?: {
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
    return this.fetchStrictJson<CommissionAuditResponse>(
      `/api/v1/finance/commission-audit${suffix}`
    );
  }

  async recordPartnerPayoutStrict(payload: {
    tenantId: string;
    amount: number;
    bankTransferRef: string;
    requestId?: string;
    settlementPeriodLabel?: string;
    note?: string;
  }): Promise<import('@shared/types/marketplace').PartnerPayoutReceipt> {
    return this.fetchStrictJson<import('@shared/types/marketplace').PartnerPayoutReceipt>(
      '/api/v1/finance/settlements/payout',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  }

  async issueOrderVatInvoiceStrict(
    bookingId: string,
    payload: {
      invoiceNumber: string;
      companyName?: string;
      taxCode?: string;
      note?: string;
    }
  ): Promise<{ bookingId: string; invoiceNumber: string; issuedAt: string }> {
    return this.fetchStrictJson<{ bookingId: string; invoiceNumber: string; issuedAt: string }>(
      `/api/v1/finance/vat-invoices/${encodeURIComponent(bookingId)}/issue`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  }

  async fetchAdminLedgerEntriesStrict(
    tenantId?: string,
    limit = 80
  ): Promise<AdminLedgerEntry[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (tenantId) params.set('tenantId', tenantId);
    return this.fetchStrictJson<AdminLedgerEntry[]>(
      `/api/v1/admin/ledger-entries?${params.toString()}`
    );
  }

  async fetchAdminAuditLogsStrict(
    action?: string,
    tenantId?: string,
    limit = 80
  ): Promise<AdminAuditLogEntry[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (action && action !== 'ALL') params.set('action', action);
    if (tenantId) params.set('tenantId', tenantId);
    return this.fetchStrictJson<AdminAuditLogEntry[]>(
      `/api/v1/admin/audit-logs?${params.toString()}`
    );
  }

  async createSportTypeStrict(code: string, name: string): Promise<SportTypeItem> {
    return this.fetchStrictJson<SportTypeItem>('/api/v1/sport-types', {
      method: 'POST',
      body: JSON.stringify({ code, name }),
    });
  }

  async listAdminAccounts(): Promise<{ live: boolean; accounts: AdminUserAccount[] }> {
    const accounts = await this.fetchAdminUsersStrict();
    return { live: true, accounts };
  }

  async createAdminAccount(payload: {
    username: string; email: string; password: string; firstName: string; lastName: string;
    phone?: string; roleCode: RoleCode; tenantId?: string | null;
  }): Promise<{ live: boolean; account: { username: string } }> {
    const account = await this.checkoutRequest<{ username: string }>('/admin/users', payload);
    return { live: true, account };
  }

  async toggleAdminAccountStatus(userId: string, status: 'ACTIVE' | 'INACTIVE'): Promise<{ live: boolean }> {
    await this.checkoutRequest(`/admin/users/${userId}/status`, { status }, undefined, 'PATCH');
    return { live: true };
  }

  async assignAdminAccountRole(userId: string, roleCode: RoleCode, tenantId?: string | null): Promise<{ live: boolean }> {
    await this.checkoutRequest(`/admin/users/${userId}/roles`, { roleCode, tenantId });
    return { live: true };
  }

  async getManagedListings(tenantId: string): Promise<PublishedListing[]> {
    const listings = await this.checkoutRequest<PublishedListing[]>(`/inventory/groups?tenantId=${tenantId}`);
    return listings.map(enrichListingVisuals);
  }

  getResourceGroup(groupId: string): Promise<ResourceGroupDetail> {
    return this.checkoutRequest<ResourceGroupDetail>(`/inventory/groups/${encodeURIComponent(groupId)}`);
  }

  updateGroupSettings(groupId: string, patch: object): Promise<void> {
    return this.checkoutRequest(`/inventory/groups/${groupId}/settings`, patch, undefined, 'PATCH');
  }

  getGroupUnits(groupId: string): Promise<PhysicalCourtUnit[]> {
    return this.checkoutRequest<PhysicalCourtUnit[]>(`/inventory/groups/${groupId}/units`);
  }

  addGroupUnits(
    groupId: string, payload: { count?: number; prefix?: string; unitNumbers?: string[] }, createdOnly = false
  ): Promise<PhysicalCourtUnit[]> {
    const filter = createdOnly ? '?createdOnly=true' : '';
    return this.checkoutRequest<PhysicalCourtUnit[]>(`/inventory/groups/${groupId}/units${filter}`, payload);
  }

  updateGroupUnit(
    unitId: string,
    patch: { unitNumber?: string; status?: 'ACTIVE' | 'MAINTENANCE' | 'RETIRED'; reassignActiveOrders?: boolean }
  ): Promise<PhysicalCourtUnit> {
    return this.checkoutRequest<PhysicalCourtUnit>(`/inventory/units/${unitId}`, patch, undefined, 'PATCH');
  }

  deleteGroupUnit(unitId: string, reassignActiveOrders = true): Promise<UnitRetirementResult> {
    return this.checkoutRequest<UnitRetirementResult>(
      `/inventory/units/${unitId}?reassignActiveOrders=${reassignActiveOrders ? 'true' : 'false'}`,
      undefined,
      undefined,
      'DELETE'
    );
  }

  publishGroup(groupId: string, publish: boolean): Promise<void> {
    return this.checkoutRequest(`/inventory/groups/${groupId}/${publish ? 'publish' : 'unpublish'}`, {});
  }

  async createManagedCourt(listing: PublishedListing, tenantId: string): Promise<string> {
    const policies = await this.checkoutRequest<{ id: string; status: string }[]>(`/cancellation-policies?tenantId=${tenantId}`);
    const { id } = await this.checkoutRequest<{ id: string }>('/inventory/groups', {
      tenantId, code: listing.groupCode, name: listing.groupName, sportCode: listing.sportCode,
      totalUnits: listing.totalUnits ?? 1, basePrice: listing.basePrice,
      minPrice: listing.minPrice, maxPrice: listing.maxPrice, depositPercent: listing.depositPercent,
      cancellationPolicyId: listing.depositPercent > 0 ? policies.find(policy => policy.status === 'ACTIVE')?.id : undefined,
      slotMinutes: listing.slotMinutes,
      checkinMode: listing.checkinMode,
      balancePaymentMode: listing.balancePaymentMode ?? 'AT_VENUE',
      maxAdvanceDays: listing.maxAdvanceDays ?? (listing.allowNextMonthBooking ? 45 : 3),
      allowNextMonthBooking: Boolean(listing.allowNextMonthBooking),
      maxDurationHours: listing.maxDurationHours ?? 5,
      description: listing.description,
      specs: listing.specs,
    });
    return id;
  }

  createBusinessSlot(groupId: string, slotStart: string, slotEnd: string): Promise<void> {
    return this.checkoutRequest('/inventory/slots', { groupId, slotStart, slotEnd });
  }

  updateVenue(tenantId: string, patch: object): Promise<void> {
    return this.checkoutRequest(`/tenants/${tenantId}/settings`, patch, undefined, 'PATCH');
  }

  getVenueStaff(tenantId: string): Promise<VenueStaffAccount[]> {
    return this.checkoutRequest(`/tenants/${tenantId}/staff`);
  }

  getTenantEscrowWallet(
    tenantId: string
  ): Promise<import('@shared/types/marketplace').PartnerEscrowWallet> {
    return this.fetchStrictJson<import('@shared/types/marketplace').PartnerEscrowWallet>(
      `/api/v1/tenants/${encodeURIComponent(tenantId)}/escrow-wallet`
    );
  }

  submitTenantPayoutRequest(
    tenantId: string,
    payload: { amount: number; note?: string }
  ): Promise<{
    requestId: string;
    requestCode: string;
    tenantId: string;
    requestedAmount: number;
    status: string;
    requestedAt: string;
  }> {
    return this.fetchStrictJson(
      `/api/v1/tenants/${encodeURIComponent(tenantId)}/payout-requests`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  }

  createVenueStaff(tenantId: string, payload: object): Promise<VenueStaffAccount> {
    return this.checkoutRequest(`/tenants/${tenantId}/staff`, payload);
  }

  getVenueOperationsDashboard(tenantId: string, signal?: AbortSignal): Promise<import('@shared/types/marketplace').VenueOperationsSnapshot> {
    const query = new URLSearchParams({ tenantId });
    return this.checkoutRequest(`/checkins/dashboard?${query}`, undefined, signal);
  }

  getCheckInHistory(
    tenantId: string,
    method?: string,
    limit = 50,
    signal?: AbortSignal
  ): Promise<import('@shared/types/marketplace').CheckInHistoryItem[]> {
    const query = new URLSearchParams({ tenantId, limit: String(limit) });
    if (method && method !== 'ALL') query.set('method', method);
    return this.checkoutRequest(`/checkins/history?${query}`, undefined, signal);
  }

  async getVenueOrders(tenantId: string): Promise<LessorBookingOrder[]> {
    const pageSize = 100;
    const allRows = new Map<string, LessorBookingOrder>();
    for (let page = 0; ; page += 1) {
      const query = new URLSearchParams({ tenantId, page: String(page), size: String(pageSize) });
      const rows = await this.checkoutRequest<LessorBookingOrder[]>(`/checkins/orders?${query}`);
      const previousSize = allRows.size;
      for (const order of rows) allRows.set(order.reservationId, order);
      if (rows.length < pageSize) break;
      if (allRows.size === previousSize) throw new Error(i18n.t('sharedExtra.api.ordersIncomplete'));
    }
    return [...allRows.values()].map((order) => this.normalizeVenueOrder(order, tenantId));
  }

  async getVenueCourtStatus(tenantId: string, signal: AbortSignal): Promise<VenueCourtSnapshot> {
    const query = new URLSearchParams({ tenantId });
    const snapshot = await this.checkoutRequest<VenueCourtSnapshot>(`/checkins/court-status?${query}`, undefined, signal);
    return { ...snapshot, bookings: snapshot.bookings.map((order) => this.normalizeVenueOrder(order, tenantId)) };
  }

  getVenueFloor(tenantId: string, signal: AbortSignal): Promise<VenueFloorEditorData> {
    const query = new URLSearchParams({ tenantId });
    return this.checkoutRequest(`/inventory/venue-floor-plan?${query}`, undefined, signal);
  }

  saveVenueFloor(tenantId: string, request: VenueFloorSave): Promise<VenueMasterFloor> {
    const query = new URLSearchParams({ tenantId });
    return this.checkoutRequest(`/inventory/venue-floor-plan?${query}`, request, undefined, 'PUT');
  }

  getCourtFloor(tenantId: string, groupId: string, signal: AbortSignal): Promise<CourtFloorEditorData> {
    const query = new URLSearchParams({ tenantId });
    return this.checkoutRequest(`/inventory/groups/${groupId}/floor-plan?${query}`, undefined, signal);
  }

  saveCourtFloor(tenantId: string, groupId: string, draft: CourtFloorDraft): Promise<CourtFloorLayout> {
    const query = new URLSearchParams({ tenantId });
    return this.checkoutRequest(`/inventory/groups/${groupId}/floor-plan?${query}`, draft, undefined, 'PUT');
  }

  private normalizeVenueOrder(order: LessorBookingOrder, tenantId: string): LessorBookingOrder {
    const baseOrder = { ...order, providerId: tenantId, qrCode: '', addOnTotal: order.addOnTotal ?? 0 };
    if (!order.slotStart) return baseOrder;
    const date = new Date(order.slotStart);
    const parts = venueBookingDate.formatToParts(date);
    const field = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value;
    return {
      ...baseOrder,
      dateIso: `${field('year')}-${field('month')}-${field('day')}`,
      slotHour: Number(venueBookingHour.format(date)),
    };
  }

  listConversations(tenantId?: string): Promise<VenueConversation[]> {
    return this.checkoutRequest(tenantId ? `/conversations?tenantId=${tenantId}` : '/conversations');
  }

  listConversationSummaries(tenantId?: string): Promise<VenueConversationSummary[]> {
    return this.checkoutRequest(
      tenantId ? `/conversations/summaries?tenantId=${tenantId}` : '/conversations/summaries'
    );
  }

  openConversation(tenantId: string): Promise<VenueConversation> {
    return this.checkoutRequest('/conversations', { tenantId });
  }

  listMessages(id: string): Promise<VenueMessage[]> {
    return this.checkoutRequest(`/conversations/${id}/messages`);
  }

  sendMessage(id: string, body: string): Promise<VenueMessage> {
    return this.checkoutRequest(`/conversations/${id}/messages`, { body });
  }

  markNoShow(reservationId: string): Promise<void> {
    return this.checkoutRequest(`/checkins/${reservationId}/no-show`, {});
  }

  getCurrentProfile(): Promise<{ id: string; roles: AuthSession['roles'] }> {
    return this.checkoutRequest('/users/me');
  }

  // ---------------------------------------------------------------------------
  // Shopee-Style Court Reviews API
  // ---------------------------------------------------------------------------
  getAllRatingSummaries(signal?: AbortSignal): Promise<Record<string, CourtRatingSummary>> {
    return this.checkoutRequest('/listings/rating-summaries', undefined, signal);
  }

  getGroupReviews(
    groupId: string,
    params?: {
      star?: number | null;
      hasComment?: boolean;
      hasMedia?: boolean;
      hasReply?: boolean;
      cursor?: string | null;
      limit?: number;
    },
    signal?: AbortSignal
  ): Promise<CourtReviewFeedResponse> {
    const query = new URLSearchParams();
    if (params?.star) query.set('star', String(params.star));
    if (params?.hasComment) query.set('hasComment', 'true');
    if (params?.hasMedia) query.set('hasMedia', 'true');
    if (params?.hasReply) query.set('hasReply', 'true');
    if (params?.cursor) query.set('cursor', params.cursor);
    if (params?.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    return this.checkoutRequest(`/listings/${groupId}/reviews${qs ? `?${qs}` : ''}`, undefined, signal);
  }

  getReviewableBookings(signal?: AbortSignal): Promise<EligibleBookingForReview[]> {
    return this.checkoutRequest('/users/me/reviewable-bookings', undefined, signal);
  }

  submitCourtReview(groupId: string, payload: SubmitCourtReviewPayload): Promise<CourtReviewItem> {
    return this.checkoutRequest(`/listings/${groupId}/reviews`, payload, undefined, 'POST');
  }

  updateCourtReview(reviewId: string, payload: SubmitCourtReviewPayload): Promise<CourtReviewItem> {
    return this.checkoutRequest(`/reviews/${reviewId}`, payload, undefined, 'PATCH');
  }

  toggleReviewHelpful(reviewId: string): Promise<{ reviewId: string; helpful: boolean; helpfulCount: number }> {
    return this.checkoutRequest(`/reviews/${reviewId}/helpful`, {}, undefined, 'POST');
  }

  listLessorReviews(
    tenantId?: string,
    params?: { star?: number | null; unrepliedOnly?: boolean; limit?: number },
    signal?: AbortSignal
  ): Promise<CourtReviewItem[]> {
    const query = new URLSearchParams();
    if (tenantId) query.set('tenantId', tenantId);
    if (params?.star) query.set('star', String(params.star));
    if (params?.unrepliedOnly) query.set('unrepliedOnly', 'true');
    if (params?.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    return this.checkoutRequest(`/lessor/reviews${qs ? `?${qs}` : ''}`, undefined, signal);
  }

  replyToCourtReview(reviewId: string, replyText: string, tenantId?: string): Promise<CourtReviewItem> {
    const qs = tenantId ? `?tenantId=${encodeURIComponent(tenantId)}` : '';
    return this.checkoutRequest(`/lessor/reviews/${reviewId}/reply${qs}`, { replyText }, undefined, 'POST');
  }

  // ---------------------------------------------------------------------------
  // Facebook-Style Community Hub API
  // ---------------------------------------------------------------------------
  getCommunityFeed(
    params?: { sport?: string; type?: string; q?: string; cursor?: string | null; limit?: number },
    signal?: AbortSignal
  ): Promise<CommunityFeedResponse> {
    const query = new URLSearchParams();
    if (params?.sport && params.sport !== 'ALL') query.set('sport', params.sport);
    if (params?.type && params.type !== 'ALL') query.set('type', params.type);
    if (params?.q?.trim()) query.set('q', params.q.trim());
    if (params?.cursor) query.set('cursor', params.cursor);
    if (params?.limit) query.set('limit', String(params.limit));
    const qs = query.toString();
    return this.checkoutRequest(`/community/posts${qs ? `?${qs}` : ''}`, undefined, signal);
  }

  listMyCommunityPosts(signal?: AbortSignal): Promise<CommunityPostItem[]> {
    return this.checkoutRequest('/community/my-posts', undefined, signal);
  }

  createCommunityPost(payload: CreateCommunityPostPayload): Promise<CommunityPostItem> {
    return this.checkoutRequest('/community/posts', payload, undefined, 'POST');
  }

  updateCommunityMatchStatus(
    postId: string,
    payload: { slotsFilled?: number; matchOpen?: boolean }
  ): Promise<CommunityPostItem> {
    return this.checkoutRequest(`/community/posts/${postId}/match-status`, payload, undefined, 'PATCH');
  }

  listPostComments(postId: string, signal?: AbortSignal): Promise<CommunityCommentItem[]> {
    return this.checkoutRequest(`/community/posts/${postId}/comments`, undefined, signal);
  }

  createPostComment(
    postId: string,
    body: string,
    parentCommentId?: string | null
  ): Promise<CommunityCommentItem> {
    return this.checkoutRequest(`/community/posts/${postId}/comments`, { body, parentCommentId }, undefined, 'POST');
  }

  togglePostReaction(
    postId: string,
    reactionType: 'LIKE' | 'LOVE' | 'FIRE' | 'HAHA' | 'WOW' | 'SAD' | 'ANGRY'
  ): Promise<{
    postId: string;
    likeCount: number;
    fireCount: number;
    loveCount: number;
    hahaCount: number;
    wowCount: number;
    sadCount: number;
    angryCount: number;
    viewerReaction?: 'LIKE' | 'LOVE' | 'FIRE' | 'HAHA' | 'WOW' | 'SAD' | 'ANGRY' | null;
  }> {
    return this.checkoutRequest(`/community/posts/${postId}/react`, { reactionType }, undefined, 'POST');
  }

  submitContentReport(payload: {
    targetType: 'POST' | 'COMMENT' | 'REVIEW';
    targetId: string;
    reasonCode: string;
    details?: string;
  }): Promise<{ accepted: boolean; duplicate: boolean; autoHidden: boolean }> {
    return this.checkoutRequest('/community/reports', payload, undefined, 'POST');
  }

  // ---------------------------------------------------------------------------
  // Trust & Safety Moderation Governance API (MODERATOR & ADMIN)
  // ---------------------------------------------------------------------------
  getModerationOverview(signal?: AbortSignal): Promise<ModerationDashboardOverview> {
    return this.checkoutRequest('/moderation/overview', undefined, signal);
  }

  decideModerationPost(
    postId: string,
    action: 'APPROVE' | 'REJECT' | 'HIDE',
    note?: string
  ): Promise<CommunityPostItem> {
    return this.checkoutRequest(`/moderation/posts/${postId}/decision`, { action, note }, undefined, 'POST');
  }

  decideModerationComment(
    commentId: string,
    action: 'APPROVE' | 'REJECT' | 'HIDE',
    note?: string
  ): Promise<CommunityCommentItem> {
    return this.checkoutRequest(`/moderation/comments/${commentId}/decision`, { action, note }, undefined, 'POST');
  }

  decideModerationReview(
    reviewId: string,
    action: 'APPROVE' | 'HIDE',
    note?: string
  ): Promise<{ reviewId: string; status: string }> {
    return this.checkoutRequest(`/moderation/reviews/${reviewId}/decision`, { action, note }, undefined, 'POST');
  }

  resolveModerationReport(
    reportId: string,
    action: 'ACTION' | 'DISMISS',
    note?: string
  ): Promise<{ reportId: string; status: string }> {
    return this.checkoutRequest(`/moderation/reports/${reportId}/resolve`, { action, note }, undefined, 'POST');
  }

  muteCommunityUser(userId: string, durationHours: number, reason?: string): Promise<UserCommunitySafety> {
    return this.checkoutRequest(`/moderation/users/${userId}/mute`, { durationHours, reason }, undefined, 'POST');
  }

  listToxicKeywordRules(signal?: AbortSignal): Promise<ToxicKeywordRuleItem[]> {
    return this.checkoutRequest('/moderation/keywords', undefined, signal);
  }

  upsertToxicKeywordRule(payload: {
    pattern: string;
    category: string;
    severity: string;
    active?: boolean;
  }): Promise<ToxicKeywordRuleItem> {
    return this.checkoutRequest('/moderation/keywords', payload, undefined, 'POST');
  }

  deleteToxicKeywordRule(ruleId: string): Promise<void> {
    return this.checkoutRequest(`/moderation/keywords/${ruleId}`, undefined, undefined, 'DELETE');
  }

  // ---------------------------------------------------------------------------
  // Lessor Bank Setting & Personal Identity KYC (Verified by MODERATOR)
  // ---------------------------------------------------------------------------
  submitTenantBankKycRequest(
    tenantId: string,
    payload: {
      bankCode: string;
      bankName?: string;
      bankAccountNumber: string;
      bankAccountHolder: string;
      branchName?: string;
      representativeCccd: string;
      representativeName: string;
      taxCode?: string;
      proofNote?: string;
    }
  ): Promise<TenantBankKycRequestItem> {
    return this.checkoutRequest(`/tenants/${tenantId}/bank-kyc-request`, payload, undefined, 'POST');
  }

  toggleTenantDirectTransfer(
    tenantId: string,
    enabled: boolean
  ): Promise<{ tenantId: string; directTransferEnabled: boolean; bankVerified: boolean }> {
    return this.checkoutRequest(`/tenants/${tenantId}/direct-transfer`, { enabled }, undefined, 'PATCH');
  }

  listMyIdentityKyc(signal?: AbortSignal): Promise<PersonalIdentityKycItem[]> {
    return this.checkoutRequest('/users/me/identity-kyc', undefined, signal);
  }

  submitPersonalIdentityKyc(payload: {
    fullName: string;
    cccdNumber: string;
    dateOfBirth?: string | null;
    gender?: string;
    permanentAddress?: string;
    verificationNote?: string;
  }): Promise<PersonalIdentityKycItem> {
    return this.checkoutRequest('/users/me/identity-kyc', payload, undefined, 'POST');
  }

  getModerationKycOverview(signal?: AbortSignal): Promise<ModerationKycOverview> {
    return this.checkoutRequest('/moderation/kyc-overview', undefined, signal);
  }

  decideModerationBankKyc(
    requestId: string,
    action: 'APPROVE' | 'REJECT',
    note?: string
  ): Promise<TenantBankKycRequestItem> {
    return this.checkoutRequest(`/moderation/bank-kyc/${requestId}/decision`, { action, note }, undefined, 'POST');
  }

  decideModerationIdentityKyc(
    submissionId: string,
    action: 'VERIFIED' | 'REJECTED',
    note?: string
  ): Promise<PersonalIdentityKycItem> {
    return this.checkoutRequest(`/moderation/identity-kyc/${submissionId}/decision`, { action, note }, undefined, 'POST');
  }

}

const SAVED_SESSION_STORAGE_KEY = 'arenapulse_auth_session_v1';

export function readSavedAuthSession(): { session: AuthSession; activeRole: RoleCode } | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(SAVED_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { session: AuthSession; activeRole: RoleCode };
    if (!parsed?.session?.accessToken) return null;
    if (parsed.session.expiresAt && new Date(parsed.session.expiresAt).getTime() < Date.now()) {
      window.localStorage.removeItem(SAVED_SESSION_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveAuthSessionToStorage(session: AuthSession | null, activeRole: RoleCode): void {
  if (typeof window === 'undefined') return;
  try {
    if (!session) {
      window.localStorage.removeItem(SAVED_SESSION_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(
      SAVED_SESSION_STORAGE_KEY,
      JSON.stringify({ session, activeRole })
    );
  } catch {
    // ignore storage quota errors
  }
}

export const marketplaceApi = new MarketplaceApiClient();

export function formatVnd(amount: number): string {
  const locale = getCurrentLanguage() === 'en' ? 'en-US' : 'vi-VN';
  return `${Math.round(amount).toLocaleString(locale)}₫`;
}

export function formatSlotWindow(startIso: string, endIso?: string): string {
  const locale = getCurrentLanguage() === 'en' ? 'en-US' : 'vi-VN';
  const s = new Date(startIso);
  const hhmm = (d: Date) =>
    d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
  const dayLabel = s.toLocaleDateString(locale, { weekday: 'short', day: '2-digit', month: '2-digit' });
  if (!endIso) return `${hhmm(s)} • ${dayLabel}`;
  return `${hhmm(s)}–${hhmm(new Date(endIso))} • ${dayLabel}`;
}
