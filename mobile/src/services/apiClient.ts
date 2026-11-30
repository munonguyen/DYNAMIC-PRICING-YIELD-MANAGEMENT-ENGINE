import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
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
  BookingCourtAvailability,
  BookingPaymentStatus,
  CancelBookingResult,
  CheckInHistoryItem,
  CheckInResult,
  CheckoutProvider,
  CourtFloorDraft,
  CourtFloorLayout,
  CustomerSchedule,
  HoldSlotResult,
  LessorApplicationRecord,
  LessorBookingOrder,
  MoMoPaymentSession,
  MyTicketRecord,
  PartnerEscrowWallet,
  PhysicalCourtUnit,
  PlatformRevenueReport,
  PriceQuote,
  PublishedListing,
  QrInspectResult,
  ReconciliationSummary,
  RoleCode,
  SimulationResult,
  SlotListingQuote,
  SportTypeItem,
  VenueConversation,
  VenueConversationSummary,
  VenueCourtSnapshot,
  VenueMessage,
  VenueOperationsSnapshot,
  VietQrReviewItem,
  VnPayQueryDrResult,
  VnPayRefundResult,
} from '@/types/domain';

function resolveDefaultApiBase(): string {
  const configured = process.env.EXPO_PUBLIC_API_BASE_URL;
  if (configured?.trim() && (__DEV__ || configured.trim().startsWith('https://'))) {
    return configured.trim().replace(/\/$/, '');
  }
  if (!__DEV__) return 'https://arenapulse.online/api/v1';
  const host = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
  return `http://${host}:8085/api/v1`;
}

export const API_BASE_URL = resolveDefaultApiBase();
const SESSION_STORAGE_KEY = 'arenapulse_mobile_session_v1';

