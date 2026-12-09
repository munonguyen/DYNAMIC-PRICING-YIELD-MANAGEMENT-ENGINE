import type { CourtFormatOption, CourtPlayProfile } from '@/data/courtFormats';
export type { CourtFormatOption, CourtPlayProfile };

export type RoleCode = 'USER' | 'MANAGER' | 'STAFF' | 'ACCOUNTANT' | 'ADMIN' | 'MODERATOR';

export type MobileTabId =
  | 'home'
  | 'courts'
  | 'schedule'
  | 'lessors'
  | 'community'
  | 'account'
  | 'portal';

export type MobileModalScreenId =
  | 'courtDetail'
  | 'checkout'
  | 'chat'
  | 'pricingStudio'
  | 'login';

export type CheckoutProvider = 'PAYOS';
export type BalancePaymentMode =
  | 'AT_VENUE'
  | 'DIRECT_OPTIONAL'
  | 'FULL_PREPAY'
  | 'ONLINE_REQUIRED'
  | 'ONLINE_OPTIONAL';
export type CheckinVerificationMode = 'QR_STAFF' | 'PIN_COUNTER' | 'QR_AND_PIN' | 'MANUAL';
export type AccountTabId = 'PAYMENTS' | 'BOOKINGS' | 'NOTIFICATIONS' | 'PROFILE' | 'SETTINGS';

export interface RoleGrant {
  roleCode: RoleCode;
  scope: 'PLATFORM' | 'TENANT';
  tenantId?: string | null;
}

export interface AuthSession {
  accessToken: string;
  expiresAt: string;
  userId: string;
  username: string;
  email: string;
  fullName: string;
  managedProviderId?: string | null;
  roles: RoleGrant[];
}

export interface SportTypeItem {
  id: number;
  code: string;
  name: string;
  status?: string;
  icon?: string;
}

export interface SlotListingQuote {
  slotStart: string;
  slotEnd: string;
  totalCapacity: number;
  availableCourts: number;
  currentDynamicPrice: number;
  timePeriod?: 'MORNING' | 'AFTERNOON' | 'EVENING';
  occupancyPct?: number;
  demandTag?: 'OFF_PEAK' | 'STANDARD' | 'PRIME_SURGE' | 'SOLD_OUT';
}

export interface CourtMediaItem {
  mediaId: string;
  groupId: string;
  url: string;
  caption?: string;
  sourceType?: string;
  isCover: boolean;
  displayOrder?: number;
}

export interface CourtServiceOption {
  id: string;
  sportCode: string;
  category: 'DRINKS' | 'EQUIPMENT' | 'SUPPORT' | 'FACILITY';
  name: string;
  description: string;
  unitLabel: string;
  unitPrice: number;
  maxQty: number;
  imageUrl: string;
  popular?: boolean;
  enabled?: boolean;
}

export interface VenueProviderInfo {
  providerId: string;
  providerName: string;
  badge: string;
  city: string;
  district: string;
  verified: boolean;
  yearsPartner: number;
  responseRatePct: number | null;
  responseTimeLabel: string;
  totalManagedCourts: number;
  commissionRatePct: number;
  followersCount?: number;
  followingCount?: number;
  onlineStatusLabel?: string;
  joinedLabel?: string;
  legalEntityType?: string;
  voucherLabel?: string;
  shopSlogan?: string;
  platformGuarantee: string;
}

export interface PublishedListing {
  balancePaymentMode?: BalancePaymentMode;
  maxAdvanceDays?: number;
  allowNextMonthBooking?: boolean;
  maxDurationHours?: number;
  groupId: string;
  groupCode: string;
  groupName: string;
  tenantId: string;
  venueName: string;
  venueAddress: string;
  city: string;
  district: string;
  sportCode: string;
  sportName: string;
  basePrice: number;
  minPrice: number;
  maxPrice: number;
  depositPercent: number;
  slotMinutes: number;
  checkinMode: CheckinVerificationMode;
  imageUrl?: string;
  galleryMedia?: CourtMediaItem[];
  published?: boolean;
  staffChatEnabled?: boolean;
  totalUnits?: number;
  addOnServices?: CourtServiceOption[];
  rating?: number;
  avgRating?: number;
  reviewCount?: number;
  description?: string;
  specs?: VenueModelSpec;
  acceptedPaymentProviders?: CheckoutProvider[];
  surface?: string;
  lighting?: string;
  amenities?: string[];
  rentalMode?: 'FIXED_SLOT' | 'METERED';
  playProfile?: CourtPlayProfile | null;
  provider: VenueProviderInfo;
  upcomingSlots: SlotListingQuote[];
}

