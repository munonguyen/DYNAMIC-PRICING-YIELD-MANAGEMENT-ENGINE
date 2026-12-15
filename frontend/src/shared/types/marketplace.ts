export type RoleCode = 'USER' | 'MANAGER' | 'STAFF' | 'ACCOUNTANT' | 'ADMIN' | 'MODERATOR';

export interface SportTypeItem {
  id: number;
  code: string;
  name: string;
  status: string;
}

export interface SlotListingQuote {
  slotStart: string;
  slotEnd: string;
  totalCapacity: number;
  availableCourts: number;
  currentDynamicPrice: number;
  timeLabel?: string;
  timePeriod?: 'MORNING' | 'AFTERNOON' | 'EVENING';
  occupancyPct?: number;
  demandTag?: 'OFF_PEAK' | 'STANDARD' | 'PRIME_SURGE' | 'SOLD_OUT';
}

export interface VenueProviderInfo {
  providerId: string;
  providerName: string;
  badge: string;
  city: string;
  district: string;
  verified: boolean;
  yearsPartner: number;
  responseRatePct: number;
  responseTimeLabel: string;
  totalManagedCourts: number;
  commissionRatePct: number; // Platform commission rate (%)
  platformGuarantee: string;
  followersCount?: number;
  followingCount?: number;
  onlineStatusLabel?: string;
  joinedLabel?: string;
  legalEntityType?: string;
  coverImageUrl?: string;
  shopSlogan?: string;
  voucherLabel?: string;
}

export interface CourtSpecsInfo {
  surface: string;
  lighting: string;
  dimensions: string;
  roofType?: string;
  amenities: string[];
  highlights?: string[];
  venueRules?: string;
}

export type CourtServiceCategory = 'DRINKS' | 'EQUIPMENT' | 'SUPPORT' | 'FACILITY';

export interface CourtServiceOption {
  id: string;
  sportCode: string;
  category: CourtServiceCategory;
  name: string;
  description: string;
  unitLabel: string;
  unitPrice: number;
  maxQty: number;
  imageUrl: string;
  popular?: boolean;
  enabled?: boolean;
}

export interface SelectedCourtServiceItem {
  service: CourtServiceOption;
  quantity: number;
}

export interface CourtMediaItem {
  mediaId: string;
  groupId: string;
  url: string;
  fileName?: string;
  contentType?: string;
  fileSizeBytes?: number;
  caption?: string;
  sourceType?: 'LOCAL_DISK' | 'STATIC_ASSET' | 'CLIENT_PREVIEW' | string;
  isCover: boolean;
  displayOrder?: number;
  createdAt?: string;
}

export type CheckinVerificationMode = 'QR_STAFF' | 'PIN_COUNTER' | 'QR_AND_PIN' | 'MANUAL';

export interface ListingSlotSummary {
  openSlotCount: number;
  morningOpenCount: number;
  afternoonOpenCount: number;
  eveningOpenCount: number;
  maxAvailableCourts: number;
  lowestUpcomingPrice?: number | null;
  nextSlotStart?: string | null;
  nextSlotEnd?: string | null;
  nextSlotAvailable: number;
  nextSlotPrice?: number | null;
}

export interface CourtFormatOption {
  code: string; sportCode: string; labelVi: string; labelEn: string;
  playersPerSide: number; simultaneousPlayers: number; sourceUrl: string; aliases: string[];
}
export interface CourtPlayProfile {
  groupId: string; sportCode: string; version: number; configured: boolean;
  formatCodes: string[]; formats: CourtFormatOption[]; simultaneousPlayerCounts: number[];
}
export interface CourtDiscoveryFilters { formatCode?: string; players?: number; rentalMode?: 'FIXED_SLOT' | 'METERED' }

export interface PublishedListing {
  playProfile?: CourtPlayProfile;
  rentalMode?: 'FIXED_SLOT' | 'METERED';
  meteredHourlyRateVnd?: number | null;
  meteredBillingIncrementMinutes?: number | null;
  meteredMinimumBillableMinutes?: number | null;
  totalUnits?: number;
  staffChatEnabled?: boolean;
  groupId: string;
  groupCode: string;
  groupName: string;
  tenantId: string;
  venueName: string;
  venueAddress: string;
  city: string;
  district: string;
  venueLatitude?: number | null;
  venueLongitude?: number | null;
  locationVerificationStatus?: 'VERIFIED' | 'UNVERIFIED' | 'REVERIFY_REQUIRED' | null;
  sportCode: string;
  sportName: string;
  basePrice: number;
  minPrice: number;
  maxPrice: number;
  depositPercent: number;
  slotMinutes: number;
  checkinMode: CheckinVerificationMode;
  balancePaymentMode?: BalancePaymentMode;
  acceptedPaymentProviders?: CheckoutProvider[];
  imageUrl?: string;
  galleryImages?: string[];
  galleryCaptions?: string[];
  galleryMedia?: CourtMediaItem[];
  architecturalBadge?: string;
  avgRating?: number;
  rating?: number;
  reviewCount?: number;
  slotSummary?: ListingSlotSummary;
  description?: string;
  provider?: VenueProviderInfo;
  specs?: CourtSpecsInfo;
  addOnServices?: CourtServiceOption[];
  published?: boolean;
  upcomingSlots: SlotListingQuote[];
  maxAdvanceDays?: number;
  allowNextMonthBooking?: boolean;
  maxDurationHours?: number;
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
  kid: string;
  expiresAt: string;
  audit: PricingAudit;
}