function enrichListing(raw: PublishedListing): PublishedListing {
  const slots: SlotListingQuote[] = (raw.upcomingSlots || []).map((slot) => {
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
  });

  const provider = raw.provider ?? {
    providerId: raw.tenantId,
    providerName: raw.venueName,
    badge: 'Đối tác KYC',
    city: raw.city || '',
    district: raw.district || '',
    verified: true,
    yearsPartner: 1,
    responseRatePct: 98,
    responseTimeLabel: 'Phản hồi nhanh',
    totalManagedCourts: raw.totalUnits ?? 4,
    commissionRatePct: 10,
    platformGuarantee: 'Bảo lãnh hoàn cọc minh bạch qua ví ký quỹ ArenaPulse.',
  };

  return {
    ...raw,
    city: raw.city || provider.city || '',
    district: raw.district || provider.district || '',
    rating: raw.rating ?? 4.9,
    reviewCount: raw.reviewCount ?? 0,
    provider,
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

  googleSignInStatus(): Promise<{ enabled: boolean }> {
    return this.request('/auth/google/status');
  }

  startGoogleSignIn(): Promise<{ authorizationUrl: string; proof: string }> {
    return this.request('/auth/google/start', { body: { platform: Platform.OS === 'android' ? 'ANDROID' : 'MOBILE', link: false } });
  }

  async completeGoogleSignIn(ticket: string, proof: string): Promise<AuthSession> {
    const session = await this.request<AuthSession>('/auth/google/exchange', { body: { ticket, proof } });
    this.setAccessToken(session.accessToken);
    return session;
  }

  async login(username: string, password: string): Promise<AuthSession> {
    const session = await this.request<AuthSession>('/auth/login', {
      body: { username: username.trim(), password },
    });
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
  }): Promise<AuthSession> {
    await this.request('/auth/register', { body: payload });
    return this.login(payload.username, payload.password);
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
    return rows.map(enrichListing);
  }

  getCourtAvailability(groupId: string, slotStart: string): Promise<BookingCourtAvailability> {
    const q = new URLSearchParams({ slotStart }).toString();
    return this.request(`/listings/${encodeURIComponent(groupId)}/court-availability?${q}`);
  }

  getDynamicPriceQuote(groupId: string, slotStart: string): Promise<PriceQuote> {
    const q = new URLSearchParams({ groupId, slotStart }).toString();
    return this.request(`/pricing/quote?${q}`);
  }

  // ==================== CUSTOMER BOOKING & PAYMENTS ====================
  holdCourtSlot(payload: {
    groupId: string;
    slotStart: string;
    userId: string;
    priceLockToken: string;
    idempotencyKey: string;
    unitId?: string;
  }): Promise<HoldSlotResult> {
    return this.request('/bookings/hold', { body: payload });
  }

  getCheckoutProviders(groupId: string): Promise<CheckoutProvider[]> {
    return this.request(`/payments/providers?groupId=${encodeURIComponent(groupId)}`);
  }

  createVietQrPayment(payload: {
    reservationId: string;
    amount: number;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    needVatInvoice?: boolean;
    vatCompanyName?: string;
    vatTaxCode?: string;
    bookingNote?: string;
  }): Promise<{ payload?: string }> {
    return this.request('/payments/vietqr/create', { body: payload });
  }

  createMoMoPayment(payload: {
    reservationId: string;
    amount: number;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    needVatInvoice?: boolean;
    vatCompanyName?: string;
    vatTaxCode?: string;
    bookingNote?: string;
  }): Promise<MoMoPaymentSession> {
    return this.request('/payments/momo/create', { body: payload });
  }

  createVnPayPayment(payload: {
    reservationId: string;
    amount: number;
    customerName?: string;
    customerPhone?: string;
    customerEmail?: string;
    needVatInvoice?: boolean;
    vatCompanyName?: string;
    vatTaxCode?: string;
    bookingNote?: string;
  }): Promise<{ paymentUrl?: string }> {
    return this.request('/payments/vnpay/create-payment', { body: payload });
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

  createVietQrBalance(reservationId: string): Promise<BookingPaymentStatus> {
    return this.request(`/payments/vietqr/balance/${encodeURIComponent(reservationId)}`, {
      body: {},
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

  requestAccountVerification(
    channel: 'EMAIL' | 'PHONE',
    targetValue?: string
  ): Promise<AccountVerificationChallenge> {
    return this.request('/account/verification/request', {
      body: { channel, targetValue: targetValue?.trim() || undefined },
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

  createManagedGroup(payload: {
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
    checkinMode: 'QR_STAFF' | 'PIN_COUNTER' | 'MANUAL';
  }): Promise<{ id: string }> {
    return this.request('/inventory/groups', { body: payload });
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

  getVenueOrders(tenantId: string): Promise<LessorBookingOrder[]> {
    return this.request(`/checkins/orders?tenantId=${encodeURIComponent(tenantId)}`);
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

  recordPartnerPayout(payload: {
    tenantId: string;
    amount: number;
    bankTransferRef: string;
    settlementPeriodLabel?: string;
    note?: string;
  }): Promise<{ journalId: string; disbursedAmount: number; remainingPayableAfter: number }> {
    return this.request('/finance/settlements/payout', { body: payload });
  }

  issueVatInvoice(
    bookingId: string,
    payload: { invoiceNumber: string; companyName?: string; taxCode?: string; note?: string }
  ): Promise<{ bookingId: string; invoiceNumber: string }> {
    return this.request(`/finance/vat-invoices/${encodeURIComponent(bookingId)}/issue`, {
      body: payload,
    });
  }

  getVietQrReviewQueue(): Promise<VietQrReviewItem[]> {
    return this.request('/payments/vietqr/review');
  }

  closeVietQrReview(id: string, note: string): Promise<void> {
    return this.request(`/payments/vietqr/review/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: { note },
    });
  }

  queryVnPayTransaction(payload: { txnRef: string; orderInfo?: string }): Promise<VnPayQueryDrResult> {
    return this.request('/payments/vnpay/querydr', { body: payload });
  }

  refundVnPayTransaction(payload: {
    txnRef: string;
    amountVnd: number;
    transactionType: '02' | '03';
    createdBy: string;
    orderInfo?: string;
  }): Promise<VnPayRefundResult> {
    return this.request('/payments/vnpay/refund', { body: payload });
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

  fetchAdminUsers(q?: string, status?: string): Promise<AdminUserAccount[]> {
    const params = new URLSearchParams();
    if (q?.trim()) params.set('q', q.trim());
    if (status && status !== 'ALL') params.set('status', status);
    const qs = params.toString() ? `?${params.toString()}` : '';
    return this.request(`/admin/users${qs}`);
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
}

export const mobileApiClient = new MobileApiClient();