export interface PricingAudit {
  basePrice: number;
  timeMultiplier: number;
  matrixMultiplier: number;
  contextMultiplier: number;
  rawPrice: number;
  clampedPrice: number;
  occupancyPercentage: number;
  leadHours: number;
  calculatedAt: string;
}

export interface PriceQuote {
  groupId: string;
  slotStart: string;
  slotEnd: string;
  durationSlots?: number;
  currentPrice: number;
  priceLockToken: string;
  tokenJti: string;
  kid?: string;
  expiresAt: string;
  audit?: PricingAudit;
}

export interface VenueModelSpec {
  environmentType?: 'INDOOR' | 'COVERED_DOME' | 'OUTDOOR' | string;
  surfaceType?: string | null;
  lightingType?: string | null;
  ceilingHeightM?: string | null;
  amenities?: string[];
  overviewNote?: string | null;
}

export interface FloorLandmark {
  id: string;
  type: string;
  label: string;
  xCm: number;
  yCm: number;
  widthCm: number;
  lengthCm: number;
}

export interface CourtFloorPlacement {
  unitId: string;
  label: string;
  xCm: number;
  yCm: number;
  widthCm: number;
  lengthCm: number;
  zoneName?: string | null;
  surfaceSpec?: string | null;
  features?: string[] | null;
  positionNote?: string | null;
}

export interface CourtFloorDraft {
  widthCm: number;
  lengthCm: number;
  placements: CourtFloorPlacement[];
  version: number;
  archetype?: string;
  venueModel?: VenueModelSpec | null;
  landmarks?: FloorLandmark[] | null;
}

export interface CourtFloorLayout extends CourtFloorDraft {
  groupId: string;
}

export interface CourtFloorUnit {
  id: string;
  unitNumber: string;
}

export interface VenueMasterFloor {
  title: string;
  widthCm: number;
  lengthCm: number;
  courts: {
    placement: CourtFloorPlacement & { rotationDeg: number; modelCode?: string | null };
    unit: CourtFloorUnit & { groupId: string; sportCode: string; sportName: string };
  }[];
  landmarks: FloorLandmark[];
}

export interface BookingCourtAvailability {
  masterFloor?: VenueMasterFloor | null;
  layout: CourtFloorLayout | null;
  courts: (CourtFloorUnit & { status: 'AVAILABLE' | 'TAKEN' | 'UNAVAILABLE' })[];
}

export interface HoldSlotResult {
  bookingId: string;
  reservationId: string;
  unitId: string;
  unitNumber: string;
  groupId: string;
  slotStart: string;
  slotEnd?: string;
  durationSlots?: number;
  userId: string;
  lockedPrice: number;
  depositAmount: number;
  balancePaymentMode?: BalancePaymentMode;
  status: 'HELD' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW' | 'EXPIRED';
  holdExpiresAt: string;
  qrToken?: string;
}

export interface BankTransferDetails {
  bankCode: string;
  bankName: string;
  bankAccount: string;
  virtualAccount: string;
  accountName: string;
  content: string;
}

export interface BookingPaymentStatus {
  lockedPrice?: number;
  paidAtVenue?: number;
  reservationId: string;
  reservationStatus: string;
  paymentStatus:
  | 'NOT_STARTED'
  | 'PENDING'
  | 'FAILED'
  | 'VERIFIED'
  | 'NO_DEPOSIT'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'UNVERIFIED'
  | 'REVIEW_REQUIRED'
  | 'REFUND_PENDING'
  | 'REFUNDED';
  paidAmount: number;
  remainingAtVenue: number;
  requestedAmount: number | null;
  provider: CheckoutProvider | null;
  providerReference: string | null;
  verifiedAt: string | null;
  paymentUrl?: string | null;
  paymentQr: {
    payload: string;
    holdUntil: string;
    sandbox: boolean;
    transfer: BankTransferDetails | null;
  } | null;
  balancePayment: {
    state: 'AVAILABLE' | 'PENDING' | 'REVIEW_REQUIRED';
    amount: number;
    reference: string | null;
    provider?: CheckoutProvider | null;
    availableProviders?: CheckoutProvider[];
    paymentUrl?: string | null;
    qr: BookingPaymentStatus['paymentQr'];
  } | null;
}