export interface HoldSlotResult {
  balancePaymentMode?: BalancePaymentMode;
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
  status: 'HELD' | 'CONFIRMED' | 'CANCELLED' | 'COMPLETED' | 'NO_SHOW' | 'EXPIRED';
  holdExpiresAt: string;
  qrToken?: string;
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

export interface QrCodeTicket {
  reservationId: string;
  qrJti: string;
  qrToken: string;
  expiresAt: string;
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

export type PaymentGatewayCode = 'PAYOS';

export type CheckoutProvider = 'PAYOS';

export type BalancePaymentMode = 'AT_VENUE' | 'ONLINE_OPTIONAL' | 'ONLINE_REQUIRED' | 'FULL_PREPAY' | 'DIRECT_OPTIONAL';

export interface BankTransferDetails {
  bankCode: string;
  bankName: string;
  bankAccount: string;
  virtualAccount: string;
  accountName: string;
  content: string;
  lessorBankVerified?: boolean;
  transferMode?: 'DIRECT_TO_VERIFIED_LESSOR' | 'PLATFORM_ESCROW' | string;
  lessorBankCode?: string;
  lessorBankName?: string;
  lessorBankAccount?: string;
  lessorBankHolder?: string;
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

export interface BookingPaymentStatus {
  saga?: import('./paymentSaga').PaymentSagaStatus | null;
  lockedPrice?: number;
  paidAtVenue?: number;
  reservationId: string;
  reservationStatus: string;
  paymentStatus: 'NOT_STARTED' | 'PENDING' | 'FAILED' | 'VERIFIED' | 'NO_DEPOSIT' | 'EXPIRED'
    | 'CANCELLED' | 'UNVERIFIED' | 'REVIEW_REQUIRED' | 'REFUND_PENDING' | 'REFUNDED';
  paidAmount: number;
  remainingAtVenue: number;
  requestedAmount: number | null;
  provider: CheckoutProvider | null;
  providerReference: string | null;
  verifiedAt: string | null;
  paymentQr: { payload: string; holdUntil: string; sandbox: boolean; transfer: BankTransferDetails | null } | null;
  balancePayment: {
    state: 'AVAILABLE' | 'PENDING' | 'REVIEW_REQUIRED';
    amount: number;
    reference: string | null;
    qr: BookingPaymentStatus['paymentQr'];
    provider?: CheckoutProvider | null;
    availableProviders?: CheckoutProvider[];
    paymentUrl?: string | null;
  } | null;
  paymentUrl?: string | null;
}

export type PaymentPlanMode = 'DEPOSIT_ESCROW' | 'FULL_ONLINE' | 'AT_VENUE';

export interface BookingContactDetails {
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  needVatInvoice: boolean;
  vatCompanyName?: string;
  vatTaxCode?: string;
  bookingNote?: string;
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

export interface PaymentReceiptInfo {
  provider: PaymentGatewayCode;
  providerLabel: string;
  providerRef: string;
  paymentType: 'DEPOSIT' | 'FULL_SETTLEMENT';
  paidAmount: number;
  remainingAtVenue: number;
  customerName: string;
  customerPhone: string;
  customerEmail?: string;
  needVatInvoice?: boolean;
  vatCompanyName?: string;
  vatTaxCode?: string;
  note?: string;
  paidAt: string;
}

export interface CheckInResult {
  checkInId: string;
  reservationId: string;
  tenantId: string;
  method: string;
  reservationStatus: string;
  scannedAt: string;
}

export interface SimulationMetrics {
  modelName: string;
  totalBookings: number;
  occupancyRate: number;
  totalRevenue: number;
  revPar: number;
}

export interface SimulationResult {
  totalSimulatedUsers: number;
  simulationDays: number;
  totalCourts: number;
  totalSlotHours: number;
  fixedPricing: SimulationMetrics;
  dynamicPricing: SimulationMetrics;
  revenueUpliftPct: number;
  revParUpliftPct: number;
  summaryMessage: string;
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

export interface QrInspectResult {
  valid: boolean;
  verdictCode:
    | 'VALID_READY'
    | 'INVALID_SIGNATURE'
    | 'REVOKED_OR_MISMATCHED'
    | 'BALANCE_UNPAID'
    | 'EXPIRED'
    | 'WRONG_VENUE'
    | 'ALREADY_USED'
    | 'CANCELLED_OR_NO_SHOW'
    | 'NOT_FOUND';
  verdictMessage: string;
  signatureValid: boolean;
  notExpired: boolean;
  venueMatched: boolean;
  unusedAntiReplay: boolean;
  reservationId?: string | null;
  qrJti?: string | null;
  orderId?: string | null;
  unitNumber?: string | null;
  groupName?: string | null;
  slotLabel?: string | null;
  customerName?: string | null;
  customerPhoneMasked?: string | null;
  customerEmail?: string | null;
  totalPrice?: number;
  paidAmount?: number;
  remainingAtVenue?: number;
  status?: string | null;
  previousScannedAt?: string | null;
}

export interface AuthSession {
  accessToken: string;
  expiresAt: string;
  userId: string;
  username: string;
  email: string;
  fullName: string;
  managedProviderId?: string | null;
  roles: { roleCode: RoleCode; scope: 'PLATFORM' | 'TENANT'; tenantId?: string | null }[];
}

export interface ProvisionedAccountHint {
  username: string;
  passwordHint: string;
  fullName: string;
  roleCode: RoleCode;
  roleLabel: string;
  providerId?: string;
  providerName?: string;
  badgeColor: 'forest' | 'ocean' | 'amber' | 'slate';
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
  addOnSummary?: string;
  addOnTotal: number;
  addOnQuantities?: Record<string, number>;
  paidEscrow: number;
  remainingAtVenue: number;
  paymentGateway: string;
  qrCode: string;
  qrToken?: string;
  qrJti?: string;
  checkinMode?: CheckinVerificationMode;
  checkinPin?: string;
  pinHint?: string;
  pinFailedAttempts?: number;
  status: 'CONFIRMED' | 'HELD' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED';
  createdAtLabel: string;
  dateIso?: string;
  slotHour?: number;
  slotStart?: string;
  slotEnd?: string | null;
}

export interface VenueCourt {
  id: string;
  groupId: string;
  groupName: string;
  unitNumber: string;
  status: 'RENTED' | 'AWAITING_CHECK_IN' | 'PAYMENT_HOLD' | 'AVAILABLE' | 'UNAVAILABLE';
  reservationId: string | null;
}

export interface VenueCourtSnapshot {
  tenantId: string;
  updatedAt: string;
  today: string;
  courts: VenueCourt[];
  bookings: LessorBookingOrder[];
  layouts: CourtFloorLayout[];
  masterFloor?: VenueMasterFloor | null;
  publishedMasterFloor?: VenueMasterFloor | null;
}

export type VenueEnvironmentType = 'INDOOR' | 'COVERED_DOME' | 'OUTDOOR';

export interface VenueModelSpec {
  environmentType?: VenueEnvironmentType | string;
  surfaceType?: string | null;
  lightingType?: string | null;
  ceilingHeightM?: string | null;
  amenities?: string[];
  overviewNote?: string | null;
}

export type FloorLandmarkType =
  | 'ENTRANCE'
  | 'RECEPTION'
  | 'CANTEEN'
  | 'LOCKER'
  | 'PARKING'
  | 'VIP_LOUNGE'
  | 'CORRIDOR'
  | 'OBSTACLE';

export interface FloorLandmark {
  id: string;
  type: FloorLandmarkType | string;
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
  courtType?: string | null;
  tier?: string | null;
  rotationDeg?: number | null;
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

export interface PhysicalCourtUnit {
  id: string;
  groupId: string;
  unitNumber: string;
  status: 'ACTIVE' | 'MAINTENANCE' | 'RETIRED';
  createdAt?: string;
}

export interface UnitRetirementResult {
  id: string;
  groupId: string;
  unitNumber: string;
  status: string;
  reassignedOrderCount: number;
  reassignedToUnits: string[];
  hardDeleted: boolean;
  floorPlanVersion: number | null;
}

export interface CourtFloorEditorData {
  layout: CourtFloorLayout | null;
  units: CourtFloorUnit[];
}

export interface BookingCourtAvailability {
  layout: CourtFloorLayout | null;
  masterFloor?: VenueMasterFloor | null;
  courts: (CourtFloorUnit & { status: 'AVAILABLE' | 'TAKEN' | 'UNAVAILABLE' })[];
}

export interface CourtUnitChoice {
  id: string;
  label: string;
}

export interface LessorStaffMember {
  id: string;
  providerId: string;
  username: string;
  passwordPlain: string;
  fullName: string;
  phone: string;
  shiftLabel: string;
  active: boolean;
  createdAt: string;
}

export interface LessorPayoutRecord {
  payoutId: string;
  providerId: string;
  requestedAt: string;
  grossAmount: number;
  commissionAmount: number;
  netReceived: number;
  bankLabel: string;
  status: 'SETTLED' | 'PROCESSING';
}

export interface DailyRevenuePoint {
  dateIso: string;
  dayLabel: string;
  fullDateLabel: string;
  courtRevenue: number;
  serviceRevenue: number;
  bookingsCount: number;
  occupancyPct: number;
}

export interface HourlyOccupancyPoint {
  hourLabel: string;
  occupancyPct: number;
  avgPrice: number;
  tier: 'TH\u1ea4P \u0110I\u1ec2M' | 'TI\u00caU CHU\u1ea8N' | 'GI\u1edc V\u00c0NG' | string;
}

export interface ChannelBreakdownItem {
  label: string;
  pct: number;
  amount: number;
  color: string;
}

export interface CourtPerformanceItem {
  groupId: string;
  groupName: string;
  sportCode: string;
  sportName: string;
  basePrice: number;
  bookingsCount: number;
  occupancyPct: number;
  totalRevenue: number;
}

export interface AnalyticsDashboardData {
  scope: 'LESSOR' | 'PLATFORM' | string;
  tenantId: string | null;
  dataSource: 'ELASTICSEARCH_CQRS' | 'POSTGRESQL_DB' | 'LOCAL_SESSION_DB' | string;
  queryLatencyMs: number;
  indexedDocuments: number;
  grossRevenue: number;
  escrowHeld: number;
  commissionAmount: number;
  withdrawableBalance: number;
  totalBookings: number;
  pendingCheckins: number;
  avgOccupancyPct: number;
  dailyRevenue: DailyRevenuePoint[];
  hourlyOccupancy: HourlyOccupancyPoint[];
  channelBreakdown: ChannelBreakdownItem[];
  courtPerformance: CourtPerformanceItem[];
  recentOrders: LessorBookingOrder[];
}

export interface CourtSearchResponseData {
  dataSource: 'ELASTICSEARCH_CQRS' | 'POSTGRESQL_DB' | 'LOCAL_FILTER' | string;
  queryLatencyMs: number;
  totalHits: number;
  hits: { groupId: string; score: number; rentalMode?: string; playProfile?: CourtPlayProfile }[];
}

export interface ReindexResultData {
  elasticsearchReachable: boolean;
  indexedBookings: number;
  indexedCourts: number;
  durationMs: number;
  message: string;
}

export type AppPageId =
  | 'home'
  | 'courts'
  | 'lessors'
  | 'community'
  | 'news'
  | 'announcements'
  | 'rankings'
  | 'schedule'
  | 'checkout'
  | 'pricing'
  | 'governance'
  | 'account'
  | 'login'
  | 'privacy'
  | 'terms'
  | 'not-found';

export type AccountTabId = 'PAYMENTS' | 'BOOKINGS' | 'NOTIFICATIONS' | 'PROFILE' | 'SETTINGS';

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
  createdAt?: string | null;
  profileUpdatedAt?: string | null;
  updatedByScope?: 'SELF' | 'ADMIN' | null;
  lastLoginAt: string | null;
  roles: Array<{ roleCode: RoleCode; scope: 'PLATFORM' | 'TENANT'; tenantId: string | null }>;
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
  category:
    | 'TICKET_QR'
    | 'PAYMENT'
    | 'HOLD_TIMER'
    | 'BOOKING_CANCEL'
    | 'SECURITY'
    | 'ACCOUNT_VERIFY'
    | 'CHAT_MESSAGE'
    | 'COMMUNITY_REPLY'
    | 'COMMUNITY_MOD'
    | 'REVIEW_REPLY'
    | string;
  title: string;
  body: string;
  reservationId?: string | null;
  targetTab?: AccountTabId | null;
  read: boolean;
  readAt?: string | null;
  createdAt: string;
  roleScope?: RoleCode | string;
  priority?: 'URGENT' | 'ACTION' | 'SUCCESS' | 'INFO' | string;
  targetPage?: AppPageId | null;
  entityType?: string | null;
  entityId?: string | null;
}

export interface AccountNotificationFeed {
  items: AccountNotificationItem[];
  unreadCount: number;
}

export interface ChangePasswordResult {
  changed: boolean;
  accessToken?: string | null;
  expiresAt?: string | null;
  message: string;
}

export type AnnouncementAudience = 'ALL_USERS' | 'USER' | 'VIP';

export type AnnouncementCategory =
  | 'ARTICLE'
  | 'ACCOUNT_PAYMENT'
  | 'VIP_PERK'
  | 'WEATHER_OPS'
  | 'MAINTENANCE'
  | 'PROMOTION'
  | 'TOURNAMENT'
  | 'SYSTEM_UPDATE';

export type AnnouncementSeverity = 'IMPORTANT' | 'INFO' | 'POSITIVE';

export interface VenueLocationInfo {
  locationId: string;
  venueName: string;
  city: string;
  district: string;
  address: string;
  openHours: string;
  parkingNote: string;
  operationalStatus: 'NORMAL' | 'WEATHER_WATCH' | 'PARTIAL_MAINTENANCE';
  imageUrl: string;
}

export interface VenueAnnouncement {
  id: string;
  tenantId?: string | null;
  locationId: string; // 'ALL' for system-wide or specific locationId
  venueName: string;
  city: string;
  audience?: AnnouncementAudience;
  targetRoles?: string[];
  category: AnnouncementCategory;
  severity: AnnouncementSeverity;
  pinned?: boolean;
  read?: boolean;
  title: string;
  summary: string;
  articleContent?: string[];
  articleSections?: { heading: string; paragraphs: string[] }[];
  keyTakeaways?: string[];
  pullQuote?: string;
  authorName?: string;
  readMinutes?: number;
  coverImageUrl?: string;
  imageCaption?: string;
  effectiveWindow: string;
  publishedAt: string;
  relatedSportCode?: string;
  vipCode?: string;
  actionLabel?: string;
  actionTargetPage?: AppPageId;
  activeFrom?: string;
  expiresAt?: string | null;
  createdAt?: string;
}

export interface PersonalUserNotification {
  id: string;
  kind: 'TICKET_QR' | 'PAYMENT' | 'HOLD_TIMER' | 'SCHEDULE_REMINDER' | 'SECURITY';
  title: string;
  body: string;
  timestampLabel: string;
  isNew: boolean;
  actionLabel?: string;
  actionTargetPage?: AppPageId;
}

export type NewsCategory = 'YIELD_TECH' | 'COURT_GUIDE' | 'COMMUNITY' | 'FINANCE_LAW' | 'MATCH' | 'TOURNAMENT' | 'NOTICE';
export type NewsLayout = 'EDITORIAL' | 'MATCHDAY' | 'TOURNAMENT' | 'SPOTLIGHT';

export interface CupRules {
  mode: 'SINGLE' | 'PAIR' | 'TEAM';
  minPlayers: number;
  maxPlayers: number;
  question?: string | null;
}
export interface CupEntry {
  players: { name: string; position?: string }[];
  teamName?: string | null;
  phone: string;
  email: string;
  answer?: string;
  consent: boolean;
}
export interface CupReceipt { submittedAt: string; consentedAt: string; consentVersion: string; entry: CupEntry }
export interface CupStatus { registered: number; mine: CupReceipt | null }
export interface CupRoster { entries: CupReceipt[]; total: number }

export interface NewsEventInput {
  registration?: CupRules | null;
  courtName?: string | null;
  tenantId: string;
  sportName: string;
  startsAt: string;
  endsAt: string;
  registrationDeadline?: string | null;
  teamA?: string | null;
  teamB?: string | null;
  teamAScore?: number | null;
  teamBScore?: number | null;
  format?: string | null;
  skillLevel?: string | null;
  capacity?: number | null;
  participationFeeVnd?: number | null;
  prizePoolVnd?: number | null;
  registrationUrl?: string | null;
  contactPhone?: string | null;
  status?: 'SCHEDULED' | 'CANCELLED';
}

export interface NewsEventDetails extends NewsEventInput {
  registered?: number | null;
  venueName: string;
  venueAddress: string;
  organizerName: string;
  status: 'SCHEDULED' | 'CANCELLED';
}

export interface NewsPublishingContext {
  canPublishEditorial: boolean;
  venues: { tenantId: string; name: string; address: string }[];
}

export interface PublishNewsArticle {
  notifyFollowers?: boolean;
  category: NewsCategory;
  title: string;
  sapo: string;
  heading: string;
  body: string;
  quote: string;
  layout?: NewsLayout;
  coverImageUrl?: string;
  event?: NewsEventInput | null;
}

export interface NewsArticleSection {
  heading: string;
  paragraphs: string[];
}

export interface NewsArticleItem {
  id: string;
  slug: string;
  category: NewsCategory;
  categoryLabel: string;
  title: string;
  sapo: string;
  authorName: string;
  authorRole: string;
  publishedDate: string;
  readMinutes: number;
  coverImageUrl: string;
  imageCaption: string;
  featured?: boolean;
  pullQuote: string;
  keyTakeaways: string[];
  sections: NewsArticleSection[];
  ctaLabel?: string;
  ctaTargetPage?: AppPageId;
  layout?: NewsLayout | null;
  event?: NewsEventDetails | null;
}

export type RankingPeriod = 'WEEK' | 'MONTH' | 'ALL_TIME';

export interface RankingPlayer {
  name: string;
  bookings: number;
  checkIns: number;
  minutes: number;
}

export interface RankingVenue {
  venueId: string;
  name: string;
  bookings: number;
  checkIns: number;
  groupIds: string[];
}

export interface PublicRankings {
  period: RankingPeriod;
  since: string;
  until: string;
  players: RankingPlayer[];
  venues: RankingVenue[];
}

export type CourtRatingSummaries = Record<string, { avgRating: number; totalCount: number }>;

export interface ChatAttachedCourtCard {
  groupId: string;
  groupName: string;
  venueName: string;
  sportName: string;
  minPrice: number;
  maxPrice: number;
  depositPercent: number;
  availableCourts: number;
  imageUrl?: string;
}

export interface ChatMessageItem {
  id: string;
  senderRole: string;
  senderName: string;
  body: string;
  createdAt: string;
  courtCard?: ChatAttachedCourtCard;
}

export type LessorBusinessType = 'ENTERPRISE' | 'HOUSEHOLD_BUSINESS';

export type PropertyRightType = 'OWNERSHIP_CERT' | 'LEASE_WITH_SUBLEASE' | 'PPP_CONCESSION';

export interface OtpChallengeResult {
  challengeId: string;
  maskedTarget: string;
  expiresInSeconds: number;
  sandboxOtpHint?: string | null;
}

export type LessorLocationSource = 'GPS_ON_SITE' | 'MAP_PIN' | 'COORDS_PASTE';

export interface LessorApplicationPayload {
  otpVerificationToken: string;
  businessType: LessorBusinessType;
  legalEntityName: string;
  representativeFullName: string;
  representativeDob: string;
  representativeGender: 'MALE' | 'FEMALE';
  cccdNumber: string;
  cccdIssueDate: string;
  cccdIssuePlace: string;
  contactPhone: string;
  contactEmail: string;
  taxCode: string;
  businessLicenseNumber: string;
  businessLicenseIssuedDate: string;
  venueName: string;
  venueAddress: string;
  city: string;
  district: string;
  venueLatitude?: number | null;
  venueLongitude?: number | null;
  locationSource?: LessorLocationSource | null;
  locationAccuracyMeters?: number | null;
  locationCapturedAt?: string | null;
  sportCodes: string[];
  totalCourts: number;
  propertyRightType: PropertyRightType;
  propertyDocumentNumber: string;
  propertyExpiryDate: string;
  pcccCertificateNumber: string;
  fireSafetyConfirmed: boolean;
  sportSafetyConfirmed: boolean;
  bankCode: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  proposedDepositPercent: number;
  acceptedCommissionRate: number;
  legalCommitmentsAccepted: boolean;
}

export interface LegalValidationCheckResult {
  ruleCode: string;
  legalBasis: string;
  passed: boolean;
  detail: string;
}

export interface LegalValidationPreview {
  valid: boolean;
  cccdProvinceName: string | null;
  checks: LegalValidationCheckResult[];
}

export interface LessorApplicationReceipt {
  id: string;
  referenceCode: string;
  venueName: string;
  legalEntityName: string;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  createdAt: string;
}

export interface LessorApplicationRecord {
  id: string;
  referenceCode: string;
  businessType: LessorBusinessType;
  legalEntityName: string;
  representativeFullName: string;
  maskedCccdNumber: string;
  taxCode: string;
  businessLicenseNumber: string;
  venueName: string;
  venueAddress: string;
  city: string;
  district: string;
  sportCodes: string;
  totalCourts: number;
  propertyRightType: PropertyRightType;
  propertyDocumentNumber: string;
  propertyExpiryDate?: string | null;
  pcccCertificateNumber: string;
  bankCode: string;
  maskedBankAccountNumber: string;
  bankAccountHolder: string;
  proposedDepositPercent: number;
  acceptedCommissionRate: number;
  otpVerified: boolean;
  riskScore: number;
  internalRiskFlags?: string | null;
  validationSummary: string;
  status: 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED';
  provisionedTenantId?: string | null;
  reviewNote?: string | null;
  createdAt: string;
  reviewedAt?: string | null;
  representativeDob?: string | null;
  representativeGender?: string | null;
  cccdIssueDate?: string | null;
  cccdIssuePlace?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  businessLicenseIssuedDate?: string | null;
  fireSafetyConfirmed?: boolean;
  sportSafetyConfirmed?: boolean;
  legalCommitmentsAccepted?: boolean;
  cccdFrontStorageKey?: string | null;
  cccdBackStorageKey?: string | null;
  businessDocStorageKey?: string | null;
  courtPhotoStorageKey?: string | null;
}

export interface AdminTenantOverview {
  id: string;
  code: string;
  name: string;
  address: string;
  phone: string;
  checkinMode: string;
  staffChatEnabled: boolean;
  status: 'ACTIVE' | 'SUSPEND' | string;
  createdAt: string;
  groupCount: number;
  publishedGroupCount: number;
  unitCount: number;
  reservationCount: number;
  grossRevenueVnd: number;
  commissionRatePercent: number;
}

export interface AdminVenueGroup {
  groupId: string;
  tenantId: string;
  tenantName: string;
  code: string;
  name: string;
  sportCode: string;
  sportName: string;
  basePrice: number;
  minPrice: number;
  maxPrice: number;
  depositPercent: number;
  slotMinutes: number;
  publishStatus: string;
  unitCount: number;
  reservationCount: number;
}

export interface AdminUserAccount {
  id: string;
  username: string;
  email: string;
  fullName: string;
  phone: string;
  status: 'ACTIVE' | 'INACTIVE' | string;
  failedLoginAttempts: number;
  lockedUntil?: string | null;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt?: string | null;
  profileUpdatedAt?: string | null;
  createdBy?: string | null;
  createdByUsername?: string | null;
  createdSource?: 'SELF_REGISTER' | 'GOOGLE_OAUTH' | 'ADMIN_CREATED' | 'MANAGER_CREATED' | 'SYSTEM_SEED' | string | null;
  updatedBy?: string | null;
  updatedByUsername?: string | null;
  deactivatedAt?: string | null;
  deactivatedBy?: string | null;
  deactivatedByUsername?: string | null;
  roles: {
    roleCode: RoleCode;
    scope: 'PLATFORM' | 'TENANT';
    tenantId?: string | null;
  }[];
}

export interface AdminPermissionItem {
  code: string;
  description: string;
}

export interface AdminRoleSummary {
  id: number;
  code: RoleCode;
  name: string;
  scope: 'PLATFORM' | 'TENANT';
  userCount: number;
  permissionCodes: string[];
}

export interface AdminRbacMatrix {
  permissions: AdminPermissionItem[];
  roles: AdminRoleSummary[];
}

export interface AdminCommissionRule {
  id: string;
  tenantId?: string | null;
  tenantName: string;
  sportTypeId?: number | null;
  sportName: string;
  ratePercent: number;
  commissionBasis: string;
  appliesToForfeit: boolean;
  effectivePeriod: string;
  status: string;
  createdAt: string;
}

export interface AdminLedgerEntry {
  entryId: string;
  journalId: string;
  tenantId: string;
  tenantName: string;
  reservationId?: string | null;
  accountCode: string;
  entryType: string;
  direction: 'DEBIT' | 'CREDIT' | string;
  amount: number;
  currency: string;
  occurredAt: string;
}

export interface AdminAuditLogEntry {
  auditId: string;
  actorUserId?: string | null;
  actorUsername: string;
  actorRole: string;
  tenantId?: string | null;
  tenantName: string;
  action: string;
  entityType: string;
  entityId: string;
  detailsJson: string;
  createdAt: string;
}

export interface DailyRevenueCalcPoint {
  date: string;
  ordersCount: number;
  gmv: number;
  onlineCollected: number;
  realizedCommission: number;
  accruedCommission: number;
  totalPlatformRevenue: number;
  partnerNet: number;
  refundAmount: number;
}

export interface PartnerSettlementRow {
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  taxCode: string;
  bankCode: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  commissionRatePct: number;
  commissionBasis: 'LOCKED_PRICE' | 'COLLECTED_DEPOSIT' | string;
  completedOrders: number;
  confirmedOrders: number;
  cancelledOrNoShowOrders: number;
  grossGmv: number;
  onlineEscrowCollected: number;
  customerRefunds: number;
  realizedCommission: number;
  accruedCommission: number;
  grossPartnerPayable: number;
  alreadyDisbursed: number;
  remainingPayable: number;
  lastDisbursedAt?: string | null;
}

export interface SportRevenueRow {
  sportCode: string;
  sportName: string;
  ordersCount: number;
  grossGmv: number;
  onlineCollected: number;
  realizedCommission: number;
  accruedCommission: number;
  totalCommission: number;
  effectiveTakeRatePct: number;
}

export interface GatewayRevenueRow {
  provider: string;
  transactionsCount: number;
  collectedVolume: number;
  refundedVolume: number;
  netClearedVolume: number;
  sharePct: number;
}

export interface OrderRevenueCalcRow {
  reservationId: string;
  bookingId?: string | null;
  orderCode: string;
  slotStart: string;
  createdAt: string;
  tenantId: string;
  tenantName: string;
  groupName: string;
  sportName: string;
  unitNumber: string;
  customerName: string;
  customerPhone: string;
  status: 'COMPLETED' | 'CONFIRMED' | 'NO_SHOW' | 'CANCELLED' | string;
  lockedPrice: number;
  addOnAmount: number;
  grossOrderAmount: number;
  onlinePaid: number;
  counterRemaining: number;
  refundAmount: number;
  forfeitedAmount: number;
  commissionRatePct: number;
  commissionBasis: 'LOCKED_PRICE' | 'COLLECTED_DEPOSIT' | string;
  revenueRecognitionState: 'REALIZED' | 'ACCRUED' | 'FORFEIT_REALIZED' | 'REFUNDED_ZERO' | string;
  platformCommissionAmount: number;
  vatComponentAmount: number;
  netPlatformRevenue: number;
  partnerNetAmount: number;
  paymentProvider: string;
  needVatInvoice: boolean;
  vatCompanyName: string;
  vatTaxCode: string;
  vatInvoiceIssued: boolean;
  vatInvoiceNumber: string;
}

export interface PartnerPayoutRequestRow {
  requestId: string;
  requestCode: string;
  tenantId: string;
  tenantName: string;
  requestedAmount: number;
  note: string;
  status: string;
  requestedAt: string;
  bankCode: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
}

export interface TenantBankKycRequestItem {
  id: string;
  requestCode: string;
  tenantId: string;
  tenantName: string;
  submittedBy: string;
  submittedByName: string;
  bankCode: string;
  bankName: string;
  bankAccountNumber: string;
  maskedBankAccountNumber: string;
  bankAccountHolder: string;
  branchName?: string | null;
  maskedRepresentativeCccd: string;
  representativeName: string;
  taxCode?: string | null;
  proofNote?: string | null;
  holderMatchScore: number;
  autoCheckFlags: string[];
  status: 'PENDING_KYC_VERIFY' | 'APPROVED' | 'REJECTED' | string;
  reviewNote?: string | null;
  reviewedAt?: string | null;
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
  gender?: string | null;
  permanentAddress?: string | null;
  verificationNote?: string | null;
  riskFlags: string[];
  status: 'PENDING_KYC_VERIFY' | 'VERIFIED' | 'REJECTED' | string;
  reviewNote?: string | null;
  verifiedAt?: string | null;
  createdAt: string;
}

export interface ModerationKycOverview {
  pendingBankKycCount: number;
  pendingIdentityKycCount: number;
  pendingPartnerAppCount: number;
  bankKycRequests: TenantBankKycRequestItem[];
  identityKycSubmissions: PersonalIdentityKycItem[];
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
  bankAccountNumberRaw?: string;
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
  heldBalance: number;
  reservedBalance: number;
  commissionDebt: number;
  withdrawableBalance: number;
  pendingRequests: PartnerPayoutRequestRow[];
  settlementHistory: PartnerSettlementHistoryRow[];
  vatInvoices: VatInvoiceRecordRow[];
  bankKycRequests?: TenantBankKycRequestItem[];
}

export interface PartnerSettlementHistoryRow {
  settlementId: string;
  settlementCode: string;
  tenantId: string;
  tenantName: string;
  journalId: string;
  periodLabel: string;
  disbursedAmount: number;
  remainingAfterSnapshot: number;
  bankCode: string;
  bankAccountNumber: string;
  bankAccountHolder: string;
  bankTransferRef: string;
  status: string;
  note: string;
  disbursedAt: string;
}

export interface VatInvoiceRecordRow {
  invoiceId: string;
  invoiceNumber: string;
  bookingId: string;
  orderCode: string;
  tenantId: string;
  tenantName: string;
  buyerCompanyName: string;
  buyerTaxCode: string;
  grossOrderAmount: number;
  taxableCommissionAmount: number;
  vatAmount: number;
  netRevenueAfterVat: number;
  status: string;
  issuedAt: string;
}

export interface PlatformRevenueReport {
  tenantId?: string | null;
  fromTime: string;
  toTime: string;
  queryExecutionMs: number;
  totalActiveOrders: number;
  completedOrders: number;
  confirmedOrders: number;
  cancelledOrders: number;
  noShowOrders: number;
  vatInvoiceRequiredCount: number;
  vatInvoiceIssuedCount: number;
  grossMerchandiseValue: number;
  onlineEscrowCollected: number;
  counterRemainingCash: number;
  totalCustomerRefunded: number;
  pendingCustomerRefunds: number;
  totalForfeitedDeposits: number;
  realizedCompletedCommission: number;
  realizedForfeitCommission: number;
  realizedPlatformRevenue: number;
  accruedConfirmedCommission: number;
  grossSystemRevenue: number;
  effectiveTakeRatePct: number;
  estimatedVatPayable: number;
  estimatedGatewayFeeCost: number;
  netPlatformRevenueAfterVat: number;
  taxTreatmentStatus?: string;
  taxTreatmentNote?: string;
  totalPartnerGrossPayable: number;
  totalPartnerAccruedPayable: number;
  totalPartnerDisbursed: number;
  remainingPartnerPayable: number;
  doubleEntryBalanced: boolean;
  dailySeries: DailyRevenueCalcPoint[];
  partnerSettlements: PartnerSettlementRow[];
  pendingPayoutRequests: PartnerPayoutRequestRow[];
  settlementHistory: PartnerSettlementHistoryRow[];
  sportBreakdown: SportRevenueRow[];
  gatewayBreakdown: GatewayRevenueRow[];
  orderRows: OrderRevenueCalcRow[];
  vatInvoices: VatInvoiceRecordRow[];
}

export interface PartnerPayoutReceipt {
  journalId: string;
  tenantId: string;
  tenantName: string;
  disbursedAmount: number;
  bankTransferRef: string;
  settlementPeriodLabel: string;
  occurredAt: string;
  remainingPayableAfter: number;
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
  groupCheckinMode: CheckinVerificationMode | string;
  unitNumber: string;
  customerName: string;
  customerPhoneLast4: string;
  method: 'QR_SCAN' | 'PIN_COUNTER' | 'MANUAL' | string;
  qrJti?: string | null;
  scannedByName: string;
  slotStart: string;
  scannedAt: string;
}

export interface VenueFloorRect {
  xCm: number;
  yCm: number;
  widthCm: number;
  lengthCm: number;
}

export interface VenueFloorPlacement extends VenueFloorRect {
  unitId: string;
  label: string;
  rotationDeg: number;
  modelCode?: string | null;
}

export type VenueFloorLandmarkType = 'ENTRANCE' | 'RECEPTION' | 'CORRIDOR' | 'OBSTACLE';

export interface VenueFloorLandmark extends VenueFloorRect {
  id: string;
  type: VenueFloorLandmarkType;
  label: string;
}

export interface VenueFloorGroup {
  groupId: string;
  groupName: string;
  sportCode: string;
  sportName: string;
  publicVisible: boolean;
}

export interface VenueFloorUnit extends CourtFloorUnit, VenueFloorGroup {}

export interface VenueFloorCourt {
  placement: VenueFloorPlacement;
  unit: VenueFloorUnit;
}

interface VenueFloorBase {
  title: string;
  widthCm: number;
  lengthCm: number;
  landmarks: VenueFloorLandmark[];
}

export interface VenueFloorPlan extends VenueFloorBase {
  placements: VenueFloorPlacement[];
}

export interface VenueMasterFloor extends VenueFloorBase {
  version: number;
  publishedVersion: number | null;
  courts: VenueFloorCourt[];
}

export interface VenueFloorEditorData {
  layout: VenueMasterFloor | null;
  units: VenueFloorUnit[];
  groups: VenueFloorGroup[];
}

export interface VenueFloorSave {
  version: number;
  action: 'DRAFT' | 'PUBLISH' | 'UNPUBLISH';
  plan: VenueFloorPlan;
}

// -----------------------------------------------------------------------------
// Shopee-Style Court Product Reviews
// -----------------------------------------------------------------------------
export interface CourtRatingSummary {
  groupId: string;
  avgRating: number;
  avgSurface: number;
  avgLighting: number;
  avgService: number;
  totalCount: number;
  star5Count: number;
  star4Count: number;
  star3Count: number;
  star2Count: number;
  star1Count: number;
  withCommentCount: number;
  withMediaCount: number;
  withReplyCount: number;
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
  reservationId: string | null;
  groupId: string;
  groupName: string;
  unitNumber: string | null;
  userId: string;
  authorDisplayName: string;
  anonymous: boolean;
  overallRating: number;
  surfaceRating: number;
  lightingRating: number;
  serviceRating: number;
  quickTags: string[];
  commentText: string;
  mediaUrls: string[];
  helpfulCount: number;
  viewerHelpful: boolean;
  lessorReply?: string | null;
  lessorRepliedAt?: string | null;
  status: 'VISIBLE' | 'REPORTED' | 'HIDDEN_BY_MOD' | string;
  playedAt?: string | null;
  createdAt: string;
  editable: boolean;
}

export interface CourtReviewFeedResponse {
  summary: CourtRatingSummary;
  items: CourtReviewItem[];
  nextCursor: string | null;
  eligibleBookings: EligibleBookingForReview[];
}

export interface SubmitCourtReviewPayload {
  reservationId: string;
  overallRating: number;
  surfaceRating?: number;
  lightingRating?: number;
  serviceRating?: number;
  quickTags?: string[];
  commentText?: string;
  mediaUrls?: string[];
  anonymous?: boolean;
}

// -----------------------------------------------------------------------------
// Facebook-Style Community Hub & Trust/Safety Moderation
// -----------------------------------------------------------------------------
export type CommunityPostType =
  | 'FIND_OPPONENT'
  | 'FIND_COURT'
  | 'RECRUIT_PLAYERS'
  | 'EXPERIENCE_SHARE';

export type CommunityReactionType =
  | 'LIKE'
  | 'LOVE'
  | 'FIRE'
  | 'HAHA'
  | 'WOW'
  | 'SAD'
  | 'ANGRY';

export interface UserCommunitySafety {
  muted: boolean;
  mutedUntil?: string | null;
  muteReason?: string | null;
  strikeCount: number;
  approvedPostCount: number;
}

export interface CommunityPostItem {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string | null;
  authorRole: RoleCode | string;
  postType: CommunityPostType;
  sportCode: string;
  title?: string | null;
  body: string;
  districtArea?: string | null;
  playTimeText?: string | null;
  skillLevel?: string | null;
  slotsNeeded: number;
  slotsFilled: number;
  matchOpen: boolean;
  linkedGroupId?: string | null;
  linkedGroupName?: string | null;
  linkedGroupVenueName?: string | null;
  mediaUrls: string[];
  status: 'PENDING_MODERATION' | 'APPROVED' | 'REJECTED' | 'HIDDEN_BY_MOD' | string;
  riskScore: number;
  riskFlags: string[];
  moderationNote?: string | null;
  likeCount: number;
  fireCount: number;
  loveCount: number;
  hahaCount?: number;
  wowCount?: number;
  sadCount?: number;
  angryCount?: number;
  commentCount: number;
  reportCount: number;
  viewerReaction?: CommunityReactionType | null;
  publishedAt?: string | null;
  createdAt: string;
}

export interface CommunityCommentItem {
  id: string;
  postId: string;
  parentCommentId?: string | null;
  authorId: string;
  authorName: string;
  authorRole: RoleCode | string;
  body: string;
  status: 'APPROVED' | 'PENDING_MODERATION' | 'REJECTED' | 'AUTO_HIDDEN' | string;
  riskScore: number;
  likeCount: number;
  reportCount: number;
  createdAt: string;
}

export interface CommunityFeedResponse {
  items: CommunityPostItem[];
  nextCursor: string | null;
  viewerSafety?: UserCommunitySafety | null;
}

export interface CreateCommunityPostPayload {
  postType: CommunityPostType;
  sportCode: string;
  title?: string;
  body: string;
  districtArea?: string;
  playTimeText?: string;
  skillLevel?: string;
  slotsNeeded?: number;
  slotsFilled?: number;
  linkedGroupId?: string | null;
  mediaUrls?: string[];
}

export interface ModerationReportItem {
  id: string;
  targetType: 'POST' | 'COMMENT' | 'REVIEW' | string;
  targetId: string;
  reporterId: string;
  reporterName: string;
  targetAuthorName?: string | null;
  targetAuthorId?: string | null;
  targetExcerpt?: string | null;
  targetStatus?: string | null;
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

export interface ToxicKeywordRuleItem {
  id: string;
  pattern: string;
  category: 'PROFANITY' | 'HARASSMENT' | 'GAMBLING_SCAM' | 'SPAM_LINK' | 'HATE_SPEECH' | string;
  severity: 'BLOCK_IMMEDIATE' | 'HOLD_FOR_REVIEW' | string;
  active: boolean;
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