export interface CheckoutContactProfile {
  fullName: string;
  phone: string | null;
  email: string;
  phoneVerified: boolean;
  emailVerified: boolean;
  phoneOtpAvailable: boolean;
  emailOtpAvailable: boolean;
}

export interface VerifiedCheckoutContact {
  reservationId: string;
  channel: 'EMAIL' | 'PHONE';
  targetValue: string;
  verifiedAt: string;
  validUntil: string;
}

export interface CancelBookingResult {
  reservationId: string;
  status: string;
  depositAmount: number;
  refundAmount: number;
  forfeitedAmount: number;
  appliedRefundPercent: number;
  venueInitiated: boolean;
  cancelledAt: string;
}

export interface MyTicketRecord {
  reservationId: string;
  venueName: string;
  venueAddress: string;
  groupName: string;
  unitNumber: string;
  slotStart: string;
  slotEnd: string;
  status: 'HELD' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW' | 'EXPIRED';
  lockedPrice: number;
  depositAmount: number;
  paidOnlineAmount: number;
  remainingAtVenue: number;
  contactEmail?: string | null;
  qrJti?: string | null;
  qrToken?: string | null;
  qrExpiresAt?: string | null;
  checkinMode?: CheckinVerificationMode | null;
  checkinPinCode?: string | null;
  rentalMode?: 'FIXED_SLOT' | 'METERED' | null;
  meteredHourlyRateVnd?: number | null;
  meteredBillingIncrementMinutes?: number | null;
  meteredMinimumBillableMinutes?: number | null;
  paymentProvider?: CheckoutProvider | null;
  providerReference?: string | null;
  paidAt?: string | null;
}

export interface CustomerScheduleBooking {
  reservationId: string;
  venueName: string;
  venueAddress: string | null;
  groupName: string;
  unitNumber: string;
  slotStart: string;
  slotEnd: string;
  status: MyTicketRecord['status'];
  holdExpiresAt: string | null;
}

export interface CustomerSchedule {
  weekStart: string;
  bookings: CustomerScheduleBooking[];
}

export interface AccountProfile {
  id: string;
  username: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  status: string;
  emailVerified: boolean;
  emailVerifiedAt: string | null;
  phoneVerified: boolean;
  phoneVerifiedAt: string | null;
  emailTicketEnabled: boolean;
  emailReceiptEnabled: boolean;
  inAppNotificationsEnabled: boolean;
  defaultCheckinNote: string | null;
  lastLoginAt: string | null;
  roles: RoleGrant[];
}

export interface AccountVerificationChallenge {
  challengeId: string;
  channel: 'EMAIL' | 'PHONE';
  maskedTarget: string;
  expiresInSeconds: number;
  deliveredViaExternalChannel: boolean;
  deliveryMessage: string;
  sandboxHintOtp?: string | null;
}

export interface AccountNotificationItem {
  id: string;
  category: string;
  title: string;
  body: string;
  reservationId?: string | null;
  targetTab?: AccountTabId | null;
  read: boolean;
  readAt?: string | null;
  createdAt: string;
}

export interface AccountNotificationFeed {
  items: AccountNotificationItem[];
  unreadCount: number;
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

export interface LessorBookingOrder {
  orderId: string;
  reservationId: string;
  providerId: string;
  groupId: string;
  groupName: string;
  venueName: string;
  sportName: string;
  unitNumber: string;
  slotLabel: string;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  courtPrice: number;
  addOnTotal: number;
  paidEscrow: number;
  remainingAtVenue: number;
  paymentGateway: string;
  checkinMode?: CheckinVerificationMode;
  checkinPin?: string;
  pinHint?: string;
  status: 'CONFIRMED' | 'HELD' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';
  createdAtLabel: string;
  slotStart?: string;
  slotEnd?: string | null;
}

export interface PhysicalCourtUnit {
  id: string;
  groupId: string;
  unitNumber: string;
  status: 'ACTIVE' | 'MAINTENANCE' | 'RETIRED';
  createdAt?: string;
}

export interface VenueCourtSnapshot {
  tenantId: string;
  updatedAt: string;
  today: string;
  courts: {
    id: string;
    groupId: string;
    groupName: string;
    unitNumber: string;
    status: 'RENTED' | 'AWAITING_CHECK_IN' | 'PAYMENT_HOLD' | 'AVAILABLE' | 'UNAVAILABLE';
    reservationId: string | null;
  }[];
  bookings: LessorBookingOrder[];
  layouts: CourtFloorLayout[];
}

export interface VenueOperationsSnapshot {
  updatedAt: string;
  today: string;
  revenue: { today: number; week: number; month: number };
  counterRevenue?: { today: number; week: number; month: number };
  totalRevenue?: { today: number; week: number; month: number };
  activity: { day: string; scheduled: number; arrivals: number }[];
}

export interface CheckInHistoryItem {
  checkInId: string;
  reservationId: string;
  orderId: string;
  groupId: string;
  groupName: string;
  groupCheckinMode: string;
  unitNumber: string;
  customerName: string;
  customerPhoneLast4: string;
  method: string;
  qrJti?: string | null;
  scannedByName: string;
  slotStart: string;
  scannedAt: string;
}

export interface QrInspectResult {
  valid: boolean;
  verdictCode: string;
  verdictMessage: string;
  signatureValid: boolean;
  notExpired: boolean;
  venueMatched: boolean;
  unusedAntiReplay: boolean;
  reservationId?: string | null;
  orderId?: string | null;
  unitNumber?: string | null;
  groupName?: string | null;
  slotLabel?: string | null;
  customerName?: string | null;
  customerPhoneMasked?: string | null;
  totalPrice?: number;
  paidAmount?: number;
  remainingAtVenue?: number;
  status?: string | null;
}

export interface CheckInResult {
  checkInId: string;
  reservationId: string;
  tenantId: string;
  method: string;
  reservationStatus: string;
  scannedAt: string;
}

export interface AnalyticsDashboardData {
  scope: string;
  tenantId: string | null;
  dataSource: string;
  queryLatencyMs: number;
  indexedDocuments: number;
  grossRevenue: number;
  escrowHeld: number;
  commissionAmount: number;
  withdrawableBalance: number;
  totalBookings: number;
  pendingCheckins: number;
  avgOccupancyPct: number;
  dailyRevenue: {
    dateIso: string;
    dayLabel: string;
    courtRevenue: number;
    serviceRevenue: number;
    bookingsCount: number;
    occupancyPct: number;
  }[];
  courtPerformance: {
    groupId: string;
    groupName: string;
    sportCode: string;
    sportName: string;
    bookingsCount: number;
    occupancyPct: number;
    totalRevenue: number;
  }[];
}

export interface PartnerEscrowWallet {
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  legalEntityName: string;
  taxCode: string;
  bankCode: string;
  bankName?: string;
  maskedBankAccountNumber: string;
  bankAccountHolder: string;
  bankVerified?: boolean;
  bankVerifiedAt?: string | null;
  directTransferEnabled?: boolean;
  acceptedPaymentProviders?: CheckoutProvider[];
  commissionRatePct: number;
  commissionBasis: string;
  completedOrders: number;
  confirmedOrders: number;
  grossGmv: number;
  onlineEscrowCollected: number;
  realizedCommissionDeducted: number;
  accruedCommissionPending: number;
  grossPartnerPayable: number;
  alreadyDisbursed: number;
  heldBalance?: number;
  reservedBalance?: number;
  commissionDebt?: number;
  withdrawableBalance: number;
  pendingRequests: {
    requestId: string;
    requestCode: string;
    requestedAmount: number;
    note: string;
    status: string;
    requestedAt: string;
  }[];
  settlementHistory: {
    settlementId: string;
    settlementCode: string;
    periodLabel: string;
    disbursedAmount: number;
    bankTransferRef: string;
    status: string;
    disbursedAt: string;
  }[];
  bankKycRequests?: TenantBankKycRequestItem[];
}

export interface ReconciliationSummary {
  tenantId: string | null;
  fromTime: string;
  toTime: string;
  totalGatewayDebits: number;
  totalEscrowCredits: number;
  totalPlatformCommission: number;
  totalVenuePayable: number;
  totalCustomerRefunds: number;
  totalCustomerRefundsPending: number;
  totalForfeitedDeposits: number;
  doubleEntryBalanced: boolean;
}

export interface PayOsReviewItem {
  id: string;
  orderCode: number;
  reservationId: string | null;
  reference: string;
  amount: number;
  reason: string;
  receivedAt: string;
}

export interface PlatformRevenueReport {
  totalActiveOrders: number;
  completedOrders: number;
  confirmedOrders: number;
  cancelledOrders: number;
  noShowOrders: number;
  vatInvoiceRequiredCount: number;
  vatInvoiceIssuedCount: number;
  grossMerchandiseValue: number;
  onlineEscrowCollected: number;
  realizedPlatformRevenue: number;
  accruedConfirmedCommission: number;
  grossSystemRevenue: number;
  effectiveTakeRatePct: number;
  estimatedVatPayable: number;
  netPlatformRevenueAfterVat: number;
  taxTreatmentStatus?: string;
  taxTreatmentNote?: string;
  remainingPartnerPayable: number;
  doubleEntryBalanced: boolean;
  partnerSettlements: {
    tenantId: string;
    tenantName: string;
    taxCode: string;
    bankCode: string;
    bankAccountNumber: string;
    bankAccountHolder: string;
    grossGmv: number;
    onlineEscrowCollected: number;
    alreadyDisbursed: number;
    remainingPayable: number;
  }[];
  pendingPayoutRequests: {
    requestId: string;
    requestCode: string;
    tenantId: string;
    tenantName: string;
    requestedAmount: number;
    note: string;
    status: string;
    requestedAt: string;
    bankCode?: string;
    bankAccountNumber?: string;
  }[];
  orderRows: {
    reservationId: string;
    bookingId?: string | null;
    orderCode: string;
    tenantName: string;
    groupName: string;
    unitNumber: string;
    customerName: string;
    status: string;
    grossOrderAmount: number;
    onlinePaid: number;
    platformCommissionAmount: number;
    paymentProvider: string;
    needVatInvoice: boolean;
    vatCompanyName: string;
    vatTaxCode: string;
    vatInvoiceIssued: boolean;
    vatInvoiceNumber: string;
  }[];
}

export interface AdminCommissionRule {
  id: string;
  tenantName: string;
  sportName: string;
  ratePercent: number;
  commissionBasis: string;
  effectivePeriod: string;
  status: string;
}

export interface AdminLedgerEntry {
  entryId: string;
  journalId: string;
  tenantName: string;
  accountCode: string;
  entryType: string;
  direction: string;
  amount: number;
  occurredAt: string;
}

export interface AdminTenantOverview {
  id: string;
  code: string;
  name: string;
  address: string;
  phone: string;
  checkinMode: string;
  staffChatEnabled: boolean;
  status: string;
  groupCount: number;
  publishedGroupCount: number;
  unitCount: number;
  reservationCount: number;
  grossRevenueVnd: number;
  commissionRatePercent: number;
}

export interface AdminUserAccount {
  id: string;
  username: string;
  email: string;
  fullName: string;
  phone: string;
  status: string;
  createdAt: string;
  roles: RoleGrant[];
}

export interface AdminRbacMatrix {
  permissions: { code: string; description: string }[];
  roles: {
    id: number;
    code: RoleCode;
    name: string;
    scope: string;
    userCount: number;
    permissionCodes: string[];
  }[];
}

export interface AdminAuditLogEntry {
  auditId: string;
  actorUsername: string;
  actorRole: string;
  tenantName: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
}

export interface LessorApplicationRecord {
  id: string;
  referenceCode: string;
  businessType: string;
  legalEntityName: string;
  representativeFullName: string;
  maskedCccdNumber: string;
  taxCode: string;
  venueName: string;
  venueAddress: string;
  city: string;
  district: string;
  sportCodes: string;
  totalCourts: number;
  bankCode: string;
  maskedBankAccountNumber: string;
  bankAccountHolder: string;
  riskScore: number;
  validationSummary: string;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  provisionedTenantId?: string | null;
  reviewNote?: string | null;
  createdAt: string;
}

export interface SimulationResult {
  totalSimulatedUsers: number;
  simulationDays: number;
  totalCourts: number;
  fixedPricing: {
    totalBookings: number;
    occupancyRate: number;
    totalRevenue: number;
    revPar: number;
  };
  dynamicPricing: {
    totalBookings: number;
    occupancyRate: number;
    totalRevenue: number;
    revPar: number;
  };
  revenueUpliftPct: number;
  revParUpliftPct: number;
  summaryMessage: string;
}

export interface ChatAttachedCourtCard {
  groupId: string;
  groupName: string;
  venueName: string;
  sportName: string;
  minPrice: number;
  maxPrice: number;
  depositPercent: number;
  availableCourts: number;
}

export interface PersonalUserNotification {
  id: string;
  kind: 'TICKET_QR' | 'PAYMENT' | 'HOLD_TIMER';
  title: string;
  body: string;
  timestampLabel: string;
  isNew: boolean;
}

export interface VenueAnnouncement {
  id: string;
  venueName: string;
  city: string;
  audience: 'ALL_USERS' | 'USER' | 'VIP';
  category: 'WEATHER_OPS' | 'VIP_PERK' | 'MAINTENANCE' | 'SYSTEM_UPDATE';
  severity: 'IMPORTANT' | 'INFO' | 'POSITIVE';
  title: string;
  summary: string;
  effectiveWindow: string;
  publishedAt: string;
}

export interface NewsArticleItem {
  id: string;
  categoryLabel: string;
  title: string;
  sapo: string;
  authorName: string;
  publishedDate: string;
  readMinutes: number;
  bodyParagraphs: string[];
}

export interface TopUserRankItem {
  rank: number;
  fullName: string;
  city: string;
  favoriteSport: string;
  tierLabel: 'Diamond' | 'Platinum' | 'Gold';
  points: number;
  onTimeCheckInRate: number;
}

export interface TopLessorRankItem {
  rank: number;
  providerId: string;
  venueName: string;
  city: string;
  rating: number;
  occupancyPct: number;
  completedSessions: number;
}

export interface EditorialSection {
  heading?: string;
  paragraphs?: string[];
  body?: string;
}

export interface EditorialArticle {
  id: string;
  slug: string;
  category?: string;
  categoryLabel: string;
  title: string;
  sapo: string;
  authorName: string;
  authorRole?: string;
  publishedDate: string;
  readMinutes: number;
  coverImageUrl?: string;
  imageCaption?: string;
  featured?: boolean;
  pullQuote?: string;
  keyTakeaways?: string[];
  sections?: EditorialSection[];
}

export interface CommunityPostItem {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  authorRole?: string;
  postType: 'RECRUIT_PLAYERS' | 'MATCH_REVIEW' | 'DISCUSSION' | 'GEAR_SWAP' | string;
  sportCode?: string;
  title: string;
  body: string;
  districtArea?: string;
  playTimeText?: string;
  skillLevel?: string;
  slotsNeeded?: number;
  slotsFilled?: number;
  matchOpen?: boolean;
  linkedGroupId?: string;
  linkedGroupName?: string;
  linkedGroupVenueName?: string;
  mediaUrls?: string[];
  likeCount: number;
  fireCount: number;
  loveCount: number;
  commentCount: number;
  viewerReaction?: string | null;
  publishedAt?: string;
  createdAt?: string;
}

export interface CommunityCommentItem {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface PublicRankingsResponse {
  period: 'WEEK' | 'MONTH' | 'ALL_TIME' | string;
  since?: string;
  until?: string;
  players: {
    userId?: string;
    name?: string;
    fullName?: string;
    displayName?: string;
    bookings?: number;
    checkIns?: number;
    minutes?: number;
    favoriteSport?: string;
  }[];
  venues: {
    venueId: string;
    name: string;
    bookings: number;
    checkIns: number;
    groupIds?: string[];
  }[];
}

export interface EligibleBookingForReview {
  reservationId: string;
  groupId: string;
  groupName: string;
  unitNumber: string;
  slotStart: string;
  status: string;
  alreadyReviewed: boolean;
  existingReviewId?: string | null;
}

export interface CourtReviewItem {
  id: string;
  reservationId?: string | null;
  groupId?: string;
  groupName?: string;
  unitNumber?: string | null;
  authorName: string;
  authorDisplayName?: string;
  rating: number;
  overallRating?: number;
  surfaceRating?: number;
  lightingRating?: number;
  serviceRating?: number;
  quickTags?: string[];
  comment: string;
  commentText?: string;
  sportName?: string;
  lessorReply?: string | null;
  lessorRepliedAt?: string | null;
  helpfulCount?: number;
  viewerHelpful?: boolean;
  createdAt: string;
}

export interface CommunityReactionResult {
  postId: string;
  likeCount: number;
  fireCount: number;
  loveCount: number;
  hahaCount?: number;
  wowCount?: number;
  sadCount?: number;
  angryCount?: number;
  viewerReaction?: string | null;
}

export interface CommissionDebtQrResult {
  reference: string;
  amount: number;
  payload: string;
  expiresAt: string;
  sandbox: boolean;
}

export interface PendingSettlementDispute {
  reservationId: string;
  reason: string;
  openedAt: string;
}

export interface TenantBankKycRequestItem {
  id: string;
  requestCode: string;
  tenantId: string;
  tenantName: string;
  submittedByName?: string;
  bankCode: string;
  bankName?: string;
  maskedBankAccountNumber: string;
  bankAccountHolder: string;
  representativeName: string;
  maskedRepresentativeCccd?: string;
  taxCode?: string | null;
  holderMatchScore?: number;
  autoCheckFlags?: string[];
  status: 'PENDING_KYC_VERIFY' | 'APPROVED' | 'REJECTED' | string;
  reviewNote?: string | null;
  createdAt: string;
}

export interface PersonalIdentityKycItem {
  id: string;
  submissionCode: string;
  userId: string;
  username: string;
  fullName: string;
  maskedCccdNumber: string;
  dateOfBirth?: string | null;
  riskFlags?: string[];
  status: 'PENDING_KYC_VERIFY' | 'VERIFIED' | 'REJECTED' | string;
  reviewNote?: string | null;
  createdAt: string;
}

export interface ModerationReportItem {
  id: string;
  targetType: 'POST' | 'COMMENT' | 'REVIEW' | string;
  targetId: string;
  reporterName: string;
  targetAuthorName?: string | null;
  targetExcerpt?: string | null;
  reasonCode: string;
  details?: string | null;
  status: 'OPEN' | 'RESOLVED_ACTIONED' | 'DISMISSED' | string;
  createdAt: string;
}

export interface ModerationDashboardOverview {
  pendingPostCount: number;
  heldCommentCount: number;
  openReportCount: number;
  activeKeywordCount: number;
  mutedUserCount: number;
  pendingPosts: CommunityPostItem[];
  flaggedComments: CommunityCommentItem[];
  openReports: ModerationReportItem[];
}

export interface ModerationKycOverview {
  pendingBankKycCount: number;
  pendingIdentityKycCount: number;
  pendingPartnerAppCount: number;
  bankKycRequests: TenantBankKycRequestItem[];
  identityKycSubmissions: PersonalIdentityKycItem[];
}

export interface OperatingHoursWindow {
  dayOfWeek: number;
  opensAt: string;
  closesAt: string;
  closesNextDay: boolean;
}

export interface ResourceGroupDetail {
  id: string;
  code?: string;
  name?: string;
  timezone: string;
  slotMinutes: number;
  operatingHours?: OperatingHoursWindow[];
}

export interface CommissionAuditEntry {
  ledgerEntryId: string;
  journalId: string;
  reservationId?: string | null;
  bookingId?: string | null;
  tenantId: string;
  eventType: string;
  idempotencyKey: string;
  recognizedAt: string;
  serviceAt?: string | null;
  direction: 'CREDIT' | 'DEBIT' | string;
  amount: number;
  currency: string;
  commissionBasisAmount?: number | null;
  commissionRatePct?: number | null;
  commissionSnapshotStatus: 'FROZEN_BOOKING_SNAPSHOT' | 'LEGACY_JOURNAL_ONLY' | string;
  taxTreatmentCode: string;
}

export interface CommissionAuditResponse {
  tenantId?: string | null;
  fromTime: string;
  toTime: string;
  totalEntries: number;
  journalCount: number;
  commissionCredits: number;
  commissionDebits: number;
  netCommissionRevenue: number;
  unbalancedJournalCount: number;
  page: number;
  size: number;
  hasMore: boolean;
  taxTreatmentStatus: string;
  taxTreatmentNote: string;
  entries: CommissionAuditEntry[];
}
