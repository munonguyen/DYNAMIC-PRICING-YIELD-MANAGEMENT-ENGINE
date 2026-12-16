import { CourtPlayProfileEditor } from './CourtPlayProfileEditor';
import '@shared/i18n/courtDiscovery';
import { QRCodeSVG } from 'qrcode.react';
import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  Check,
  ChevronRight,
  Clock,
  ExternalLink,
  History,
  LayoutGrid,
  KeyRound,
  MessageSquare,
  Package,
  PauseCircle,
  PencilRuler,
  PlayCircle,
  Plus,
  QrCode,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  Wrench,
  Zap,
} from 'lucide-react';
import type {
  AnalyticsDashboardData,
  AppPageId,
  AuthSession,
  CheckInHistoryItem,
  CheckinVerificationMode,
  CourtServiceOption,
  CourtSpecsInfo,
  LessorBookingOrder,
  OperatingHoursWindow,
  PartnerEscrowWallet,
  PhysicalCourtUnit,
  PublishedListing,
  ResourceGroupDetail,
  RoleCode,
  SlotListingQuote,
  SportTypeItem,
  VenueCourtSnapshot,
  VenueProviderInfo,
} from '@shared/types/marketplace';
import {
  formatSlotWindow,
  formatVnd,
  marketplaceApi,
  type VenueStaffAccount,
} from '@shared/api/marketplaceApi';
import {
  buildVietnamDateRangeIso,
  fetchCheckInHistoryPage,
  fetchVenueOrdersPage,
} from '@shared/api/paginationApi';
import { usePaginatedQuery } from '@shared/hooks/usePaginatedQuery';
import { PaginationBar } from '@shared/components/ui/PaginationBar';
import {
  AnimatedCounter,
  DASHBOARD_STAGGER_CONTAINER,
  DASHBOARD_STAGGER_ITEM,
  EXPO_EASE,
  ScrollReveal,
} from '@shared/components/ui/motionPrimitives';
import { ActionButton, PillSelect } from '@shared/components/ui/FairwayControls';
import { LessorAddOnServicesManager } from './LessorAddOnServicesManager';
import { LessorAnalyticsDashboard } from './LessorAnalyticsDashboard';
import { VenueOperationsDashboard } from '@web/roles/staff/components/VenueOperationsDashboard';
import { QrCheckInScannerModal, type QrModalTabId } from '@web/roles/staff/components/QrCheckInScannerModal';
import { CreateCourtGroupModal } from './CreateCourtGroupModal';
import {
  buildDefaultCourtPostDraft,
  CourtPostSpecsEditor,
  draftToCourtSpecs,
  type CourtPostSpecsDraft,
} from './CourtPostSpecsEditor';
import { BookingOrderDetailModal } from '@web/roles/staff/components/BookingOrderDetailModal';
import { LiveCourtsInUseSection } from '@web/roles/staff/components/LiveCourtsInUseSection';
import { StaffCourtStatus } from '@web/roles/staff/components/StaffCourtStatus';
import { NewsPage } from '@web/roles/user/pages/NewsPage';
import { CourtFloorEditor } from './CourtFloorEditor';
import { VenueMasterFloorEditor } from './VenueMasterFloorEditor';
import type { VenueFloorArchetype } from '@shared/components/court-floor/CourtFloorCanvas';
import { CourtUnitInventory } from '@web/roles/staff/components/CourtUnitInventory';
import { WeeklyScheduleGrid, type WeeklyFixedBlock } from '@web/roles/staff/components/WeeklyScheduleGrid';
import { VenueChatWorkspace } from '@shared/components/chat/VenueChatWorkspace';
import { getActiveLessorServices, resolveCourtThumbnail } from '@shared/data/courtServicesData';
import { LessorReviewManager } from './LessorReviewManager';
import { LessorBankKycPanel } from './LessorBankKycPanel';

const OPERATING_DAYS = [
  { dayOfWeek: 1, labelKey: 'lessorExtra.portal.days.mon' },
  { dayOfWeek: 2, labelKey: 'lessorExtra.portal.days.tue' },
  { dayOfWeek: 3, labelKey: 'lessorExtra.portal.days.wed' },
  { dayOfWeek: 4, labelKey: 'lessorExtra.portal.days.thu' },
  { dayOfWeek: 5, labelKey: 'lessorExtra.portal.days.fri' },
  { dayOfWeek: 6, labelKey: 'lessorExtra.portal.days.sat' },
  { dayOfWeek: 7, labelKey: 'lessorExtra.portal.days.sun' },
] as const;

function buildDefaultOperatingHours(): OperatingHoursWindow[] {
  return OPERATING_DAYS.map((d) => ({
    dayOfWeek: d.dayOfWeek,
    opensAt: '06:00:00',
    closesAt: '23:00:00',
    closesNextDay: false,
  }));
}

function normalizeTimeToApi(value: string): string {
  const trimmed = value.trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d{2}:\d{2}$/.test(trimmed)) return `${trimmed}:00`;
  return trimmed;
}

function toShortTime(value: string): string {
  return /^\d{2}:\d{2}/.test(value) ? value.slice(0, 5) : value;
}

function parseTimeMinutes(value: string): number | null {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  const s = Number(match[3] ?? '0');
  if (h < 0 || h > 23 || m < 0 || m > 59 || s !== 0) return null;
  return h * 60 + m;
}

function validateOperatingHoursDraft(
  windows: OperatingHoursWindow[],
  slotMinutes: number,
  t: TFunction
): string | null {
  if (windows.length > 14) {
    return t('lessorExtra.portal.hoursValidation.maxWindows');
  }
  const safeSlot = slotMinutes > 0 ? slotMinutes : 60;
  const grid = safeSlot % 60 === 0 ? 60 : 30;
  const intervals: [number, number][] = [];
  for (const w of windows) {
    const openMin = parseTimeMinutes(w.opensAt);
    const closeMin = parseTimeMinutes(w.closesAt);
    if (openMin === null || closeMin === null || w.dayOfWeek < 1 || w.dayOfWeek > 7) {
      return t('lessorExtra.portal.hoursValidation.invalidFormat');
    }
    const validOrder = w.closesNextDay ? closeMin <= openMin : closeMin > openMin;
    if (!validOrder) {
      return w.closesNextDay
        ? t('lessorExtra.portal.hoursValidation.midnightOrder')
        : t('lessorExtra.portal.hoursValidation.closeAfterOpen');
    }
    const duration = (w.closesNextDay ? 24 * 60 : 0) + closeMin - openMin;
    if (openMin % grid !== 0 || closeMin % grid !== 0 || duration <= 0 || duration % safeSlot !== 0) {
      return t('lessorExtra.portal.hoursValidation.slotAlign', { slotMinutes: safeSlot });
    }
    const start = (w.dayOfWeek - 1) * 24 * 60 + openMin;
    intervals.push([start, start + duration]);
  }
  const weekMinutes = 7 * 24 * 60;
  for (let i = 0; i < intervals.length; i += 1) {
    const [ls, le] = intervals[i];
    for (let j = 0; j < intervals.length; j += 1) {
      if (i === j) continue;
      const [rs, re] = intervals[j];
      for (const shift of [-weekMinutes, 0, weekMinutes]) {
        if (ls < re + shift && le > rs + shift) {
          return t('lessorExtra.portal.hoursValidation.overlap');
        }
      }
    }
  }
  return null;
}

function canonicalOperatingHours(windows: OperatingHoursWindow[]): string {
  return JSON.stringify(
    [...windows]
      .map((w) => ({
        dayOfWeek: w.dayOfWeek,
        opensAt: normalizeTimeToApi(w.opensAt),
        closesAt: normalizeTimeToApi(w.closesAt),
        closesNextDay: Boolean(w.closesNextDay),
      }))
      .sort(
        (a, b) =>
          a.dayOfWeek - b.dayOfWeek ||
          a.opensAt.localeCompare(b.opensAt) ||
          a.closesAt.localeCompare(b.closesAt)
      )
  );
}

const HOURS_ERROR_ALIGN_RE = /align|slot|409|kh\u1edbp|overlap|ch\u1ed3ng/i;

function formatOperatingHoursSaveError(err: unknown, slotMinutes: number, t: TFunction): string {
  const raw = err instanceof Error ? err.message : t('lessorExtra.portal.hoursValidation.saveFallback');
  if (HOURS_ERROR_ALIGN_RE.test(raw)) {
    return `${raw} ${t('lessorExtra.portal.hoursValidation.alignSuffix', { slotMinutes })}`;
  }
  return raw;
}

export type LessorPortalTabId =
  | 'OVERVIEW'
  | 'QR_CHECKIN'
  | 'ORDERS_CHECKIN'
  | 'LIVE_COURTS'
  | 'WEEKLY_SCHEDULE'
  | 'COURTS_INVENTORY'
  | 'MESSAGES'
  | 'REVIEWS'
  | 'ADDON_PRODUCTS'
  | 'YIELD_PRICING'
  | 'SHOP_AND_STAFF'
  | 'ESCROW_WALLET'
  | 'NEWS_EVENTS';

interface LessorPartnerPortalProps {
  session: AuthSession;
  activeRole: RoleCode;
  sports: SportTypeItem[];
  listings: PublishedListing[];
  staffChatEnabled: boolean;
  onToggleStaffChat: () => void;
  onOpenChatDrawer: () => void;
  onNavigate?: (page: AppPageId) => void;
  onOpenPublicShop?: (providerId: string) => void;
  onPreviewCourt?: (listing: PublishedListing) => void;
  controlledTab?: LessorPortalTabId;
  onSelectTab?: (tab: LessorPortalTabId) => void;
  onUpdateListingPricing: (
    groupId: string,
    patch: {
      basePrice: number;
      minPrice: number;
      maxPrice: number;
      depositPercent: number;
      checkinMode?: CheckinVerificationMode;
      balancePaymentMode?: import('@shared/types/marketplace').BalancePaymentMode;
      maxAdvanceDays?: number;
      allowNextMonthBooking?: boolean;
      maxDurationHours?: number;
      description?: string;
      specs?: CourtSpecsInfo;
    }
  ) => void;
  onUpdateListingServices: (groupId: string, nextServices: CourtServiceOption[]) => void;
  onToggleListingPublished: (groupId: string) => void;
  onCreateListingSlot: (groupId: string, start: string, end: string) => Promise<void>;
  onCreateNewListing: (newListing: PublishedListing) => Promise<string | void>;
  onUpdateProviderProfile: (
    providerId: string,
    patch: Partial<Pick<VenueProviderInfo, 'shopSlogan' | 'voucherLabel' | 'responseTimeLabel'>>
  ) => void;
  onUploadCourtPhoto?: (
    groupId: string,
    file: File,
    caption: string,
    isCover: boolean
  ) => Promise<{ persistedToBackend: boolean }>;
  onLogout?: () => void;
  embeddedForAdmin?: boolean;
}

const PRESET_COURT_COVER_SPECS: { labelKey: string; url: string }[] = [
  { labelKey: 'lessorExtra.portal.covers.pickleballDome', url: '/images/court-pickleball-dome.jpg' },
  { labelKey: 'lessorExtra.portal.covers.pickleballOutdoor', url: '/images/real-pickleball-outdoor.jpg' },
  { labelKey: 'lessorExtra.portal.covers.footballNight', url: '/images/court-football-night.jpg' },
  { labelKey: 'lessorExtra.portal.covers.badmintonArena', url: '/images/court-badminton-arena.jpg' },
  { labelKey: 'lessorExtra.portal.covers.tennisPro', url: '/images/court-tennis-pro.jpg' },
  { labelKey: 'lessorExtra.portal.covers.basketballFiba', url: '/images/court-basketball-fiba.jpg' },
];

export const LessorPartnerPortal: React.FC<LessorPartnerPortalProps> = ({
  session,
  activeRole,
  sports,
  listings,
  staffChatEnabled,
  onToggleStaffChat,
  onNavigate,
  onOpenPublicShop,
  onPreviewCourt,
  controlledTab,
  onSelectTab,
  onUpdateListingPricing,
  onUpdateListingServices,
  onToggleListingPublished,
  onCreateListingSlot,
  onCreateNewListing,
  onUpdateProviderProfile,
  onUploadCourtPhoto,
  onLogout,
  embeddedForAdmin = false,
}) => {
  const { t, i18n } = useTranslation();
  const isVi = !i18n.resolvedLanguage?.startsWith('en');
  const locale = isVi ? 'vi-VN' : 'en-US';
  const presetCovers = useMemo(
    () => PRESET_COURT_COVER_SPECS.map((c) => ({ label: t(c.labelKey), url: c.url })),
    [t]
  );
  const isStaffOnly = activeRole === 'STAFF';
  const isAdminInspector = activeRole === 'ADMIN';
  const canEditFloor = activeRole === 'MANAGER';

  const tenantGrants = session.roles.filter((grant) =>
    grant.scope === 'TENANT' && grant.roleCode === activeRole && grant.tenantId
  );
  const allowedTenants = new Set(tenantGrants.map((grant) => grant.tenantId));
  const allProviders = Array.from(new Map(listings.flatMap((listing) =>
    listing.provider && (isAdminInspector || allowedTenants.has(listing.tenantId))
      ? [[listing.tenantId, listing.provider] as const] : []
  )).values());
  const [selectedProviderId, setSelectedProviderId] = useState('');
  const fallbackTenantId = isAdminInspector ? allProviders[0]?.providerId : tenantGrants[0]?.tenantId;
  const tenantId = (isAdminInspector ? allProviders.some((p) => p.providerId === selectedProviderId)
    : allowedTenants.has(selectedProviderId)) ? selectedProviderId : fallbackTenantId ?? '';
  const activeProvider = allProviders.find((p) => p.providerId === tenantId) ?? {
    providerId: tenantId, providerName: session.fullName, badge: '', city: '', district: '',
    verified: false, yearsPartner: 0, responseRatePct: 0, responseTimeLabel: '',
    totalManagedCourts: 0, commissionRatePct: 0, platformGuarantee: '',
  };
  const myListings = useMemo(() => listings.filter((l) => l.tenantId === tenantId), [listings, tenantId]);

  const [internalActiveTab, setInternalActiveTab] = useState<LessorPortalTabId>('OVERVIEW');
  const activeTab: LessorPortalTabId = controlledTab ?? internalActiveTab;
  const courtWorkspaceActive = (isStaffOnly || canEditFloor) && (activeTab === 'LIVE_COURTS' || activeTab === 'COURTS_INVENTORY');
  const needsCourtSnapshot = courtWorkspaceActive || (isStaffOnly && activeTab === 'OVERVIEW');
  // Keep Hero banner + 12-col Sidebar consistent across every Staff/Manager tab so switching tabs never hides navigation.
  const staffWideSchedule = false;
  const staffWideWorkspace = false;
  const setActiveTab = (next: LessorPortalTabId) => {
    setInternalActiveTab(next);
    onSelectTab?.(next);
  };
  const [focusedServiceGroupId, setFocusedServiceGroupId] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const flashToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 3200);
  };

  const [providerOrders, setProviderOrders] = useState<LessorBookingOrder[]>([]);
  const [orderRevision, setOrderRevision] = useState(0);
  const [courtRefresh, setCourtRefresh] = useState(0);
  const [floorGroup, setFloorGroup] = useState('');
  const [floorArchetype, setFloorArchetype] = useState<VenueFloorArchetype>('PARALLEL_FACING');
  const [selectedCourtId, setSelectedCourtId] = useState<string | null>(null);
  const [inspectedCourtId, setInspectedCourtId] = useState<string | null>(null);
  const selectFloorGroup = (groupId: string) => {
    setFloorGroup(groupId);
    setSelectedCourtId(null);
    setInspectedCourtId(null);
  };
  const [masterEditorTenant, setMasterEditorTenant] = useState<string | null>(null);
  const [floorEditor, setFloorEditor] = useState<{ groupId: string; groupName: string } | null>(null);
  const [courtSnapshot, setCourtSnapshot] = useState<VenueCourtSnapshot | null>(null);
  const [courtStatusError, setCourtStatusError] = useState<string | null>(null);
  const currentCourtSnapshot = courtSnapshot?.tenantId === tenantId ? courtSnapshot : null;
  const [orderFilter, setOrderFilter] = useState<
    'ALL' | 'HELD' | 'CONFIRMED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED'
  >('ALL');
  const [orderSearchInput, setOrderSearchInput] = useState<string>('');
  const [orderSearchQuery, setOrderSearchQuery] = useState<string>('');
  const [orderCourtFilter, setOrderCourtFilter] = useState<string>('ALL');
  const [orderDateScope, setOrderDateScope] = useState<'ALL' | 'TODAY' | 'WEEK'>('ALL');
  const [qrScanInput, setQrScanInput] = useState<string>('');
  const [qrGroupScope, setQrGroupScope] = useState<string>('ALL');
  const [checkinHistoryFilter, setCheckinHistoryFilter] = useState<'ALL' | 'QR_SCAN' | 'PIN_COUNTER'>('ALL');
  const [serverOrderStatusCounts, setServerOrderStatusCounts] = useState<{
    ALL: number;
    HELD: number;
    CANCELLED: number;
    CONFIRMED: number;
    COMPLETED: number;
    NO_SHOW: number;
  } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setOrderSearchQuery(orderSearchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [orderSearchInput]);

  const ordersPageQuery = usePaginatedQuery<
    LessorBookingOrder,
    {
      status: string;
      q: string;
      groupId: string;
      dateScope: 'ALL' | 'TODAY' | 'WEEK';
    }
  >({
    scopeKey: tenantId,
    enabled: Boolean(tenantId) && activeTab === 'ORDERS_CHECKIN',
    initialSize: 20,
    pollIntervalMs: 15_000,
    filters: {
      status: orderFilter,
      q: orderSearchQuery,
      groupId: orderCourtFilter,
      dateScope: orderDateScope,
    },
    fetcher: ({ page, size, filters, signal }) => {
      const range = buildVietnamDateRangeIso(filters.dateScope);
      return fetchVenueOrdersPage({
        tenantId,
        page,
        size,
        status: filters.status === 'ALL' ? undefined : filters.status,
        q: filters.q || undefined,
        groupId: filters.groupId === 'ALL' ? undefined : filters.groupId,
        from: range.from,
        to: range.to,
        signal,
      });
    },
  });

  const checkinHistoryQuery = usePaginatedQuery<CheckInHistoryItem, { method: string; groupId: string }>({
    scopeKey: tenantId,
    enabled: Boolean(tenantId) && activeTab === 'QR_CHECKIN',
    initialSize: 20,
    filters: {
      method: checkinHistoryFilter,
      groupId: qrGroupScope,
    },
    fetcher: ({ page, size, filters, signal }) =>
      fetchCheckInHistoryPage({
        tenantId,
        page,
        size,
        method: filters.method === 'ALL' ? undefined : filters.method,
        groupId: filters.groupId === 'ALL' ? undefined : filters.groupId,
        signal,
      }),
  });

  const checkinHistory = checkinHistoryQuery.items;
  const checkinHistoryLoading = checkinHistoryQuery.isFetching;

  useEffect(() => {
    if (!tenantId) {
      setServerOrderStatusCounts(null);
      return;
    }
    if (activeTab !== 'ORDERS_CHECKIN') return;
    const controller = new AbortController();
    Promise.all([
      fetchVenueOrdersPage({ tenantId, page: 0, size: 1, signal: controller.signal }),
      fetchVenueOrdersPage({ tenantId, page: 0, size: 1, status: 'HELD', signal: controller.signal }),
      fetchVenueOrdersPage({ tenantId, page: 0, size: 1, status: 'CANCELLED', signal: controller.signal }),
      fetchVenueOrdersPage({ tenantId, page: 0, size: 1, status: 'CONFIRMED', signal: controller.signal }),
      fetchVenueOrdersPage({ tenantId, page: 0, size: 1, status: 'COMPLETED', signal: controller.signal }),
      fetchVenueOrdersPage({ tenantId, page: 0, size: 1, status: 'NO_SHOW', signal: controller.signal }),
    ])
      .then(([allP, heldP, cancelledP, confirmedP, completedP, noShowP]) => {
        if (!controller.signal.aborted) {
          setServerOrderStatusCounts({
            ALL: allP.totalElements,
            HELD: heldP.totalElements,
            CANCELLED: cancelledP.totalElements,
            CONFIRMED: confirmedP.totalElements,
            COMPLETED: completedP.totalElements,
            NO_SHOW: noShowP.totalElements,
          });
        }
      })
      .catch(() => {
        // Keep previous summary counts; paginated orders table surfaces load error explicitly.
      });
    return () => controller.abort();
  }, [tenantId, activeTab, orderRevision]);

  const actionableOrders = useMemo(() => {
    const latest = new Map<string, LessorBookingOrder>();
    for (const order of providerOrders) latest.set(order.reservationId, order);
    for (const order of ordersPageQuery.items) latest.set(order.reservationId, order);
    if (courtWorkspaceActive && currentCourtSnapshot) {
      for (const order of currentCourtSnapshot.bookings) latest.set(order.reservationId, order);
    }
    return [...latest.values()];
  }, [providerOrders, ordersPageQuery.items, currentCourtSnapshot, courtWorkspaceActive]);
  const [chatUnreadCount, setChatUnreadCount] = useState<number>(0);
  const [analyticsDays, setAnalyticsDays] = useState<number>(7);
  const [analyticsData, setAnalyticsData] = useState<AnalyticsDashboardData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState<boolean>(false);
  const [reindexingEs, setReindexingEs] = useState<boolean>(false);

  // Physical court units & floor model settings (customizable per venue)
  const [managingUnitsGroupId, setManagingUnitsGroupId] = useState<string | null>(null);
  const [groupUnitsByGroup, setGroupUnitsByGroup] = useState<Record<string, PhysicalCourtUnit[]>>({});
  const [loadingUnitsGroupId, setLoadingUnitsGroupId] = useState<string | null>(null);
  const [unitBusyId, setUnitBusyId] = useState<string | null>(null);
  const [unitAddCount, setUnitAddCount] = useState<number>(1);
  const [unitAddPrefix, setUnitAddPrefix] = useState<string>('SAN_');
  const [unitCustomCodes, setUnitCustomCodes] = useState<string>('');
  const [editingUnitNames, setEditingUnitNames] = useState<Record<string, string>>({});

  const loadUnitsForGroup = async (groupId: string) => {
    setLoadingUnitsGroupId(groupId);
    try {
      const units = await marketplaceApi.getGroupUnits(groupId);
      setGroupUnitsByGroup((prev) => ({ ...prev, [groupId]: units }));
      setEditingUnitNames((prev) => {
        const next = { ...prev };
        for (const u of units) {
          next[u.id] = u.unitNumber;
        }
        return next;
      });
    } catch (error) {
      flashToast(error instanceof Error ? error.message : t('lessorExtra.portal.toasts.loadUnitsError'));
    } finally {
      setLoadingUnitsGroupId(null);
    }
  };

  const handleAddUnitsToGroup = async (
    groupId: string,
    groupName: string,
    mode: 'COUNT' | 'CUSTOM'
  ) => {
    setUnitBusyId(`add:${groupId}`);
    try {
      const customList = unitCustomCodes
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const payload =
        mode === 'CUSTOM'
          ? { unitNumbers: customList }
          : { count: Math.max(1, Math.min(40, unitAddCount)), prefix: unitAddPrefix.trim() || 'SAN_' };
      if (mode === 'CUSTOM' && customList.length === 0) {
        flashToast(t('lessorExtra.portal.toasts.customUnitRequired'));
        return;
      }
      const nextUnits = await marketplaceApi.addGroupUnits(groupId, payload);
      setGroupUnitsByGroup((prev) => ({ ...prev, [groupId]: nextUnits }));
      setEditingUnitNames((prev) => {
        const next = { ...prev };
        for (const u of nextUnits) next[u.id] = u.unitNumber;
        return next;
      });
      setUnitCustomCodes('');
      setCourtRefresh((r) => r + 1);
      flashToast(t('lessorExtra.portal.toasts.unitsUpdated', { groupName, count: nextUnits.length }));
    } catch (error) {
      flashToast(error instanceof Error ? error.message : t('lessorExtra.portal.toasts.addUnitsError'));
    } finally {
      setUnitBusyId(null);
    }
  };

  const handleUpdateUnit = async (
    groupId: string,
    unit: PhysicalCourtUnit,
    patch: { unitNumber?: string; status?: 'ACTIVE' | 'MAINTENANCE' | 'RETIRED' },
    successMsg: string
  ) => {
    setUnitBusyId(unit.id);
    try {
      const updated = await marketplaceApi.updateGroupUnit(unit.id, patch);
      setGroupUnitsByGroup((prev) => {
        const existing = prev[groupId] ?? [];
        const next =
          updated.status === 'RETIRED'
            ? existing.filter((item) => item.id !== unit.id)
            : existing.map((item) => (item.id === unit.id ? updated : item));
        return { ...prev, [groupId]: next };
      });
      setEditingUnitNames((prev) => ({ ...prev, [unit.id]: updated.unitNumber }));
      setCourtRefresh((r) => r + 1);
      flashToast(successMsg);
    } catch (error) {
      flashToast(error instanceof Error ? error.message : t('lessorExtra.portal.toasts.updateUnitError'));
    } finally {
      setUnitBusyId(null);
    }
  };

  // Preserve full-order polling only on tabs that require unpaginated aggregates/schedule/live queue.
  const needsLegacyOrdersSnapshot =
    activeTab === 'OVERVIEW' ||
    activeTab === 'QR_CHECKIN' ||
    activeTab === 'LIVE_COURTS' ||
    activeTab === 'WEEKLY_SCHEDULE';

  useEffect(() => {
    let active = true;
    if (!tenantId) {
      setProviderOrders([]);
      return;
    }
    if (!needsLegacyOrdersSnapshot) return;
    const poll = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const orders = await marketplaceApi.getVenueOrders(tenantId);
        if (active) setProviderOrders(orders);
      } catch (error) {
        if (active) setToastMsg(error instanceof Error ? error.message : t('lessorExtra.portal.toasts.loadOrdersError'));
      }
    };
    void poll();
    const timer = window.setInterval(poll, 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [tenantId, orderRevision, needsLegacyOrdersSnapshot]);

  useEffect(() => {
    if (orderRevision === 0) return;
    if (activeTab === 'ORDERS_CHECKIN') {
      if (orderFilter === 'CONFIRMED') {
        ordersPageQuery.handleRowsRemoved(1);
      } else {
        ordersPageQuery.refresh();
      }
    }
    if (activeTab === 'QR_CHECKIN') {
      checkinHistoryQuery.refresh();
    }
  }, [orderRevision]);

  useEffect(() => {
    if (!tenantId) return;
    let active = true;
    void marketplaceApi
      .listConversationSummaries(tenantId)
      .then((rows) => {
        if (!active) return;
        setChatUnreadCount(rows.reduce((sum, r) => sum + (r.unreadCount || 0), 0));
      })
      .catch(() => {
        // Ignore initial badge fetch errors
      });
    return () => {
      active = false;
    };
  }, [tenantId]);

  useEffect(() => {
    if (!tenantId || !needsCourtSnapshot) return;
    const controller = new AbortController();
    let pending = false;
    setCourtStatusError(null);

    const refresh = async () => {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const snapshot = await marketplaceApi.getVenueCourtStatus(tenantId, controller.signal);
        if (controller.signal.aborted) return;
        setCourtSnapshot(snapshot);
        setCourtStatusError(null);
      } catch (error) {
        if (!controller.signal.aborted) {
          setCourtStatusError(error instanceof Error ? error.message : t('lessorExtra.portal.toasts.loadCourtStatusError'));
        }
      } finally {
        pending = false;
      }
    };

    void refresh();
    const timer = window.setInterval(refresh, 15_000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [tenantId, needsCourtSnapshot, orderRevision, courtRefresh]);

  const loadAnalyticsFromDbOrEs = async () => {
    if (!tenantId || isStaffOnly) return;
    setAnalyticsLoading(true);
    try {
      setAnalyticsData(await marketplaceApi.fetchLessorAnalytics(analyticsDays, tenantId));
    } catch (error) {
      flashToast(error instanceof Error ? error.message : t('lessorExtra.portal.toasts.loadAnalyticsError'));
    } finally {
      setAnalyticsLoading(false);
    }
  };

  useEffect(() => {
    setAnalyticsData(null);
    if (!tenantId || isStaffOnly || (activeTab !== 'OVERVIEW' && activeTab !== 'ESCROW_WALLET')) return;
    let live = true;
    let loading = false;
    const poll = async () => {
      if (loading || document.hidden) return;
      loading = true;
      setAnalyticsLoading(true);
      try {
        const data = await marketplaceApi.fetchLessorAnalytics(analyticsDays, tenantId);
        if (live) setAnalyticsData(data);
      } catch (error) {
        if (live) setToastMsg(error instanceof Error ? error.message : t('lessorExtra.portal.toasts.loadAnalyticsError'));
      } finally {
        loading = false;
        if (live) setAnalyticsLoading(false);
      }
    };
    void poll();
    const timer = window.setInterval(poll, 20_000);
    return () => { live = false; window.clearInterval(timer); };
  }, [activeTab, analyticsDays, tenantId, isStaffOnly, orderRevision]);

  const updateOrderStatus = async (orderId: string, status: 'COMPLETED' | 'NO_SHOW') => {
    try {
      if (status === 'NO_SHOW') {
        const order = selectedDetailOrder?.orderId === orderId
          ? selectedDetailOrder : actionableOrders.find(item => item.orderId === orderId);
        if (!order) throw new Error(t('lessorExtra.portal.toasts.orderNotFound'));
        await marketplaceApi.markNoShow(order.reservationId);
        flashToast(t('lessorExtra.portal.toasts.markedNoShow', { orderId }));
      }
      setOrderRevision((revision) => revision + 1);
    } catch (error) {
      flashToast(error instanceof Error ? error.message : t('lessorExtra.portal.toasts.updateOrderError'));
    }
  };

  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrModalTab, setQrModalTab] = useState<QrModalTabId>('SCANNER');
  const [qrModalAllowedModes, setQrModalAllowedModes] = useState<QrModalTabId[]>([
    'SCANNER',
    'PIN_VERIFY',
  ]);
  const [qrModalOrder, setQrModalOrder] = useState<LessorBookingOrder | null>(null);
  const [qrModalQuery, setQrModalQuery] = useState('');
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null);
  const walkInLocksByUnit: Record<string, string> = {};
  const weeklyFixedBlocks: WeeklyFixedBlock[] = [];
  const handleAddWeeklyFixedBlock = (_block: WeeklyFixedBlock) =>
    flashToast(t('lessorExtra.portal.toasts.weeklyFixedAddUnsupported'));
  const handleRemoveWeeklyFixedBlock = (_blockId: string) =>
    flashToast(t('lessorExtra.portal.toasts.weeklyFixedRemoveUnsupported'));
  const handleToggleWalkInLock = (_groupId: string, _unitNumber: string, _groupName: string) =>
    flashToast(t('lessorExtra.portal.toasts.walkInLockUnsupported'));

  const selectedDetailOrder = useMemo<LessorBookingOrder | null>(
    () => detailOrderId
      ? actionableOrders.find(order => order.reservationId === detailOrderId || order.orderId === detailOrderId) ?? null
      : null,
    [detailOrderId, actionableOrders]
  );

  const selectedDetailCourt = useMemo<PublishedListing | null>(
    () =>
      selectedDetailOrder
        ? myListings.find((l) => l.groupId === selectedDetailOrder.groupId) ??
          listings.find((l) => l.groupId === selectedDetailOrder.groupId) ??
          null
        : null,
    [selectedDetailOrder, myListings, listings]
  );

  const handleUpdateOrderAddOns = () =>
    flashToast(t('lessorExtra.portal.toasts.editOrderAddonsUnsupported'));

  const venueSupportsQr = myListings.some(
    (l) => !l.checkinMode || l.checkinMode === 'QR_STAFF' || l.checkinMode === 'QR_AND_PIN'
  );
  const venueSupportsPin = myListings.some(
    (l) =>
      l.checkinMode === 'PIN_COUNTER' ||
      l.checkinMode === 'MANUAL' ||
      l.checkinMode === 'QR_AND_PIN'
  );

  const openCheckInModalForOrder = (
    order: LessorBookingOrder,
    mode: CheckinVerificationMode
  ) => {
    setQrModalOrder(order);
    if (mode === 'QR_AND_PIN') {
      setQrModalTab('SCANNER');
      setQrModalAllowedModes(['SCANNER', 'PIN_VERIFY']);
      setQrModalQuery(order.qrToken || order.qrCode);
    } else if (mode === 'PIN_COUNTER' || mode === 'MANUAL') {
      setQrModalTab('PIN_VERIFY');
      setQrModalAllowedModes(['PIN_VERIFY']);
      setQrModalQuery('');
    } else {
      setQrModalTab('SCANNER');
      setQrModalAllowedModes(['SCANNER']);
      setQrModalQuery(order.qrToken || order.qrCode);
    }
    setQrModalOpen(true);
  };

  const handlePinFailedAttempt = () => setOrderRevision((revision) => revision + 1);

  const handleManualQrVerify = (e: React.FormEvent) => {
    e.preventDefault();
    const q = qrScanInput.trim();
    const scopedListings =
      qrGroupScope === 'ALL'
        ? myListings
        : myListings.filter((l) => l.groupId === qrGroupScope);
    const activeListings = scopedListings.length > 0 ? scopedListings : myListings;
    const scopedSupportsQr =
      activeListings.length > 0
        ? activeListings.some(
            (l) => !l.checkinMode || l.checkinMode === 'QR_STAFF' || l.checkinMode === 'QR_AND_PIN'
          )
        : venueSupportsQr;
    const scopedSupportsPin =
      activeListings.length > 0
        ? activeListings.some(
            (l) =>
              l.checkinMode === 'PIN_COUNTER' ||
              l.checkinMode === 'MANUAL' ||
              l.checkinMode === 'QR_AND_PIN'
          )
        : venueSupportsPin;

    const matchedPinOrder =
      scopedSupportsPin && q
        ? providerOrders.find(
            (o) =>
              o.orderId.toLowerCase() === q.toLowerCase() ||
              o.orderId.replace('#', '').toLowerCase() === q.replace('#', '').toLowerCase()
          ) ?? null
        : null;

    setQrModalOrder(matchedPinOrder);
    if (scopedSupportsQr && scopedSupportsPin) {
      setQrModalTab('SCANNER');
      setQrModalAllowedModes(['SCANNER', 'PIN_VERIFY']);
      setQrModalQuery(q);
    } else if (scopedSupportsPin) {
      setQrModalTab('PIN_VERIFY');
      setQrModalAllowedModes(['PIN_VERIFY']);
      setQrModalQuery('');
    } else {
      setQrModalTab('SCANNER');
      setQrModalAllowedModes(['SCANNER']);
      setQrModalQuery(q);
    }
    setQrModalOpen(true);
  };

  // --- CREATE NEW COURT GROUP MODAL & INVENTORY FILTER STATE ---
  const [showCreateCourtForm, setShowCreateCourtForm] = useState<boolean>(false);
  const [courtStatusFilter, setCourtStatusFilter] = useState<'ALL' | 'PUBLISHED' | 'PAUSED'>('ALL');
  const [courtSearchQuery, setCourtSearchQuery] = useState<string>('');

  // Per-listing inline price editor
  const [editingPriceGroupId, setEditingPriceGroupId] = useState<string | null>(null);
  const [editBase, setEditBase] = useState<number>(200000);
  const [editMin, setEditMin] = useState<number>(120000);
  const [editMax, setEditMax] = useState<number>(350000);
  const [editDeposit, setEditDeposit] = useState<number>(35);
  const [editAdvanceDays, setEditAdvanceDays] = useState<number>(3);
  const [editAllowNextMonth, setEditAllowNextMonth] = useState<boolean>(false);
  const [editMaxDurationHours, setEditMaxDurationHours] = useState<number>(5);
  const [editBalanceMode, setEditBalanceMode] =
    useState<import('@shared/types/marketplace').BalancePaymentMode>('AT_VENUE');
  const [editPostDraft, setEditPostDraft] = useState<CourtPostSpecsDraft>(() =>
    buildDefaultCourtPostDraft()
  );

  // Per-listing weekly operating hours editor (backed by GET/PATCH /inventory/groups/{id})
  const [editingHoursGroupId, setEditingHoursGroupId] = useState<string | null>(null);
  const [hoursDetailByGroup, setHoursDetailByGroup] = useState<Record<string, ResourceGroupDetail>>({});
  const [hoursDraftByGroup, setHoursDraftByGroup] = useState<Record<string, OperatingHoursWindow[]>>({});
  const [hoursLoadingGroupId, setHoursLoadingGroupId] = useState<string | null>(null);
  const [hoursSavingGroupId, setHoursSavingGroupId] = useState<string | null>(null);
  const [hoursErrorByGroup, setHoursErrorByGroup] = useState<Record<string, string | null>>({});

  const loadGroupOperatingHours = async (groupId: string) => {
    setHoursLoadingGroupId(groupId);
    setHoursErrorByGroup((prev) => ({ ...prev, [groupId]: null }));
    try {
      const detail = await marketplaceApi.getResourceGroup(groupId);
      const normalized = (detail.operatingHours ?? []).map((w) => ({
        dayOfWeek: w.dayOfWeek,
        opensAt: normalizeTimeToApi(w.opensAt),
        closesAt: normalizeTimeToApi(w.closesAt),
        closesNextDay: Boolean(w.closesNextDay),
      }));
      setHoursDetailByGroup((prev) => ({ ...prev, [groupId]: detail }));
      setHoursDraftByGroup((prev) => ({ ...prev, [groupId]: normalized }));
    } catch (error) {
      setHoursErrorByGroup((prev) => ({
        ...prev,
        [groupId]: error instanceof Error ? error.message : t('lessorExtra.portal.toasts.loadHoursError'),
      }));
    } finally {
      setHoursLoadingGroupId((prev) => (prev === groupId ? null : prev));
    }
  };

  const handleSaveOperatingHours = async (court: PublishedListing) => {
    if (isStaffOnly) return;
    const groupId = court.groupId;
    const detail = hoursDetailByGroup[groupId];
    const slotMinutes = detail?.slotMinutes ?? court.slotMinutes ?? 60;
    const draft = (hoursDraftByGroup[groupId] ?? []).map((w) => ({
      dayOfWeek: w.dayOfWeek,
      opensAt: normalizeTimeToApi(w.opensAt),
      closesAt: normalizeTimeToApi(w.closesAt),
      closesNextDay: Boolean(w.closesNextDay),
    }));
    const clientErr = validateOperatingHoursDraft(draft, slotMinutes, t);
    if (clientErr) {
      setHoursErrorByGroup((prev) => ({ ...prev, [groupId]: clientErr }));
      return;
    }
    setHoursSavingGroupId(groupId);
    setHoursErrorByGroup((prev) => ({ ...prev, [groupId]: null }));
    try {
      await marketplaceApi.updateGroupSettings(groupId, { operatingHours: draft });
      await loadGroupOperatingHours(groupId);
      flashToast(t('lessorExtra.portal.toasts.hoursSaved', { groupName: court.groupName }));
    } catch (error) {
      setHoursErrorByGroup((prev) => ({
        ...prev,
        [groupId]: formatOperatingHoursSaveError(error, slotMinutes, t),
      }));
    } finally {
      setHoursSavingGroupId((prev) => (prev === groupId ? null : prev));
    }
  };

  const filteredMyListings = useMemo(() => {
    const q = courtSearchQuery.trim().toLowerCase();
    return myListings.filter((c) => {
      const isPub = c.published !== false;
      if (courtStatusFilter === 'PUBLISHED' && !isPub) return false;
      if (courtStatusFilter === 'PAUSED' && isPub) return false;
      if (q) {
        return (
          c.groupName.toLowerCase().includes(q) ||
          c.sportName.toLowerCase().includes(q) ||
          c.venueAddress.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [myListings, courtStatusFilter, courtSearchQuery]);

  // --- SHOP PROFILE & STAFF ACCOUNTS STATE ---
  const [sloganDraft, setSloganDraft] = useState<string>(activeProvider.shopSlogan ?? '');
  const [voucherDraft, setVoucherDraft] = useState<string>(activeProvider.voucherLabel ?? '');
  const [responseDraft, setResponseDraft] = useState<string>(
    activeProvider.responseTimeLabel ?? t('lessorExtra.portal.defaultResponseTime')
  );

  useEffect(() => {
    setSloganDraft(activeProvider.shopSlogan ?? '');
    setVoucherDraft(activeProvider.voucherLabel ?? '');
    setResponseDraft(activeProvider.responseTimeLabel ?? t('lessorExtra.portal.defaultResponseTime'));
  }, [activeProvider, t]);

  const [myStaffMembers, setStaffList] = useState<VenueStaffAccount[]>([]);
  const [staffName, setStaffName] = useState('');
  const [staffUsername, setStaffUsername] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [staffEmail, setStaffEmail] = useState('');

  useEffect(() => {
    let active = true;
    setStaffList([]);
    if (tenantId && !isStaffOnly && activeTab === 'SHOP_AND_STAFF') {
      marketplaceApi.getVenueStaff(tenantId)
        .then((staff) => { if (active) setStaffList(staff); })
        .catch((error) => { if (active) flashToast(error.message); });
    }
    return () => { active = false; };
  }, [tenantId, isStaffOnly, activeTab]);

  const handleCreateStaffAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId || staffPassword.length < 8) return;
    const [firstName, ...lastNames] = staffName.trim().split(/\s+/);
    try {
      const staff = await marketplaceApi.createVenueStaff(tenantId, {
        username: staffUsername.trim(), email: staffEmail.trim(), password: staffPassword,
        firstName, lastName: lastNames.join(' ') || firstName,
      });
      setStaffList((current) => [...current, staff]);
      setStaffName('');
      setStaffUsername('');
      setStaffEmail('');
      setStaffPassword('');
      flashToast(t('lessorExtra.portal.toasts.staffCreated', { username: staff.username }));
    } catch (error) {
      flashToast(error instanceof Error ? error.message : t('lessorExtra.portal.toasts.createStaffError'));
    }
  };

  const [debtQr, setDebtQr] = useState<Awaited<ReturnType<typeof marketplaceApi.requestCommissionDebtQr>> | null>(null);
  const [debtError, setDebtError] = useState('');
  useEffect(() => { setDebtQr(null); setDebtError(''); }, [tenantId]);
  useEffect(() => {
    if (!debtQr || !tenantId) return;
    let active = true;
    const timer = window.setInterval(async () => {
      if (Date.parse(debtQr.expiresAt) <= Date.now()) { setDebtQr(null); return; }
      try {
        const wallet = await marketplaceApi.getTenantEscrowWallet(tenantId);
        if (active) { setEscrowWallet(wallet); if (wallet.commissionDebt !== debtQr.amount) setDebtQr(null); }
      } catch { /* Retry while the QR remains valid. */ }
    }, 5000);
    return () => { active = false; window.clearInterval(timer); };
  }, [debtQr, tenantId]);
  const [escrowWallet, setEscrowWallet] = useState<PartnerEscrowWallet | null>(null);
  const [escrowWalletLoading, setEscrowWalletLoading] = useState<boolean>(false);
  const [escrowWalletError, setEscrowWalletError] = useState<string | null>(null);
  const [walletRefreshTick, setWalletRefreshTick] = useState<number>(0);
  const [payoutReqAmount, setPayoutReqAmount] = useState<string>('');
  const [payoutReqNote, setPayoutReqNote] = useState<string>('');
  const [payoutReqSubmitting, setPayoutReqSubmitting] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    if (tenantId && !isStaffOnly) {
      setEscrowWalletLoading(true);
      setEscrowWalletError(null);
      marketplaceApi
        .getTenantEscrowWallet(tenantId)
        .then((w) => {
          if (!active) return;
          setEscrowWallet(w);
          setEscrowWalletError(null);
          if (w.withdrawableBalance > 0) {
            setPayoutReqAmount(String(w.withdrawableBalance));
          }
        })
        .catch((err) => {
          if (active) {
            setEscrowWallet(null);
            setEscrowWalletError(
              err instanceof Error && err.message
                ? err.message
                : isVi
                  ? 'Không thể tải dữ liệu ví ký quỹ đối tác.'
                  : 'Unable to load partner escrow wallet.'
            );
          }
        })
        .finally(() => {
          if (active) setEscrowWalletLoading(false);
        });
    }
    return () => {
      active = false;
    };
  }, [tenantId, isStaffOnly, activeTab, orderRevision, walletRefreshTick, isVi]);

  const handleSubmitPayoutRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId || !escrowWallet) return;
    const amt = Number(payoutReqAmount);
    if (!Number.isFinite(amt) || amt < 1000) {
      flashToast(
        isVi
          ? 'Số tiền đề nghị đối soát tối thiểu là 1.000₫.'
          : 'Minimum payout request amount is 1,000 VND.'
      );
      return;
    }
    if (amt > escrowWallet.withdrawableBalance) {
      flashToast(
        isVi
          ? `Số tiền yêu cầu vượt quá số dư khả dụng (${formatVnd(escrowWallet.withdrawableBalance)}).`
          : `Requested amount exceeds available balance (${formatVnd(escrowWallet.withdrawableBalance)}).`
      );
      return;
    }
    setPayoutReqSubmitting(true);
    try {
      const receipt = await marketplaceApi.submitTenantPayoutRequest(tenantId, {
        amount: amt,
        note: payoutReqNote.trim(),
      });
      flashToast(
        t('lessorExtra.portal.toasts.payoutSuccess', {
          amount: formatVnd(receipt.requestedAmount),
          code: receipt.requestCode,
        })
      );
      setPayoutReqNote('');
      const refreshed = await marketplaceApi.getTenantEscrowWallet(tenantId);
      setEscrowWallet(refreshed);
    } catch (error) {
      flashToast(error instanceof Error ? error.message : t('lessorExtra.portal.toasts.payoutError'));
    } finally {
      setPayoutReqSubmitting(false);
    }
  };

  // --- COMPUTED METRICS FOR THIS LESSOR (100% REAL DATA FROM DB/ES + STORED ORDERS) ---
  const metrics = useMemo(() => {
    const publishedGroups = myListings.filter((l) => l.published !== false);
    const totalPhysicalCourts = myListings.reduce(
      (sum, l) => sum + (l.totalUnits ?? l.upcomingSlots[0]?.totalCapacity ?? 0),
      0
    );
    const totalActiveAddons = myListings.reduce(
      (sum, l) => sum + (l.addOnServices ?? []).filter((s) => s.enabled !== false).length,
      0
    );
    const useRemoteAnalytics =
      analyticsData && analyticsData.dataSource !== 'LOCAL_SESSION_DB';

    const confirmedOrCompleted = providerOrders.filter(
      (o) => o.status === 'CONFIRMED' || o.status === 'COMPLETED'
    );
    const localGross = confirmedOrCompleted.reduce((s, o) => s + o.courtPrice + o.addOnTotal, 0);
    const localEscrow = providerOrders
      .filter((o) => o.status === 'CONFIRMED' || o.status === 'HELD')
      .reduce((s, o) => s + o.paidEscrow, 0);
    const localCompletedGross = providerOrders
      .filter((o) => o.status === 'COMPLETED')
      .reduce((s, o) => s + o.courtPrice + o.addOnTotal, 0);

    const grossRevenue = useRemoteAnalytics ? analyticsData.grossRevenue : localGross;
    const escrowHeld = useRemoteAnalytics ? analyticsData.escrowHeld : localEscrow;
    const weeklyGross = useRemoteAnalytics ? analyticsData.grossRevenue : localCompletedGross;
    const commissionAmt = useRemoteAnalytics
      ? analyticsData.commissionAmount
      : Math.round((localCompletedGross * activeProvider.commissionRatePct) / 100);
    const withdrawableBalance = escrowWallet?.withdrawableBalance ?? 0;

    return {
      publishedCount: publishedGroups.length,
      totalGroups: myListings.length,
      totalPhysicalCourts,
      totalActiveAddons,
      pendingCheckins: useRemoteAnalytics
        ? analyticsData.pendingCheckins
        : providerOrders.filter((o) => o.status === 'CONFIRMED').length,
      grossRevenue,
      escrowHeld,
      weeklyGross,
      commissionAmt,
      withdrawableBalance,
    };
  }, [myListings, providerOrders, activeProvider.commissionRatePct, escrowWallet, analyticsData]);

  const navItems: {
    id: LessorPortalTabId;
    label: string;
    sub: string;
    badge?: string;
    staffAllowed?: boolean;
  }[] = [
    {
      id: 'OVERVIEW',
      label: t('lessorExtra.portal.nav.overviewLabel'),
      sub: t('lessorExtra.portal.nav.overviewSub'),
      staffAllowed: true,
    },
    {
      id: 'QR_CHECKIN',
      label: t('lessorExtra.portal.nav.qrCheckinLabel'),
      sub: t('lessorExtra.portal.nav.qrCheckinSub'),
      badge: t('lessorExtra.portal.nav.qrCheckinBadge', { count: metrics.pendingCheckins }),
      staffAllowed: true,
    },
    {
      id: 'ORDERS_CHECKIN',
      label: t('lessorExtra.portal.nav.ordersLabel'),
      sub: t('lessorExtra.portal.nav.ordersSub'),
      badge: t('lessorExtra.portal.nav.ordersBadge', { count: serverOrderStatusCounts?.ALL ?? providerOrders.length }),
      staffAllowed: true,
    },
    {
      id: 'LIVE_COURTS',
      label: isAdminInspector ? t('lessorExtra.portal.nav.liveCourtsLabelAdmin') : t('lessorExtra.portal.nav.liveCourtsLabel'),
      sub: t('lessorExtra.portal.nav.liveCourtsSub'),
      badge: t('lessorExtra.portal.nav.liveCourtsBadge', { count: currentCourtSnapshot?.bookings.length ?? actionableOrders.length }),
      staffAllowed: true,
    },
    {
      id: 'WEEKLY_SCHEDULE',
      label: t('lessorExtra.portal.nav.weeklyScheduleLabel'),
      sub: t('lessorExtra.portal.nav.weeklyScheduleSub'),
      badge: weeklyFixedBlocks.length > 0
        ? t('lessorExtra.portal.nav.weeklyScheduleBadgeFixed', { count: weeklyFixedBlocks.length })
        : t('lessorExtra.portal.nav.weeklyScheduleBadgeDefault'),
      staffAllowed: true,
    },
    {
      id: 'COURTS_INVENTORY',
      label: t('lessorExtra.portal.nav.courtsInventoryLabel'),
      sub: t('lessorExtra.portal.nav.courtsInventorySub'),
      badge: `${metrics.publishedCount}/${metrics.totalGroups}`,
      staffAllowed: true,
    },
    {
      id: 'ADDON_PRODUCTS',
      label: t('lessorExtra.portal.nav.addonsLabel'),
      sub: t('lessorExtra.portal.nav.addonsSub'),
      badge: t('lessorExtra.portal.nav.addonsBadge', { count: metrics.totalActiveAddons }),
      staffAllowed: false,
    },
    {
      id: 'YIELD_PRICING',
      label: t('lessorExtra.portal.nav.yieldPricingLabel'),
      sub: t('lessorExtra.portal.nav.yieldPricingSub'),
      staffAllowed: false,
    },
    {
      id: 'SHOP_AND_STAFF',
      label: t('lessorExtra.portal.nav.shopAndStaffLabel'),
      sub: t('lessorExtra.portal.nav.shopAndStaffSub'),
      staffAllowed: false,
    },
    {
      id: 'REVIEWS',
      label: t('lessorExtra.portal.nav.reviewsLabel'),
      sub: t('lessorExtra.portal.nav.reviewsSub'),
      staffAllowed: false,
    },
    {
      id: 'ESCROW_WALLET',
      label: t('lessorExtra.portal.nav.escrowWalletLabel'),
      sub: t('lessorExtra.portal.nav.escrowWalletSub', { rate: activeProvider.commissionRatePct }),
      staffAllowed: false,
    },
    {
      id: 'NEWS_EVENTS',
      label: t('header.newsEvents.navLabel'),
      sub: t('header.newsEvents.navSub'),
      badge: '•',
      staffAllowed: true,
    },
  ];

  const visibleNavItems = navItems.filter((item) => !isStaffOnly || item.staffAllowed);

  const orderStatusCounts = useMemo(() => {
    if (serverOrderStatusCounts) {
      return serverOrderStatusCounts;
    }
    return {
      ALL: providerOrders.length,
      HELD: providerOrders.filter((o) => o.status === 'HELD').length,
      CANCELLED: providerOrders.filter((o) => o.status === 'CANCELLED').length,
      CONFIRMED: providerOrders.filter((o) => o.status === 'CONFIRMED').length,
      COMPLETED: providerOrders.filter((o) => o.status === 'COMPLETED').length,
      NO_SHOW: providerOrders.filter((o) => o.status === 'NO_SHOW').length,
    };
  }, [serverOrderStatusCounts, providerOrders]);

  const paginatedOrders = ordersPageQuery.items;

  return (
    <section id="command-center" className={embeddedForAdmin ? 'py-2' : 'py-10 sm:py-14'}>
      <div className={embeddedForAdmin ? 'space-y-6'
        : `mx-auto space-y-6 px-4 sm:px-8 ${staffWideWorkspace ? 'max-w-[1760px] lg:space-y-4' : 'max-w-[1420px]'}`}>
        {/* TOP EXECUTIVE PARTNER COMMAND HEADER */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.36, ease: EXPO_EASE }}
          className={`relative overflow-hidden rounded-[28px] border border-[#16422C]/20 bg-gradient-to-br from-[#0B2218] via-[#123524] to-[#0F172A] p-6 text-white shadow-[0_24px_60px_rgba(6,23,16,0.22)] sm:p-8
          ${staffWideWorkspace ? 'lg:hidden print:hidden' : ''}`}>
          <div
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-[#84CC16]/12 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative z-10 flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-[#E7F7D4] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                  {isStaffOnly
                    ? t('lessorExtra.portal.header.roleStaff')
                    : isAdminInspector
                      ? t('lessorExtra.portal.header.roleAdmin')
                      : t('lessorExtra.portal.header.roleLessor')}
                </span>
                <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-medium text-emerald-100">
                  {activeProvider.verified ? '✓ ' : ''}
                  {activeProvider.legalEntityType || (isVi ? 'Đối tác cụm sân' : 'Venue Partner')}
                </span>
                <span className="rounded-full border border-white/15 bg-black/25 px-3 py-1 text-[11px] text-white/80">
                  {t('lessorExtra.portal.header.accountLabel', { username: session.username })}
                </span>
              </div>

              <h1 className="text-2xl sm:text-[32px] font-bold tracking-[-0.025em] leading-tight text-white">
                {activeProvider.providerName}
              </h1>
              <p className="max-w-2xl text-xs sm:text-sm text-emerald-100/80">
                {[activeProvider.district, activeProvider.city].filter(Boolean).join(', ')
                  ? `${[activeProvider.district, activeProvider.city].filter(Boolean).join(', ')} • `
                  : ''}
                {t('lessorExtra.portal.header.managedGroupsSummary', {
                  groups: metrics.totalGroups,
                  courts: metrics.totalPhysicalCourts,
                  commission: activeProvider.commissionRatePct,
                })}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {isAdminInspector && (
                <div className="rounded-full bg-white px-1 py-0.5 text-[#0F172A]">
                  <PillSelect
                    prefix={t('lessorExtra.portal.header.partnerSelectPrefix')}
                    ariaLabel={t('lessorExtra.portal.header.partnerSelectAria')}
                    value={activeProvider.providerId}
                    onChange={setSelectedProviderId}
                    options={allProviders.map((p) => ({
                      value: p.providerId,
                      label: `${p.providerName} (${p.city})`,
                    }))}
                  />
                </div>
              )}

              {onOpenPublicShop && (
                <ActionButton
                  variant="glass"
                  size="sm"
                  arrow="up-right"
                  onClick={() => onOpenPublicShop(activeProvider.providerId)}
                >
                  {t('lessorExtra.portal.header.viewPublicShopBtn')}
                </ActionButton>
              )}

              {!isStaffOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('COURTS_INVENTORY');
                    setShowCreateCourtForm(true);
                  }}
                  className="rounded-full bg-[#E7F7D4] px-4 py-2 text-xs font-bold text-[#16422C] transition hover:bg-white"
                >
                  {t('lessorExtra.portal.header.createGroupBtn')}
                </button>
              )}

              {onLogout && !embeddedForAdmin && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="rounded-full border border-white/25 bg-white/8 px-3.5 py-2 text-xs font-semibold text-white/90 hover:bg-white/18"
                >
                  {t('lessorExtra.portal.header.logoutBtn')}
                </button>
              )}
            </div>
          </div>
        </motion.div>

        {/* GLOBAL LIVE FEEDBACK BANNER */}
        <AnimatePresence>
          {toastMsg && (
            <motion.div
              role="status"
              aria-live="polite"
              initial={{ opacity: 0, y: -8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              className="rounded-2xl border border-[#16422C]/30 bg-[#E7F7D4]/70 px-5 py-3 text-xs sm:text-sm font-semibold text-[#16422C] shadow-xs"
            >
              {toastMsg}
            </motion.div>
          )}
        </AnimatePresence>

        {/* MAIN 12-COL SAAS WORKSPACE */}
        <div className={`grid grid-cols-1 items-start gap-6 ${staffWideWorkspace ? 'lg:gap-3' : 'lg:grid-cols-12'}`}>
          <aside className={staffWideWorkspace ? 'space-y-4 xl:hidden print:hidden' : 'space-y-4 lg:sticky lg:top-24 lg:col-span-3'}>
            <nav
              aria-label={t('lessorExtra.portal.navAria')}
              className={`space-y-1 rounded-[26px] border border-neutral-200/90 bg-white p-3 shadow-xs
                ${staffWideWorkspace ? 'lg:grid lg:grid-cols-4 lg:gap-1 lg:space-y-0 lg:rounded-2xl lg:p-1.5' : ''}`}
            >
              {visibleNavItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full rounded-2xl px-3.5 py-3 text-left transition-all ${
                      active
                        ? 'bg-[#16422C] text-white shadow-sm'
                        : 'text-[#0F172A] hover:bg-[#F4F8F4]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold">{item.label}</span>
                      {item.badge && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                            active
                              ? 'bg-[#E7F7D4] text-[#16422C]'
                              : 'bg-[#F1F5F9] text-neutral-600'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <p
                      className={`mt-0.5 text-[11px] line-clamp-1 ${
                        active ? 'text-emerald-100/85' : 'text-neutral-500'
                      }`}
                    >
                      {item.sub}
                    </p>
                  </button>
                );
              })}
            </nav>

            {/* Quick Support & Live Chat Status Card — primary entry point to open/close Messenger workspace */}
            <div
              className={`space-y-3 rounded-[24px] border bg-white p-4 text-xs shadow-xs transition ${
                activeTab === 'MESSAGES'
                  ? 'border-[#16422C]/45 ring-2 ring-[#16422C]/15'
                  : 'border-neutral-200/90'
              } ${staffWideWorkspace ? 'lg:hidden' : ''}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-[#0F172A]">{t('lessorExtra.portal.chatCard.title')}</span>
                <div className="flex items-center gap-1.5">
                  {chatUnreadCount > 0 && (
                    <span className="rounded-full bg-[#16422C] px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                      {t('lessorExtra.portal.chatCard.unreadBadge', { count: chatUnreadCount })}
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                      staffChatEnabled
                        ? 'bg-[#E7F7D4] text-[#16422C]'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {staffChatEnabled ? t('lessorExtra.portal.chatCard.statusOn') : t('lessorExtra.portal.chatCard.statusOff')}
                  </span>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-neutral-500">
                {t('lessorExtra.portal.chatCard.responseRateLabel')}{' '}
                <strong>{activeProvider.responseRatePct}%</strong> ({activeProvider.responseTimeLabel}).
              </p>
              <div className={isStaffOnly ? 'grid grid-cols-1 gap-2' : 'grid grid-cols-2 gap-2'}>
                <button
                  type="button"
                  onClick={() => setActiveTab(activeTab === 'MESSAGES' ? 'OVERVIEW' : 'MESSAGES')}
                  className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-[11px] font-semibold transition ${
                    activeTab === 'MESSAGES'
                      ? 'bg-[#16422C] text-white shadow-xs hover:bg-[#1E583B]'
                      : 'bg-[#0F172A] text-white hover:bg-[#16422C]'
                  }`}
                >
                  <MessageSquare className="h-3.5 w-3.5" />
                  {activeTab === 'MESSAGES' ? t('lessorExtra.portal.chatCard.closeChatBtn') : t('lessorExtra.portal.chatCard.openChatBtn')}
                </button>
                {!isStaffOnly && (
                  <button
                    type="button"
                    onClick={onToggleStaffChat}
                    className="rounded-xl border border-neutral-200 bg-[#F8FAFC] py-2 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-100"
                  >
                    {staffChatEnabled ? t('lessorExtra.portal.chatCard.disableStaffBtn') : t('lessorExtra.portal.chatCard.enableStaffBtn')}
                  </button>
                )}
              </div>
            </div>
          </aside>

          {/* RIGHT 9 COLS: ACTIVE MODULE WORKSPACE */}
          <div className={`min-w-0 ${staffWideWorkspace ? '' : 'lg:col-span-9'}`}>
            <AnimatePresence mode="wait">
              {/* ===================================================================== */}
              {/* TAB 1: OVERVIEW & LIVE QR CHECK-IN / BOOKING DESK                     */}
              {/* ===================================================================== */}
              {activeTab === 'OVERVIEW' && (
                <motion.div
                  key="lessor-overview"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                  className="space-y-6"
                >
                  {isStaffOnly ? (
                    tenantId && (
                      <VenueOperationsDashboard
                        tenantId={tenantId}
                        revision={orderRevision}
                        orders={providerOrders}
                        courtSnapshot={currentCourtSnapshot}
                      />
                    )
                  ) : (
                    <>
                      {/* 4 Executive KPI Cards with Staggered Reveal + Animated Count-up */}
                      <motion.div
                        variants={DASHBOARD_STAGGER_CONTAINER}
                        initial="hidden"
                        animate="show"
                        className="grid grid-cols-2 gap-3.5 xl:grid-cols-4"
                      >
                        <motion.div
                          variants={DASHBOARD_STAGGER_ITEM}
                          className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs"
                        >
                          <span className="text-[11px] font-semibold text-neutral-500">
                            {t('lessorExtra.portal.overview.kpiRevenueLabel', { days: analyticsDays })}
                          </span>
                          <div className="mt-1.5 text-xl sm:text-2xl font-bold tabular-nums text-[#0F172A]">
                            <AnimatedCounter value={metrics.grossRevenue} formatAsVnd />
                          </div>
                          <span className="mt-1 inline-block text-[11px] font-semibold text-[#16422C]">
                            {t('lessorExtra.portal.overview.kpiRevenueHint')}
                          </span>
                        </motion.div>

                        <motion.div
                          variants={DASHBOARD_STAGGER_ITEM}
                          className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs"
                        >
                          <span className="text-[11px] font-semibold text-neutral-500">
                            {isVi ? 'Tạm giữ Escrow (chờ hoàn tất)' : 'Held in Escrow (pending release)'}
                          </span>
                          <div className="mt-1.5 text-xl sm:text-2xl font-bold tabular-nums text-[#0E4F7E]">
                            <AnimatedCounter value={metrics.escrowHeld} formatAsVnd />
                          </div>
                          <span className="mt-1 inline-block text-[11px] tabular-nums text-neutral-600">
                            {isVi ? 'Khả dụng đề nghị đối soát:' : 'Available to request:'}{' '}
                            <strong className="text-[#16422C]">
                              {escrowWallet ? formatVnd(escrowWallet.withdrawableBalance) : '—'}
                            </strong>
                          </span>
                        </motion.div>

                        <motion.div
                          variants={DASHBOARD_STAGGER_ITEM}
                          className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs"
                        >
                          <span className="text-[11px] font-semibold text-neutral-500">
                            {t('lessorExtra.portal.overview.kpiPendingLabel')}
                          </span>
                          <div className="mt-1.5 text-xl sm:text-2xl font-bold tabular-nums text-[#16422C]">
                            <AnimatedCounter value={metrics.pendingCheckins} suffix={t('lessorExtra.portal.slotCountSuffix')} />
                          </div>
                          <span className="mt-1 inline-block text-[11px] text-neutral-500">
                            {t('lessorExtra.portal.overview.kpiPendingHint')}
                          </span>
                        </motion.div>

                        <motion.div
                          variants={DASHBOARD_STAGGER_ITEM}
                          className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs"
                        >
                          <span className="text-[11px] font-semibold text-neutral-500">
                            {t('lessorExtra.portal.overview.kpiScaleLabel')}
                          </span>
                          <div className="mt-1.5 tabular-nums text-xl sm:text-2xl font-bold text-[#0F172A]">
                            {t('lessorExtra.portal.overview.kpiScaleValue', { published: metrics.publishedCount, total: metrics.totalGroups })}
                          </div>
                          <span className="mt-1 inline-block text-[11px] text-neutral-500">
                            {t('lessorExtra.portal.overview.kpiScaleHint', { courts: metrics.totalPhysicalCourts, addons: metrics.totalActiveAddons })}
                          </span>
                        </motion.div>
                      </motion.div>

                      {/* Interactive Revenue, Occupancy & Channel Charts Dashboard */}
                      {analyticsData && (
                        <LessorAnalyticsDashboard
                          mode="LESSOR"
                          analytics={analyticsData}
                          days={analyticsDays}
                          onChangeDays={setAnalyticsDays}
                          loading={analyticsLoading}
                          reindexing={reindexingEs}
                          onReindexEs={isAdminInspector ? async () => {
                            setReindexingEs(true);
                            try {
                              const res = await marketplaceApi.triggerElasticsearchReindex();
                              flashToast(res.message);
                              await loadAnalyticsFromDbOrEs();
                            } catch (error) {
                              flashToast(error instanceof Error ? error.message : t('lessorExtra.portal.toasts.reindexError'));
                            } finally {
                              setReindexingEs(false);
                            }
                          } : undefined}
                        />
                      )}
                    </>
                  )}

                  {/* Compact Quick Link to Dedicated Order & Check-in Workspace */}
                  <div className="flex flex-col gap-3 rounded-[24px] border border-[#16422C]/20 bg-[#F4F8F4] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="space-y-0.5">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                        {t('lessorExtra.portal.overview.dispatchTitle')}
                      </span>
                      <p className="text-xs text-neutral-600">
                        {t('lessorExtra.portal.overview.dispatchSummary', {
                          pending: metrics.pendingCheckins,
                          total: providerOrders.length,
                        })}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <ActionButton
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setActiveTab('QR_CHECKIN')}
                      >
                        {t('lessorExtra.portal.overview.openQrDeskBtn', { count: metrics.pendingCheckins })}
                      </ActionButton>
                      <ActionButton
                        type="button"
                        variant="forest"
                        size="sm"
                        onClick={() => setActiveTab('ORDERS_CHECKIN')}
                      >
                        {t('lessorExtra.portal.overview.openOrdersListBtn', { count: providerOrders.length })}
                      </ActionButton>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* ===================================================================== */}
              {/* TAB 1A: DEDICATED QR & PIN CHECK-IN COUNTER WORKSPACE                 */}
              {/* ===================================================================== */}
              {activeTab === 'QR_CHECKIN' && (
                <motion.div
                  key="lessor-qr-checkin"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                  className="space-y-5"
                >
                  {/* 3 Dedicated Check-in KPI Cards */}
                  <motion.div
                    variants={DASHBOARD_STAGGER_CONTAINER}
                    initial="hidden"
                    animate="show"
                    className="grid grid-cols-1 gap-3 sm:grid-cols-3"
                  >
                    <motion.div
                      variants={DASHBOARD_STAGGER_ITEM}
                      whileHover={{ y: -2 }}
                      className="rounded-[22px] border border-[#154C40] bg-gradient-to-br from-[#113A34] via-[#175046] to-[#237159] p-4 text-white shadow-xs transition-shadow hover:shadow-md"
                    >
                      <span className="text-[11px] font-semibold text-emerald-100/85">{t('lessorExtra.portal.qrDesk.kpiPending')}</span>
                      <div className="mt-1 text-2xl font-bold tabular-nums">
                        <AnimatedCounter value={orderStatusCounts.CONFIRMED} suffix={t('lessorExtra.portal.slotCountSuffix')} />
                      </div>
                    </motion.div>
                    <motion.div
                      variants={DASHBOARD_STAGGER_ITEM}
                      whileHover={{ y: -2 }}
                      className="rounded-[22px] border border-[#DFECE9] bg-[#F5FAF9] p-4 text-[#153F37] transition-shadow hover:shadow-md"
                    >
                      <span className="text-[11px] font-semibold text-[#3B594D]">{t('lessorExtra.portal.qrDesk.kpiCompleted')}</span>
                      <div className="mt-1 text-2xl font-bold tabular-nums">
                        <AnimatedCounter value={orderStatusCounts.COMPLETED} suffix={t('lessorExtra.portal.slotCountSuffix')} />
                      </div>
                    </motion.div>
                    <motion.div
                      variants={DASHBOARD_STAGGER_ITEM}
                      whileHover={{ y: -2 }}
                      className="rounded-[22px] border border-rose-200 bg-rose-50/70 p-4 text-rose-800 transition-shadow hover:shadow-md"
                    >
                      <span className="text-[11px] font-semibold text-rose-700">{t('lessorExtra.portal.qrDesk.kpiNoShow')}</span>
                      <div className="mt-1 text-2xl font-bold tabular-nums">
                        <AnimatedCounter value={orderStatusCounts.NO_SHOW} suffix={t('lessorExtra.portal.slotCountSuffix')} />
                      </div>
                    </motion.div>
                  </motion.div>

                  {/* Adaptive Venue Verification Center */}
                  {(() => {
                    const scopedListings =
                      qrGroupScope === 'ALL'
                        ? myListings
                        : myListings.filter((l) => l.groupId === qrGroupScope);
                    const deskQr = scopedListings.some(
                      (l) => !l.checkinMode || l.checkinMode === 'QR_STAFF' || l.checkinMode === 'QR_AND_PIN'
                    );
                    const deskPin = scopedListings.some(
                      (l) =>
                        l.checkinMode === 'PIN_COUNTER' ||
                        l.checkinMode === 'MANUAL' ||
                        l.checkinMode === 'QR_AND_PIN'
                    );
                    const pinOnlyDesk = deskPin && !deskQr;
                    const qrOnlyDesk = deskQr && !deskPin;

                    return (
                      <div className="rounded-[26px] border border-[#DCEAE7] bg-white p-5 sm:p-6 shadow-[0_12px_40px_rgba(21,49,43,0.06)] space-y-5">
                        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                          <div className="space-y-1.5">
                            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECF7F2] px-3 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[#145D4A]">
                              {pinOnlyDesk ? (
                                <>
                                  <KeyRound className="h-3.5 w-3.5" /> {t('lessorExtra.portal.qrDesk.badgePinOnly')}
                                </>
                              ) : qrOnlyDesk ? (
                                <>
                                  <QrCode className="h-3.5 w-3.5" /> {t('lessorExtra.portal.qrDesk.badgeQrOnly')}
                                </>
                              ) : (
                                <>
                                  <QrCode className="h-3.5 w-3.5" /> {t('lessorExtra.portal.qrDesk.badgeMixed')}
                                </>
                              )}
                            </span>
                            <h3 className="text-lg sm:text-xl font-bold text-[#152938]">
                              {pinOnlyDesk
                                ? t('lessorExtra.portal.qrDesk.headingPinOnly')
                                : qrOnlyDesk
                                  ? t('lessorExtra.portal.qrDesk.headingQrOnly')
                                  : t('lessorExtra.portal.qrDesk.headingMixed')}
                            </h3>
                            <p className="text-xs text-neutral-600">
                              {pinOnlyDesk
                                ? t('lessorExtra.portal.qrDesk.descPinOnly')
                                : qrOnlyDesk
                                  ? t('lessorExtra.portal.qrDesk.descQrOnly')
                                  : t('lessorExtra.portal.qrDesk.descMixed')}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 xl:shrink-0">
                            {myListings.length > 1 && (
                              <div className="min-w-[190px]">
                                <PillSelect
                                  variant="soft"
                                  ariaLabel={t('lessorExtra.portal.qrDesk.scopeAria')}
                                  value={qrGroupScope}
                                  onChange={(val) => {
                                    setQrGroupScope(val);
                                    setCheckinHistoryFilter('ALL');
                                  }}
                                  options={[
                                    { value: 'ALL', label: t('lessorExtra.portal.qrDesk.scopeAll', { count: myListings.length }) },
                                    ...myListings.map((l) => ({
                                      value: l.groupId,
                                      label: `${l.groupName} (${
                                        l.checkinMode === 'QR_AND_PIN'
                                          ? 'QR + PIN'
                                          : l.checkinMode === 'PIN_COUNTER' || l.checkinMode === 'MANUAL'
                                            ? 'PIN'
                                            : 'QR'
                                      })`,
                                    })),
                                  ]}
                                />
                              </div>
                            )}

                            {deskQr && (
                              <ActionButton
                                type="button"
                                variant="forest"
                                size="sm"
                                onClick={() => {
                                  setQrModalOrder(null);
                                  setQrModalQuery('');
                                  setQrModalTab('SCANNER');
                                  setQrModalAllowedModes(deskPin ? ['SCANNER', 'PIN_VERIFY'] : ['SCANNER']);
                                  setQrModalOpen(true);
                                }}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <QrCode className="h-3.5 w-3.5" /> {t('lessorExtra.portal.qrDesk.openCameraBtn')}
                                </span>
                              </ActionButton>
                            )}

                            {deskPin && (
                              <ActionButton
                                type="button"
                                variant={pinOnlyDesk ? 'forest' : 'outline'}
                                size="sm"
                                onClick={() => {
                                  setQrModalOrder(null);
                                  setQrModalQuery('');
                                  setQrModalTab('PIN_VERIFY');
                                  setQrModalAllowedModes(deskQr ? ['SCANNER', 'PIN_VERIFY'] : ['PIN_VERIFY']);
                                  setQrModalOpen(true);
                                }}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <KeyRound className="h-3.5 w-3.5" /> {t('lessorExtra.portal.qrDesk.enterPinBtn')}
                                </span>
                              </ActionButton>
                            )}
                          </div>
                        </div>

                        {deskQr && (
                          <form
                            onSubmit={handleManualQrVerify}
                            className="flex flex-col gap-2.5 rounded-2xl border border-[#E2ECE8] bg-[#F8FBF9] p-3.5 sm:flex-row sm:items-center"
                          >
                            <input
                              type="text"
                              value={qrScanInput}
                              onChange={(e) => setQrScanInput(e.target.value)}
                              placeholder={t('lessorExtra.portal.qrDesk.manualInputPlaceholder')}
                              className="flex-1 rounded-xl border border-[#D8E5DF] bg-white px-4 py-2.5 text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-[#16422C] focus:outline-none"
                            />
                            <ActionButton type="submit" variant="forest" size="sm">
                              {t('lessorExtra.portal.qrDesk.verifySubmitBtn')}
                            </ActionButton>
                          </form>
                        )}

                        <div className="grid gap-2.5 text-xs sm:grid-cols-3">
                          <div className="rounded-xl border border-[#E6EFEC] bg-[#FAFDFC] px-3.5 py-2.5">
                            <span className="font-bold text-[#145D4A]">{t('lessorExtra.portal.qrDesk.step1Title')}</span>
                            <p className="mt-0.5 text-[11px] text-[#526674]">{t('lessorExtra.portal.qrDesk.step1Desc')}</p>
                          </div>
                          <div className="rounded-xl border border-[#E6EFEC] bg-[#FAFDFC] px-3.5 py-2.5">
                            <span className="font-bold text-[#145D4A]">{t('lessorExtra.portal.qrDesk.step2Title')}</span>
                            <p className="mt-0.5 text-[11px] text-[#526674]">{t('lessorExtra.portal.qrDesk.step2Desc')}</p>
                          </div>
                          <div className="rounded-xl border border-[#E6EFEC] bg-[#FAFDFC] px-3.5 py-2.5">
                            <span className="font-bold text-[#145D4A]">{t('lessorExtra.portal.qrDesk.step3Title')}</span>
                            <p className="mt-0.5 text-[11px] text-[#526674]">{t('lessorExtra.portal.qrDesk.step3Desc')}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Dedicated Check-in Queue + Adaptive Check-in History Log */}
                  {(() => {
                    const scopedListings =
                      qrGroupScope === 'ALL'
                        ? myListings
                        : myListings.filter((l) => l.groupId === qrGroupScope);
                    const deskQr = scopedListings.some(
                      (l) => !l.checkinMode || l.checkinMode === 'QR_STAFF' || l.checkinMode === 'QR_AND_PIN'
                    );
                    const deskPin = scopedListings.some(
                      (l) =>
                        l.checkinMode === 'PIN_COUNTER' ||
                        l.checkinMode === 'MANUAL' ||
                        l.checkinMode === 'QR_AND_PIN'
                    );
                    const pinOnlyDesk = deskPin && !deskQr;
                    const qrOnlyDesk = deskQr && !deskPin;

                    const pendingQueue = providerOrders.filter(
                      (o) => o.status === 'CONFIRMED' && (qrGroupScope === 'ALL' || o.groupId === qrGroupScope)
                    );

                    const effectiveHistory = checkinHistory;

                    const formatCheckinClock = (iso?: string) => {
                      if (!iso) return '—';
                      return new Intl.DateTimeFormat(locale, {
                        hour: '2-digit',
                        minute: '2-digit',
                        day: '2-digit',
                        month: '2-digit',
                        timeZone: 'Asia/Ho_Chi_Minh',
                      }).format(new Date(iso));
                    };

                    return (
                      <>
                      <ScrollReveal yOffset={14}>
                      <div className="overflow-hidden rounded-[26px] border border-[#DCEAE7] bg-white shadow-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EFEC] px-5 py-4 sm:px-6">
                          <div>
                            <h3 className="text-base sm:text-lg font-bold text-[#152938]">
                              {pinOnlyDesk
                                ? t('lessorExtra.portal.qrDesk.queueHeadingPin', { count: pendingQueue.length })
                                : qrOnlyDesk
                                  ? t('lessorExtra.portal.qrDesk.queueHeadingQr', { count: pendingQueue.length })
                                  : t('lessorExtra.portal.qrDesk.queueHeadingMixed', { count: pendingQueue.length })}
                            </h3>
                            <p className="text-xs text-[#526674]">
                              {t('lessorExtra.portal.qrDesk.queueSubtitle')}
                            </p>
                          </div>
                          <ActionButton
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setActiveTab('ORDERS_CHECKIN')}
                          >
                            {t('lessorExtra.portal.qrDesk.viewAllOrdersBtn', { count: providerOrders.length })}
                          </ActionButton>
                        </div>

                        {pendingQueue.length === 0 ? (
                          <div className="px-6 py-10 text-center space-y-2">
                            <p className="text-sm font-semibold text-[#15382A]">
                              {t('lessorExtra.portal.qrDesk.queueEmptyTitle')}
                            </p>
                            <p className="text-xs text-[#526674]">
                              {t('lessorExtra.portal.qrDesk.queueEmptyDesc')}
                            </p>
                          </div>
                        ) : (
                          <div className="divide-y divide-[#E6EFEC]">
                            {pendingQueue.map((order) => {
                              const matchedListing =
                                myListings.find((l) => l.groupId === order.groupId) ??
                                listings.find((l) => l.groupId === order.groupId) ??
                                null;
                              const mode: CheckinVerificationMode =
                                matchedListing?.checkinMode ?? order.checkinMode ?? 'QR_STAFF';
                              const isDualMode = mode === 'QR_AND_PIN';
                              const usesPin = mode === 'PIN_COUNTER' || mode === 'MANUAL';
                              return (
                                <div
                                  key={order.orderId}
                                  className="flex flex-col gap-3 px-5 py-4 transition hover:bg-[#F7FBFA] sm:flex-row sm:items-center sm:justify-between sm:px-6"
                                >
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="rounded-lg bg-[#0F172A] px-2 py-0.5 text-[11px] font-bold tabular-nums text-white">
                                        {order.orderId}
                                      </span>
                                      <span className="rounded-md bg-[#EBF6F1] px-2 py-0.5 text-[11px] font-extrabold text-[#145D4A]">
                                        {order.unitNumber}
                                      </span>
                                      <span className="text-xs font-semibold tabular-nums text-[#476458]">
                                        {order.slotLabel}
                                      </span>
                                    </div>
                                    <p className="text-sm font-bold text-[#152938]">
                                      {order.customerName}
                                      {order.customerPhone ? ` · •••• ${order.customerPhone.slice(-4)}` : ''}
                                    </p>
                                    <p className="text-xs text-[#526674] truncate">{order.groupName}</p>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    <div className="text-right mr-2">
                                      <span className="block text-[10.5px] font-medium text-[#526674]">{t('lessorExtra.portal.qrDesk.collectAtVenueLabel')}</span>
                                      <span className="text-sm font-bold tabular-nums text-[#C66312]">
                                        {formatVnd(order.remainingAtVenue)}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setDetailOrderId(order.orderId)}
                                      className="cursor-pointer rounded-xl border border-[#DCEAE7] bg-white px-3 py-2 text-xs font-semibold text-[#152938] hover:bg-[#F3F8F6]"
                                    >
                                      {t('lessorExtra.portal.qrDesk.detailBtn')}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => openCheckInModalForOrder(order, mode)}
                                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#16422C] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#23563C]"
                                    >
                                      {isDualMode ? (
                                        <>
                                          <QrCode className="h-3.5 w-3.5" />
                                          <KeyRound className="h-3.5 w-3.5" />
                                          {isVi ? 'Quét QR / Nhập PIN' : 'Scan QR / Enter PIN'}
                                        </>
                                      ) : usesPin ? (
                                        <>
                                          <KeyRound className="h-3.5 w-3.5" />
                                          {t('lessorExtra.portal.qrDesk.actionPinCheckin')}
                                        </>
                                      ) : (
                                        <>
                                          <QrCode className="h-3.5 w-3.5" />
                                          {t('lessorExtra.portal.qrDesk.actionQrCheckin')}
                                        </>
                                      )}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <div className="border-t border-[#E6EFEC] p-3.5 sm:px-6">
                          <PaginationBar
                            compact
                            page={checkinHistoryQuery.page}
                            size={checkinHistoryQuery.size}
                            totalElements={checkinHistoryQuery.totalElements}
                            totalPages={checkinHistoryQuery.totalPages}
                            itemCount={checkinHistory.length}
                            hasNext={checkinHistoryQuery.hasNext}
                            hasPrevious={checkinHistoryQuery.hasPrevious}
                            loading={checkinHistoryLoading}
                            error={checkinHistoryQuery.errorMessage}
                            onRetry={checkinHistoryQuery.refresh}
                            onPageChange={checkinHistoryQuery.setPage}
                            onSizeChange={checkinHistoryQuery.setSize}
                            itemLabel={isVi ? 'lượt check-in' : 'check-ins'}
                          />
                        </div>
                      </div>
                      </ScrollReveal>

                      {/* Adaptive Check-In Verification History Card (QR vs PIN according to Lessor setting) */}
                      <ScrollReveal delay={0.05} yOffset={14}>
                      <div className="overflow-hidden rounded-[26px] border border-[#DCEAE7] bg-white shadow-[0_12px_40px_rgba(21,49,43,0.05)]">
                        <div className="flex flex-col gap-3 border-b border-[#E6EFEC] px-5 py-4 sm:px-6 lg:flex-row lg:items-center lg:justify-between">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECF7F2] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[#145D4A]">
                                <History className="h-3 w-3" />
                                {pinOnlyDesk
                                  ? t('lessorExtra.portal.qrDesk.historyBadgePin')
                                  : qrOnlyDesk
                                    ? t('lessorExtra.portal.qrDesk.historyBadgeQr')
                                    : t('lessorExtra.portal.qrDesk.historyBadgeMixed')}
                              </span>
                            </div>
                            <h3 className="mt-1 text-base sm:text-lg font-bold text-[#152938]">
                              {pinOnlyDesk
                                ? t('lessorExtra.portal.qrDesk.historyHeadingPin', { count: checkinHistoryQuery.totalElements })
                                : qrOnlyDesk
                                  ? t('lessorExtra.portal.qrDesk.historyHeadingQr', { count: checkinHistoryQuery.totalElements })
                                  : t('lessorExtra.portal.qrDesk.historyHeadingMixed', { count: checkinHistoryQuery.totalElements })}
                            </h3>
                            <p className="text-xs text-[#526674]">
                              {pinOnlyDesk
                                ? t('lessorExtra.portal.qrDesk.historyDescPin')
                                : qrOnlyDesk
                                  ? t('lessorExtra.portal.qrDesk.historyDescQr')
                                  : t('lessorExtra.portal.qrDesk.historyDescMixed')}
                            </p>
                          </div>

                          {!pinOnlyDesk && !qrOnlyDesk && (
                            <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('lessorExtra.portal.qrDesk.historyFilterAria')}>
                              {[
                                { id: 'ALL' as const, label: isVi ? 'Tất cả' : 'All' },
                                { id: 'QR_SCAN' as const, label: 'QR' },
                                { id: 'PIN_COUNTER' as const, label: 'PIN' },
                              ].map((chip) => (
                                <button
                                  key={chip.id}
                                  type="button"
                                  onClick={() => setCheckinHistoryFilter(chip.id)}
                                  className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition ${
                                    checkinHistoryFilter === chip.id
                                      ? 'border-[#16422C] bg-[#16422C] text-white shadow-2xs'
                                      : 'border-[#DCEAE7] bg-[#F7FAFA] text-[#355246] hover:bg-[#EAF4EF]'
                                  }`}
                                >
                                  {chip.label}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {checkinHistoryLoading && effectiveHistory.length === 0 ? (
                          <p className="px-6 py-8 text-center text-xs text-[#526674]">
                            {t('lessorExtra.portal.qrDesk.historyLoading')}
                          </p>
                        ) : checkinHistoryQuery.errorMessage && effectiveHistory.length === 0 ? (
                          <div role="alert" className="px-6 py-6 text-center text-xs text-rose-700 space-y-2">
                            <p>{checkinHistoryQuery.errorMessage}</p>
                            <ActionButton type="button" variant="outline" size="sm" onClick={checkinHistoryQuery.refresh}>
                              {isVi ? 'Thử lại' : 'Retry'}
                            </ActionButton>
                          </div>
                        ) : effectiveHistory.length === 0 ? (
                          <div className="px-6 py-10 text-center space-y-1.5">
                            <p className="text-sm font-semibold text-[#15382A]">
                              {pinOnlyDesk
                                ? t('lessorExtra.portal.qrDesk.historyEmptyPin')
                                : qrOnlyDesk
                                  ? t('lessorExtra.portal.qrDesk.historyEmptyQr')
                                  : t('lessorExtra.portal.qrDesk.historyEmptyMixed')}
                            </p>
                            <p className="text-xs text-[#526674]">
                              {t('lessorExtra.portal.qrDesk.historyEmptyHint')}
                            </p>
                          </div>
                        ) : (
                          <div className="divide-y divide-[#E6EFEC]">
                            {effectiveHistory.map((item) => {
                              const isPinMethod = item.method !== 'QR_SCAN';
                              return (
                                <div
                                  key={item.checkInId}
                                  className="flex flex-col gap-3 px-5 py-3.5 transition hover:bg-[#F7FBFA] sm:flex-row sm:items-center sm:justify-between sm:px-6"
                                >
                                  <div className="min-w-0 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="rounded-lg bg-[#0F172A] px-2 py-0.5 text-[11px] font-bold tabular-nums text-white">
                                        {item.orderId}
                                      </span>
                                      <span
                                        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
                                          isPinMethod
                                            ? 'border-[#C7DFEE] bg-[#EDF5FA] text-[#0E4F7E]'
                                            : 'border-[#C6E2D5] bg-[#EBF7F1] text-[#145D4A]'
                                        }`}
                                      >
                                        {isPinMethod ? (
                                          <>
                                            <KeyRound className="h-3 w-3" />
                                            {item.method === 'MANUAL'
                                              ? t('lessorExtra.portal.qrDesk.methodManual')
                                              : t('lessorExtra.portal.qrDesk.methodPin')}
                                          </>
                                        ) : (
                                          <>
                                            <QrCode className="h-3 w-3" />
                                            {t('lessorExtra.portal.qrDesk.methodQr')}
                                          </>
                                        )}
                                      </span>
                                      <span className="rounded-md bg-[#F4F8F6] px-2 py-0.5 text-[11px] font-bold text-[#15382A]">
                                        {item.unitNumber}
                                      </span>
                                      {item.qrJti && !isPinMethod && (
                                        <span className="text-[10.5px] font-mono text-slate-500">
                                          JTI: {item.qrJti.slice(0, 8)}…
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-sm font-bold text-[#152938]">
                                      {item.customerName}
                                      {item.customerPhoneLast4 ? ` · •••• ${item.customerPhoneLast4}` : ''}
                                      <span className="ml-2 text-xs font-medium text-[#526674]">({item.groupName})</span>
                                    </p>
                                  </div>

                                  <div className="flex flex-wrap items-center gap-3 shrink-0 text-xs">
                                    <div className="text-left sm:text-right">
                                      <p className="inline-flex items-center gap-1 font-semibold text-[#145D4A]">
                                        <ShieldCheck className="h-3.5 w-3.5" />
                                        {item.scannedByName}
                                      </p>
                                      <p className="text-[11px] tabular-nums text-[#526674]">
                                        {t('lessorExtra.portal.qrDesk.scannedAtLabel', { time: formatCheckinClock(item.scannedAt) })}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setDetailOrderId(item.orderId)}
                                      className="cursor-pointer rounded-xl border border-[#DCEAE7] bg-white px-3 py-1.5 text-xs font-semibold text-[#152938] hover:bg-[#F3F8F6]"
                                    >
                                      {t('lessorExtra.portal.qrDesk.viewOrderBtn')}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        <div className="border-t border-[#E6EFEC] p-3.5 sm:px-6">
                          <PaginationBar
                            compact
                            page={checkinHistoryQuery.page}
                            size={checkinHistoryQuery.size}
                            totalElements={checkinHistoryQuery.totalElements}
                            totalPages={checkinHistoryQuery.totalPages}
                            itemCount={checkinHistory.length}
                            hasNext={checkinHistoryQuery.hasNext}
                            hasPrevious={checkinHistoryQuery.hasPrevious}
                            loading={checkinHistoryLoading}
                            error={checkinHistoryQuery.errorMessage}
                            onRetry={checkinHistoryQuery.refresh}
                            onPageChange={checkinHistoryQuery.setPage}
                            onSizeChange={checkinHistoryQuery.setSize}
                            itemLabel={isVi ? 'lượt check-in' : 'check-ins'}
                          />
                        </div>
                      </div>
                      </ScrollReveal>
                      </>
                    );
                  })()}
                </motion.div>
              )}

              {/* ===================================================================== */}
              {/* TAB 1B: DEDICATED BOOKING DISPATCH LIST WORKSPACE                     */}
              {/* ===================================================================== */}
              {activeTab === 'ORDERS_CHECKIN' && (
                <motion.div
                  key="lessor-orders-checkin"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                  className="space-y-5"
                >
                  {/* Summary Strip for Fast Control */}
                  <motion.div
                    variants={DASHBOARD_STAGGER_CONTAINER}
                    initial="hidden"
                    animate="show"
                    className="grid grid-cols-2 gap-3 sm:grid-cols-4"
                  >
                    {[
                      {
                        label: t('lessorExtra.portal.orders.statAll'),
                        value: orderStatusCounts.ALL,
                        tone: 'bg-white border-neutral-200 text-[#0F172A]',
                        target: 'ALL' as const,
                      },
                      {
                        label: t('lessorExtra.portal.orders.statConfirmed'),
                        value: orderStatusCounts.CONFIRMED,
                        tone: 'bg-[#F4F8F4] border-[#16422C]/30 text-[#16422C]',
                        target: 'CONFIRMED' as const,
                      },
                      {
                        label: t('lessorExtra.portal.orders.statCompleted'),
                        value: orderStatusCounts.COMPLETED,
                        tone: 'bg-white border-emerald-200 text-emerald-800',
                        target: 'COMPLETED' as const,
                      },
                      {
                        label: t('lessorExtra.portal.orders.statNoShow'),
                        value: orderStatusCounts.NO_SHOW,
                        tone: 'bg-white border-rose-200 text-rose-700',
                        target: 'NO_SHOW' as const,
                      },
                    ].map((stat) => (
                      <motion.button
                        key={stat.label}
                        type="button"
                        variants={DASHBOARD_STAGGER_ITEM}
                        whileHover={{ y: -2 }}
                        onClick={() => setOrderFilter(stat.target)}
                        className={`rounded-[20px] border p-4 text-left transition hover:shadow-sm cursor-pointer ${stat.tone} ${
                          orderFilter === stat.target ? 'ring-2 ring-[#16422C]/35' : ''
                        }`}
                      >
                        <div className="text-[11px] font-semibold text-neutral-500">
                          {stat.label}
                        </div>
                        <div className="mt-1 text-2xl font-bold tabular-nums">
                          <AnimatedCounter value={stat.value} />
                        </div>
                      </motion.button>
                    ))}
                  </motion.div>

                  {/* Live Booking Dispatch Table with Search + Court + Date + Pagination */}
                  <ScrollReveal yOffset={14}>
                  <div className="overflow-hidden rounded-[26px] border border-[#DCEAE7] bg-white shadow-[0_12px_40px_rgba(21,49,43,0.06)]">
                    <div className="space-y-4 border-b border-[#E6EFEC] p-5 sm:p-6">
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECF7F2] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#145D4A]">
                            {t('lessorExtra.portal.orders.badge')}
                          </span>
                          <h3 className="mt-1 text-lg sm:text-xl font-bold text-[#152938]">
                            {t('lessorExtra.portal.orders.heading', {
                              filtered: ordersPageQuery.totalElements,
                              total: orderStatusCounts.ALL,
                            })}
                          </h3>
                          <p className="text-xs text-neutral-500">
                            {t('lessorExtra.portal.orders.subtitle')}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { id: 'ALL', label: t('lessorExtra.portal.orders.filterAll', { count: orderStatusCounts.ALL }) },
                          { id: 'HELD', label: t('lessorExtra.portal.orders.filterHeld', { count: orderStatusCounts.HELD }) },
                          { id: 'CANCELLED', label: t('lessorExtra.portal.orders.filterCancelled', { count: orderStatusCounts.CANCELLED }) },
                          { id: 'CONFIRMED', label: t('lessorExtra.portal.orders.filterConfirmed', { count: orderStatusCounts.CONFIRMED }) },
                          { id: 'COMPLETED', label: t('lessorExtra.portal.orders.filterCompleted', { count: orderStatusCounts.COMPLETED }) },
                          { id: 'NO_SHOW', label: t('lessorExtra.portal.orders.filterNoShow', { count: orderStatusCounts.NO_SHOW }) },
                        ].map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setOrderFilter(f.id as typeof orderFilter)}
                            className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition cursor-pointer ${
                              orderFilter === f.id
                                ? 'border-[#16422C] bg-[#16422C] text-white shadow-2xs'
                                : 'border-[#DCEAE7] bg-[#F7FAFA] text-[#355246] hover:bg-[#EAF4EF]'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>

                      {/* Filter Toolbar: Search + Court Group + Date Scope */}
                      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12">
                        <div className="md:col-span-5">
                          <input
                            type="search"
                            value={orderSearchInput}
                            onChange={(e) => setOrderSearchInput(e.target.value)}
                            placeholder={t('lessorExtra.portal.orders.searchPlaceholder')}
                            className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2 text-xs text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
                          />
                        </div>

                        <div className="md:col-span-4">
                          <PillSelect
                            variant="soft"
                            ariaLabel={t('lessorExtra.portal.orders.courtFilterAria')}
                            value={orderCourtFilter}
                            onChange={setOrderCourtFilter}
                            options={[
                              { value: 'ALL', label: t('lessorExtra.portal.orders.courtFilterAll', { count: myListings.length }) },
                              ...myListings.map((l) => ({ value: l.groupId, label: l.groupName })),
                            ]}
                          />
                        </div>

                        <div className="md:col-span-3 flex items-center gap-1 rounded-xl border border-neutral-200 bg-[#F8FAFC] p-1">
                          {[
                            { id: 'ALL', label: t('lessorExtra.portal.orders.dateAll') },
                            { id: 'TODAY', label: t('lessorExtra.portal.orders.dateToday') },
                            { id: 'WEEK', label: t('lessorExtra.portal.orders.dateWeek') },
                          ].map((dScope) => (
                            <button
                              key={dScope.id}
                              type="button"
                              onClick={() => setOrderDateScope(dScope.id as typeof orderDateScope)}
                              className={`flex-1 rounded-lg py-1.5 text-[11px] font-bold transition cursor-pointer ${
                                orderDateScope === dScope.id
                                  ? 'bg-[#16422C] text-white'
                                  : 'text-neutral-600 hover:text-[#0F172A]'
                              }`}
                            >
                              {dScope.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    <div className="divide-y divide-neutral-100">
                      {paginatedOrders.map((order) => {
                        const matchedListing =
                          myListings.find((l) => l.groupId === order.groupId) ??
                          listings.find((l) => l.groupId === order.groupId) ??
                          null;
                        const orderListingMode: CheckinVerificationMode =
                          matchedListing?.checkinMode ?? order.checkinMode ?? 'QR_STAFF';
                        const isDualMode = orderListingMode === 'QR_AND_PIN';
                        const usesPinCounter =
                          orderListingMode === 'PIN_COUNTER' || orderListingMode === 'MANUAL';
                        const courtServiceCount = getActiveLessorServices(matchedListing).length;
                        const courtThumbUrl = resolveCourtThumbnail(
                          matchedListing?.imageUrl,
                          order.sportName
                        );
                        const maskedPhone =
                          order.customerPhone.replace(/\s+/g, '').length >= 4
                            ? `${order.customerPhone.replace(/\s+/g, '').slice(0, 4)} ••• •••`
                            : t('lessorExtra.portal.orders.maskedPhoneFallback');

                        return (
                          <div
                            key={order.orderId}
                            onClick={() => setDetailOrderId(order.orderId)}
                            className="group cursor-pointer p-4 sm:px-6 sm:py-4 transition hover:bg-[#F8FAFC]"
                          >
                            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 lg:items-center">
                              {/* COL 1 (5/12): COURT IMAGE + ORDER ID + STATUS + COURT & SLOT */}
                              <div className="lg:col-span-5 flex items-start gap-3.5 min-w-0">
                                <div className="relative h-16 w-20 sm:h-[72px] sm:w-24 shrink-0 overflow-hidden rounded-2xl border border-neutral-200/80 bg-neutral-100">
                                  <img
                                    src={courtThumbUrl}
                                    alt={order.groupName}
                                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                                  />
                                  <span className="absolute bottom-1 left-1 rounded-md bg-slate-950/75 px-1.5 py-0.5 text-[9.5px] font-bold text-white backdrop-blur-xs">
                                    {order.unitNumber}
                                  </span>
                                </div>

                                <div className="min-w-0 flex-1 space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="tabular-nums rounded-lg bg-[#0F172A] px-2 py-0.5 text-[11px] font-bold text-white">
                                      {order.orderId}
                                    </span>
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                                        order.status === 'CONFIRMED'
                                          ? 'bg-amber-100 text-amber-900'
                                          : order.status === 'COMPLETED'
                                            ? 'bg-emerald-100 text-emerald-900'
                                            : order.status === 'HELD'
                                              ? 'bg-sky-100 text-sky-900'
                                              : order.status === 'CANCELLED'
                                                ? 'bg-slate-100 text-slate-700'
                                                : 'bg-rose-100 text-rose-800'
                                      }`}
                                    >
                                      {order.status === 'CONFIRMED'
                                        ? isDualMode
                                          ? isVi
                                            ? 'Chờ check-in QR / PIN'
                                            : 'Awaiting QR / PIN check-in'
                                          : usesPinCounter
                                            ? t('lessorExtra.portal.orders.statusConfirmedPin')
                                            : t('lessorExtra.portal.orders.statusConfirmedQr')
                                        : order.status === 'COMPLETED'
                                          ? t('lessorExtra.portal.orders.statusCompleted')
                                          : order.status === 'HELD'
                                            ? t('lessorExtra.portal.orders.statusHeld')
                                            : order.status === 'CANCELLED'
                                              ? t('lessorExtra.portal.orders.statusCancelled')
                                              : t('lessorExtra.portal.orders.statusNoShow')}
                                    </span>
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                                        isDualMode
                                          ? 'bg-emerald-50 text-emerald-900'
                                          : usesPinCounter
                                            ? 'bg-[#E6F1F8] text-[#0E4F7E]'
                                            : 'bg-[#F4F8F4] text-[#16422C]'
                                      }`}
                                    >
                                      {isDualMode ? (
                                        <>
                                          <QrCode className="h-3 w-3" />
                                          <KeyRound className="h-3 w-3" />
                                          {isVi ? 'QR hoặc PIN 6 số' : 'QR or 6-digit PIN'}
                                        </>
                                      ) : usesPinCounter ? (
                                        <>
                                          <KeyRound className="h-3 w-3" /> {t('lessorExtra.portal.orders.modePinTag')}
                                        </>
                                      ) : (
                                        <>
                                          <QrCode className="h-3 w-3" /> {t('lessorExtra.portal.orders.modeQrTag')}
                                        </>
                                      )}
                                    </span>
                                  </div>

                                  <div className="truncate text-sm font-bold text-[#0F172A] group-hover:text-[#16422C]">
                                    {order.groupName}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500">
                                    <span className="font-semibold text-[#16422C]">
                                      {order.sportName}
                                    </span>
                                    <span>·</span>
                                    <span className="font-medium text-neutral-700">
                                      {order.slotLabel}
                                    </span>
                                  </div>
                                </div>
                              </div>

                              {/* COL 2 (3/12): CUSTOMER + ADD-ON SERVICES */}
                              <div className="lg:col-span-3 min-w-0 space-y-1.5 text-xs">
                                <div>
                                  <div className="truncate font-semibold text-[#0F172A]">
                                    {order.customerName}
                                  </div>
                                  <div className="text-[11px] text-neutral-500 tabular-nums">
                                    {maskedPhone}
                                  </div>
                                </div>

                                {order.addOnSummary ? (
                                  <div className="inline-flex max-w-full items-center gap-1 rounded-lg bg-[#E7F7D4]/75 px-2.5 py-1 text-[11px] font-semibold text-[#16422C]">
                                    <Package className="h-3 w-3 shrink-0" />
                                    <span className="truncate">
                                      {order.addOnSummary} ({formatVnd(order.addOnTotal)})
                                    </span>
                                  </div>
                                ) : (
                                  <div className="inline-flex items-center gap-1 rounded-lg bg-neutral-100 px-2.5 py-1 text-[11px] font-medium text-neutral-600">
                                    <Package className="h-3 w-3 shrink-0 text-neutral-400" />
                                    <span>
                                      {courtServiceCount > 0
                                        ? t('lessorExtra.portal.orders.servicesAvailable', { count: courtServiceCount })
                                        : t('lessorExtra.portal.orders.noServices')}
                                    </span>
                                  </div>
                                )}
                              </div>

                              {/* COL 3 (4/12): PAYMENT SUMMARY + CLEAN ACTIONS */}
                              <div
                                className="lg:col-span-4 flex flex-wrap items-center justify-between gap-3 lg:justify-end"
                                onClick={(e) => e.stopPropagation()}
                              >
                                <div className="text-left lg:text-right text-xs whitespace-nowrap">
                                  <div className="font-bold text-[#0F172A] tabular-nums">
                                    {t('lessorExtra.portal.orders.remainingLabel')}{' '}
                                    <span
                                      className={
                                        order.remainingAtVenue > 0
                                          ? 'text-[#B45309]'
                                          : 'text-[#16422C]'
                                      }
                                    >
                                      {formatVnd(order.remainingAtVenue)}
                                    </span>
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-neutral-500 tabular-nums">
                                    {t('lessorExtra.portal.orders.paidOnlineLabel')}{' '}
                                    <strong className="text-[#16422C]">
                                      {formatVnd(order.paidEscrow)}
                                    </strong>{' '}
                                    • {order.paymentGateway}
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setDetailOrderId(order.orderId)}
                                    className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0F172A] transition hover:border-[#16422C] hover:text-[#16422C] cursor-pointer"
                                  >
                                    {t('lessorExtra.portal.orders.detailBtn')}
                                    <ChevronRight className="h-3.5 w-3.5 text-neutral-400" />
                                  </button>

                                  {order.status === 'CONFIRMED' && (
                                    <button
                                      type="button"
                                      onClick={() => openCheckInModalForOrder(order, orderListingMode)}
                                      className="inline-flex items-center gap-1.5 rounded-full bg-[#16422C] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#0F172A] cursor-pointer"
                                    >
                                      {isDualMode ? (
                                        <>
                                          <QrCode className="h-3.5 w-3.5" />
                                          <KeyRound className="h-3.5 w-3.5" />
                                          {isVi ? 'Quét QR / Nhập PIN' : 'Scan QR / Enter PIN'}
                                        </>
                                      ) : usesPinCounter ? (
                                        <>
                                          <KeyRound className="h-3.5 w-3.5" /> {t('lessorExtra.portal.orders.enterPinAction')}
                                        </>
                                      ) : (
                                        <>
                                          <QrCode className="h-3.5 w-3.5" /> {t('lessorExtra.portal.orders.scanQrAction')}
                                        </>
                                      )}
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {ordersPageQuery.loading && (
                        <div className="p-8 text-center text-xs text-neutral-500">
                          {isVi ? 'Đang tải danh sách đơn…' : 'Loading orders…'}
                        </div>
                      )}

                      {!ordersPageQuery.loading && ordersPageQuery.errorMessage && paginatedOrders.length === 0 && (
                        <div role="alert" className="p-8 text-center text-xs text-rose-700 space-y-2">
                          <p>{ordersPageQuery.errorMessage}</p>
                          <ActionButton type="button" variant="outline" size="sm" onClick={ordersPageQuery.refresh}>
                            {isVi ? 'Thử lại' : 'Retry'}
                          </ActionButton>
                        </div>
                      )}

                      {!ordersPageQuery.loading && !ordersPageQuery.errorMessage && paginatedOrders.length === 0 && (
                        <div className="p-8 text-center text-xs text-neutral-500">
                          {t('lessorExtra.portal.orders.emptyFiltered')}
                        </div>
                      )}
                    </div>

                    <div className="border-t border-neutral-100 p-4 sm:px-6">
                      <PaginationBar
                        page={ordersPageQuery.page}
                        size={ordersPageQuery.size}
                        totalElements={ordersPageQuery.totalElements}
                        totalPages={ordersPageQuery.totalPages}
                        itemCount={paginatedOrders.length}
                        hasNext={ordersPageQuery.hasNext}
                        hasPrevious={ordersPageQuery.hasPrevious}
                        loading={ordersPageQuery.isFetching}
                        error={ordersPageQuery.errorMessage}
                        onRetry={ordersPageQuery.refresh}
                        onPageChange={ordersPageQuery.setPage}
                        onSizeChange={ordersPageQuery.setSize}
                        itemLabel={isVi ? 'đơn' : 'orders'}
                      />
                    </div>
                  </div>
                  </ScrollReveal>
                </motion.div>
              )}

              {/* ===================================================================== */}
              {/* TAB 1C: LIVE COURTS IN USE & EXACT UNIT FLOOR MAP                     */}
              {/* ===================================================================== */}
              {activeTab === 'LIVE_COURTS' && (
                <motion.div
                  key="lessor-live-courts"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                >
                  {courtWorkspaceActive ? (
                    <StaffCourtStatus key={tenantId} view="roster" snapshot={currentCourtSnapshot} error={courtStatusError}
                      onRefresh={() => setCourtRefresh(revision => revision + 1)}
                      onOpenSchedule={() => setActiveTab('WEEKLY_SCHEDULE')}
                      onOpenInventory={() => setActiveTab('COURTS_INVENTORY')}
                      onOpenOrder={setDetailOrderId} />
                  ) : <LiveCourtsInUseSection
                    listings={myListings}
                    providerOrders={providerOrders}
                    walkInLocksByUnit={walkInLocksByUnit}
                    onToggleWalkInLock={handleToggleWalkInLock}
                    onOpenOrderDetail={(orderId) => setDetailOrderId(orderId)}
                    onStartCheckIn={(order, mode) => openCheckInModalForOrder(order, mode)}
                    onCompleteActiveOrder={(orderId) => {
                      flashToast(t('lessorExtra.portal.toasts.openedVenueCheckout', { orderId }));
                      setDetailOrderId(orderId);
                    }}
                  />}
                </motion.div>
              )}

              {/* ===================================================================== */}
              {/* TAB 1D: WEEKLY TIMETABLE VIEW                                         */}
              {/* ===================================================================== */}
              {activeTab === 'WEEKLY_SCHEDULE' && (
                <motion.div
                  key="lessor-weekly-schedule"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                >
                  <WeeklyScheduleGrid
                    expanded={staffWideSchedule}
                    venueName={activeProvider.providerName}
                    onOpenVenue={staffWideSchedule && onOpenPublicShop ? () => onOpenPublicShop(activeProvider.providerId) : undefined}
                    onOpenCourtInventory={staffWideSchedule ? () => setActiveTab('COURTS_INVENTORY') : undefined}
                    listings={myListings}
                    providerOrders={providerOrders}
                    fixedBlocks={weeklyFixedBlocks}
                    onAddFixedBlock={handleAddWeeklyFixedBlock}
                    onRemoveFixedBlock={handleRemoveWeeklyFixedBlock}
                    onOpenOrderDetail={(orderId) => setDetailOrderId(orderId)}
                  />
                </motion.div>
              )}

              {/* ===================================================================== */}
              {/* TAB 2: COURTS INVENTORY & PUBLISH NEW COURT                           */}
              {/* ===================================================================== */}
              {activeTab === 'COURTS_INVENTORY' && (
                <motion.div
                  key="lessor-courts"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                  className="space-y-5"
                >
                  {courtWorkspaceActive && (
                    <StaffCourtStatus key={tenantId} view="floor" snapshot={currentCourtSnapshot} error={courtStatusError}
                      venueName={activeProvider.providerName} listings={myListings} floorGroup={floorGroup} onSelectFloorGroup={selectFloorGroup}
                      archetype={floorArchetype} onChangeArchetype={setFloorArchetype}
                      selectedCourtId={selectedCourtId} onSelectCourt={setSelectedCourtId}
                      onInspectCourt={(court: { id: string }) => setInspectedCourtId(court.id)}
                      onRefresh={() => setCourtRefresh(revision => revision + 1)}
                      onOpenVenue={isStaffOnly && onOpenPublicShop ? () => onOpenPublicShop(activeProvider.providerId) : undefined}
                      onEditMasterFloor={canEditFloor ? () => setMasterEditorTenant(tenantId) : undefined}
                      onEditFloor={canEditFloor ? (groupId: string, groupName: string) => setFloorEditor({ groupId, groupName }) : undefined}
                      onOpenOrder={setDetailOrderId} />
                  )}
                  {courtWorkspaceActive && (
                    <CourtUnitInventory key={tenantId} snapshot={currentCourtSnapshot} listings={myListings}
                      archetype={floorArchetype}
                      selectedCourtId={selectedCourtId}
                      inspectedCourtId={inspectedCourtId}
                      onInspectCourtChange={setInspectedCourtId}
                      onSelectCourt={court => { setFloorGroup(court.groupId); setSelectedCourtId(court.id); }}
                      onCreateGroup={canEditFloor ? () => setShowCreateCourtForm(true) : undefined}
                      onOpenOrder={setDetailOrderId} />
                  )}
                  {!isStaffOnly && (
                  <details open className="group/venue-settings">
                  <summary className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-[#DDE8E1] bg-white px-4 py-3 text-sm font-semibold text-[#16422C]">
                    <span className="inline-flex items-center gap-2">
                      <Settings2 className="h-4 w-4 text-[#16422C]" />
                      {t('lessorExtra.portal.inventory.summaryTitle', { count: myListings.length })}
                    </span>
                    <span className="text-xs font-medium text-neutral-500">
                      {t('lessorExtra.portal.inventory.summaryHint')}
                    </span>
                  </summary>
                  <div className="mt-3 rounded-[26px] border border-neutral-200/90 bg-white p-5 sm:p-6 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-[#16422C]">
                            {t('lessorExtra.portal.inventory.eyebrow')}
                          </span>
                          <span className="rounded-full bg-[#F4F8F4] px-2.5 py-0.5 text-[11px] font-semibold text-[#16422C] tabular-nums">
                            {t('lessorExtra.portal.inventory.publishedBadge', {
                              published: myListings.filter((l) => l.published !== false).length,
                              total: myListings.length,
                            })}
                          </span>
                        </div>
                        <h3 className="mt-0.5 text-xl font-bold text-[#0F172A]">
                          {t('lessorExtra.portal.inventory.heading')}
                        </h3>
                        <p className="mt-0.5 text-xs text-neutral-500">
                          {t('lessorExtra.portal.inventory.subtitle')}
                        </p>
                      </div>

                      {!isStaffOnly && (
                        <ActionButton
                          variant="forest"
                          size="sm"
                          onClick={() => setShowCreateCourtForm(true)}
                        >
                          <Plus className="mr-1.5 h-3.5 w-3.5" />
                          {t('lessorExtra.portal.inventory.addGroupBtn')}
                        </ActionButton>
                      )}
                    </div>

                    {/* Filter Tabs + Search Input */}
                    <div className="flex flex-col gap-3 border-t border-neutral-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {[
                          {
                            id: 'ALL' as const,
                            label: t('lessorExtra.portal.inventory.filterAll', { count: myListings.length }),
                          },
                          {
                            id: 'PUBLISHED' as const,
                            label: t('lessorExtra.portal.inventory.filterPublished', { count: myListings.filter((l) => l.published !== false).length }),
                          },
                          {
                            id: 'PAUSED' as const,
                            label: t('lessorExtra.portal.inventory.filterPaused', { count: myListings.filter((l) => l.published === false).length }),
                          },
                        ].map((chip) => {
                          const active = courtStatusFilter === chip.id;
                          return (
                            <button
                              key={chip.id}
                              type="button"
                              onClick={() => setCourtStatusFilter(chip.id)}
                              className={`rounded-full px-3.5 py-1.5 font-semibold transition ${
                                active
                                  ? 'bg-[#16422C] text-white'
                                  : 'border border-neutral-200 bg-[#F8FAFC] text-neutral-600 hover:bg-neutral-100'
                              }`}
                            >
                              {chip.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="relative w-full sm:w-64">
                        <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-neutral-400" />
                        <input
                          type="search"
                          value={courtSearchQuery}
                          onChange={(e) => setCourtSearchQuery(e.target.value)}
                          placeholder={t('lessorExtra.portal.inventory.searchPlaceholder')}
                          className="w-full rounded-full border border-neutral-200 bg-[#F8FAFC] py-1.5 pl-8 pr-3.5 text-xs text-[#0F172A] placeholder:text-neutral-400 focus:border-[#16422C] focus:bg-white focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* OWNED COURT GROUPS LIST */}
                  <div className="mt-4 space-y-4">
                    {filteredMyListings.length === 0 ? (
                      <div className="rounded-[26px] border border-dashed border-neutral-300 bg-white p-10 text-center space-y-3">
                        <p className="text-sm font-semibold text-[#0F172A]">
                          {t('lessorExtra.portal.inventory.emptyFiltered')}
                        </p>
                        {!isStaffOnly && (
                          <ActionButton
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setCourtStatusFilter('ALL');
                              setCourtSearchQuery('');
                            }}
                          >
                            {t('lessorExtra.portal.inventory.resetFiltersBtn')}
                          </ActionButton>
                        )}
                      </div>
                    ) : (
                      filteredMyListings.map((court) => {
                        const isPublished = court.published !== false;
                        const activeAddonCount = (court.addOnServices ?? []).filter(
                          (s) => s.enabled !== false
                        ).length;
                        const isEditingPrice = editingPriceGroupId === court.groupId;
                        const isBothMode = court.checkinMode === 'QR_AND_PIN';
                        const isPinMode =
                          court.checkinMode === 'PIN_COUNTER' || court.checkinMode === 'MANUAL';
                        const loadedUnits = groupUnitsByGroup[court.groupId];
                        const courtCapacity =
                          loadedUnits?.length ??
                          (court.totalUnits && court.totalUnits > 0
                            ? court.totalUnits
                            : court.upcomingSlots[0]?.totalCapacity ?? 0);
                        const isManagingUnits = managingUnitsGroupId === court.groupId;

                        return (
                          <div
                            key={court.groupId}
                            className={`overflow-hidden rounded-[26px] border bg-white p-5 shadow-xs transition ${
                              isPublished
                                ? 'border-neutral-200/90'
                                : 'border-amber-300/80 bg-amber-50/20'
                            }`}
                          >
                            <div className="flex flex-col gap-5 lg:flex-row">
                              {/* Left Media Card */}
                              <div className="relative h-44 w-full shrink-0 overflow-hidden rounded-2xl bg-neutral-100 lg:h-auto lg:min-h-[210px] lg:w-56">
                                <img
                                  src={court.imageUrl || '/images/real-pickleball-outdoor.jpg'}
                                  alt={court.groupName}
                                  className={`h-full w-full object-cover ${
                                    isPublished ? '' : 'grayscale opacity-75'
                                  }`}
                                />
                                <span className="absolute left-3 top-3 rounded-full bg-slate-950/75 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-xs">
                                  {t('lessorExtra.portal.inventory.sportSlotTag', { sportName: court.sportName, minutes: court.slotMinutes })}
                                </span>
                                {!isStaffOnly && onUploadCourtPhoto && (
                                  <label className="absolute bottom-3 right-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-bold text-[#0F172A] shadow-sm hover:bg-[#E7F7D4]">
                                    <Camera className="h-3 w-3" />
                                    {t('lessorExtra.portal.inventory.changePhotoBtn')}
                                    <input
                                      type="file"
                                      accept="image/*"
                                      className="hidden"
                                      onChange={async (e) => {
                                        const file = e.target.files?.[0];
                                        if (!file) return;
                                        await onUploadCourtPhoto(
                                          court.groupId,
                                          file,
                                          t('lessorExtra.portal.inventory.photoCaption', { groupName: court.groupName }),
                                          true
                                        );
                                        flashToast(t('lessorExtra.portal.toasts.photoUpdated', { groupName: court.groupName }));
                                      }}
                                    />
                                  </label>
                                )}
                              </div>

                              {/* Right Clean 3-Layer Management Content */}
                              <div className="flex-1 space-y-4">
                                {/* Layer 1: Title + Status Switch + Preview */}
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span
                                        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                                          isPublished
                                            ? 'bg-[#E7F7D4] text-[#16422C]'
                                            : 'bg-amber-200 text-amber-950'
                                        }`}
                                      >
                                        <span
                                          className={`h-1.5 w-1.5 rounded-full ${
                                            isPublished ? 'bg-[#16422C]' : 'bg-amber-800'
                                          }`}
                                        />
                                        {isPublished ? t('lessorExtra.portal.inventory.statusOpen') : t('lessorExtra.portal.inventory.statusPaused')}
                                      </span>
                                      <span className="text-xs text-neutral-400">•</span>
                                      <span className="text-xs font-medium text-neutral-500">
                                        {court.venueName}
                                      </span>
                                    </div>
                                    <h4 className="text-base sm:text-lg font-bold text-[#0F172A]">
                                      {court.groupName}
                                    </h4>
                                    <p className="text-xs text-neutral-500">{court.venueAddress}</p>
                                    {courtWorkspaceActive && (
                                      <a href="#so-do-cum-san" onClick={() => selectFloorGroup(court.groupId)}
                                        className="mt-1 inline-flex min-h-8 items-center gap-1.5 text-xs font-semibold text-[#16422C] hover:underline">
                                        <LayoutGrid aria-hidden="true" size={14} /> {t('lessorExtra.portal.inventory.viewOnFloorLink')}
                                      </a>
                                    )}
                                  </div>

                                  {!isStaffOnly && (
                                    <div className="flex flex-wrap items-center gap-2">
                                      {canEditFloor && (
                                        <button type="button" onClick={() => setFloorEditor({ groupId: court.groupId, groupName: court.groupName })}
                                          className="inline-flex items-center gap-1.5 rounded-full border border-[#BFD5C7] bg-[#EAF4EC] px-3 py-1.5 text-xs font-semibold text-[#16422C] hover:bg-[#DDEFE2]">
                                          <PencilRuler aria-hidden="true" size={14} /> {t('lessorExtra.portal.inventory.layoutBtn')}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onToggleListingPublished(court.groupId);
                                          flashToast(
                                            isPublished
                                              ? t('lessorExtra.portal.toasts.groupPaused', { groupName: court.groupName })
                                              : t('lessorExtra.portal.toasts.groupResumed', { groupName: court.groupName })
                                          );
                                        }}
                                        className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                                          isPublished
                                            ? 'border border-neutral-200 bg-white text-neutral-700 hover:border-amber-500 hover:text-amber-800'
                                            : 'bg-[#16422C] text-white hover:bg-[#0F172A]'
                                        }`}
                                      >
                                        {isPublished ? (
                                          <>
                                            <PauseCircle className="h-3.5 w-3.5" />
                                            {t('lessorExtra.portal.inventory.pauseBtn')}
                                          </>
                                        ) : (
                                          <>
                                            <PlayCircle className="h-3.5 w-3.5" />
                                            {t('lessorExtra.portal.inventory.resumeBtn')}
                                          </>
                                        )}
                                      </button>

                                      {onPreviewCourt && isPublished && (
                                        <button
                                          type="button"
                                          onClick={() => onPreviewCourt(court)}
                                          className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-neutral-100"
                                        >
                                          {t('lessorExtra.portal.inventory.previewBtn')}
                                          <ExternalLink className="h-3 w-3 text-neutral-400" />
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>

                                {/* Layer 2: Scannable 3-Metric Strip */}
                                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 text-xs">
                                  <div className="rounded-2xl border border-neutral-200/75 bg-[#F8FAFC] px-3.5 py-2.5">
                                    <div className="text-[11px] font-medium text-neutral-500">
                                      {t('lessorExtra.portal.inventory.metricPriceLabel')}
                                    </div>
                                    <div className="mt-0.5 font-bold text-[#16422C] tabular-nums text-sm">
                                      {t('lessorExtra.portal.inventory.pricePerSlot', { price: formatVnd(court.basePrice) })}
                                    </div>
                                    <div className="text-[10.5px] text-neutral-500 tabular-nums">
                                      {t('lessorExtra.portal.inventory.priceRange', { min: formatVnd(court.minPrice), max: formatVnd(court.maxPrice) })}
                                    </div>
                                  </div>

                                  <div className="rounded-2xl border border-neutral-200/75 bg-[#F8FAFC] px-3.5 py-2.5">
                                    <div className="text-[11px] font-medium text-neutral-500">
                                      {t('lessorExtra.portal.inventory.metricScaleLabel')}
                                    </div>
                                    <div className="mt-0.5 font-bold text-[#0F172A] tabular-nums text-sm">
                                      {t('lessorExtra.portal.inventory.scaleValue', { count: courtCapacity, depositPct: court.depositPercent })}
                                    </div>
                                    <div className="text-[10.5px] text-neutral-500">
                                      {court.allowNextMonthBooking
                                        ? t('lessorExtra.portal.inventory.horizonNextMonthMeta', {
                                            minutes: court.slotMinutes,
                                            maxHours: court.maxDurationHours ?? 5,
                                            days: court.maxAdvanceDays ?? 45,
                                          })
                                        : t('lessorExtra.portal.inventory.horizonDaysMeta', {
                                            minutes: court.slotMinutes,
                                            maxHours: court.maxDurationHours ?? 5,
                                            days: court.maxAdvanceDays ?? 3,
                                          })}
                                    </div>
                                  </div>

                                  <div className="rounded-2xl border border-neutral-200/75 bg-[#F8FAFC] px-3.5 py-2.5 flex flex-col justify-between">
                                    <div className="text-[11px] font-medium text-neutral-500">
                                      {t('lessorExtra.portal.inventory.metricCheckinLabel')}
                                    </div>
                                    <button
                                      type="button"
                                      disabled={isStaffOnly}
                                      onClick={() => {
                                        const nextMode: CheckinVerificationMode = isBothMode
                                          ? 'QR_STAFF'
                                          : isPinMode
                                            ? 'QR_AND_PIN'
                                            : 'PIN_COUNTER';
                                        onUpdateListingPricing(court.groupId, {
                                          basePrice: court.basePrice,
                                          minPrice: court.minPrice,
                                          maxPrice: court.maxPrice,
                                          depositPercent: court.depositPercent,
                                          checkinMode: nextMode,
                                        });
                                        flashToast(
                                          nextMode === 'QR_AND_PIN'
                                            ? t('lessorExtra.portal.toasts.switchedToBoth', { groupName: court.groupName })
                                            : nextMode === 'PIN_COUNTER'
                                              ? t('lessorExtra.portal.toasts.switchedToPin', { groupName: court.groupName })
                                              : t('lessorExtra.portal.toasts.switchedToQr', { groupName: court.groupName })
                                        );
                                      }}
                                      title={isStaffOnly ? undefined : t('lessorExtra.portal.inventory.toggleCheckinTitle')}
                                      className={`mt-1 inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                                        isBothMode
                                          ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                                          : isPinMode
                                            ? 'border-[#0E4F7E]/30 bg-[#E6F1F8] text-[#0E4F7E]'
                                            : 'border-[#16422C]/25 bg-[#E7F7D4]/70 text-[#16422C]'
                                      } ${isStaffOnly ? 'cursor-default' : 'cursor-pointer hover:opacity-85'}`}
                                    >
                                      {isBothMode ? (
                                        <>
                                          <QrCode className="h-3 w-3" />
                                          <KeyRound className="h-3 w-3" />
                                          {t('lessorExtra.portal.inventory.checkinBothLabel')}
                                        </>
                                      ) : isPinMode ? (
                                        <>
                                          <KeyRound className="h-3 w-3" />
                                          {t('lessorExtra.portal.inventory.checkinPinLabel')}
                                        </>
                                      ) : (
                                        <>
                                          <QrCode className="h-3 w-3" />
                                          {t('lessorExtra.portal.inventory.checkinQrLabel')}
                                        </>
                                      )}
                                      {!isStaffOnly && (
                                        <span className="text-[10px] opacity-65">
                                          · {isVi ? 'Đổi chế độ' : 'Switch mode'}
                                        </span>
                                      )}
                                    </button>
                                  </div>
                                </div>

                                <div className="space-y-2 rounded-2xl border border-neutral-200 bg-white p-3.5 text-xs">
                                  <strong>{t('lessorExtra.portal.inventory.upcomingSlotsTitle')}</strong>
                                  {court.upcomingSlots.slice(0, 3).map((slot) => (
                                    <div key={slot.slotStart} className="flex justify-between gap-2">
                                      <span>{formatSlotWindow(slot.slotStart, slot.slotEnd)}</span>
                                      <span>{t('lessorExtra.portal.inventory.slotAvailableCount', { available: slot.availableCourts, total: slot.totalCapacity })}</span>
                                    </div>
                                  ))}
                                  {!isStaffOnly && (
                                    <form className="flex flex-wrap items-end gap-2"
                                      onSubmit={async (event) => {
                                        event.preventDefault();
                                        const form = event.currentTarget;
                                        const value = new FormData(form).get('start');
                                        if (typeof value !== 'string' || !value) return;
                                        const start = new Date(`${value}:00+07:00`);
                                        const end = new Date(+start + court.slotMinutes * 60_000);
                                        try {
                                          await onCreateListingSlot(court.groupId, start.toISOString(), end.toISOString());
                                          form.reset();
                                        } catch (error) {
                                          flashToast(error instanceof Error ? error.message : t('lessorExtra.portal.toasts.createSlotError'));
                                        }
                                      }}>
                                      <label className="grid gap-1">
                                        {t('lessorExtra.portal.inventory.slotStartTimeLabel')}
                                        <input name="start" type="datetime-local" required
                                          className="rounded-lg border border-neutral-300 px-2 py-1" />
                                      </label>
                                      <ActionButton type="submit" variant="outline" size="sm">{t('lessorExtra.portal.inventory.createSlotBtn')}</ActionButton>
                                    </form>
                                  )}
                                </div>

                                {/* Layer 4: Clean Footer Actions */}
                                <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-neutral-100 pt-3 text-xs">
                                  <div className="flex flex-wrap items-center gap-2">
                                    {!isStaffOnly && (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (isManagingUnits) {
                                              setManagingUnitsGroupId(null);
                                            } else {
                                              setManagingUnitsGroupId(court.groupId);
                                              void loadUnitsForGroup(court.groupId);
                                            }
                                          }}
                                          className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-semibold transition ${
                                            isManagingUnits
                                              ? 'border-[#16422C] bg-[#16422C] text-white'
                                              : 'border-[#BFD5C7] bg-[#F4F8F4] text-[#16422C] hover:bg-[#E7F7D4]'
                                          }`}
                                        >
                                          <Settings2 className="h-3.5 w-3.5" />
                                          {isManagingUnits
                                            ? t('lessorExtra.portal.inventory.closeUnitsBtn')
                                            : t('lessorExtra.portal.inventory.manageUnitsBtn', { count: courtCapacity })}
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => {
                                            if (isEditingPrice) {
                                              setEditingPriceGroupId(null);
                                            } else {
                                              setEditingPriceGroupId(court.groupId);
                                              setEditBase(court.basePrice);
                                              setEditMin(court.minPrice);
                                              setEditMax(court.maxPrice);
                                              setEditDeposit(court.depositPercent);
                                              setEditAdvanceDays(court.maxAdvanceDays ?? 3);
                                              setEditAllowNextMonth(Boolean(court.allowNextMonthBooking));
                                              setEditMaxDurationHours(court.maxDurationHours ?? 5);
                                              setEditBalanceMode(court.balancePaymentMode ?? 'AT_VENUE');
                                              setEditPostDraft(
                                                buildDefaultCourtPostDraft(
                                                  court.sportName,
                                                  courtCapacity,
                                                  {
                                                    description: court.description,
                                                    specs: court.specs,
                                                  }
                                                )
                                              );
                                            }
                                          }}
                                          className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-3.5 py-1.5 font-semibold text-[#0F172A] hover:border-[#0E4F7E] hover:text-[#0E4F7E]"
                                        >
                                          <SlidersHorizontal className="h-3.5 w-3.5" />
                                          {isEditingPrice
                                            ? t('lessorExtra.portal.inventory.closeEditPriceBtn')
                                            : t('lessorExtra.portal.inventory.openEditPriceBtn')}
                                        </button>
                                      </>
                                    )}

                                    <button
                                      type="button"
                                      aria-expanded={editingHoursGroupId === court.groupId}
                                      onClick={() => {
                                        if (editingHoursGroupId === court.groupId) {
                                          setEditingHoursGroupId(null);
                                        } else {
                                          setEditingHoursGroupId(court.groupId);
                                          if (!hoursDetailByGroup[court.groupId]) {
                                            void loadGroupOperatingHours(court.groupId);
                                          }
                                        }
                                      }}
                                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-semibold transition ${
                                        editingHoursGroupId === court.groupId
                                          ? 'border-[#0E4F7E] bg-[#0E4F7E] text-white'
                                          : 'border-neutral-200 bg-white text-[#0F172A] hover:border-[#0E4F7E] hover:text-[#0E4F7E]'
                                      }`}
                                    >
                                      <Clock className="h-3.5 w-3.5" />
                                      {editingHoursGroupId === court.groupId
                                        ? t('lessorExtra.portal.inventory.closeHoursBtn')
                                        : isStaffOnly
                                          ? t('lessorExtra.portal.inventory.viewHoursBtn')
                                          : t('lessorExtra.portal.inventory.editHoursBtn')}
                                    </button>
                                  </div>

                                  {!isStaffOnly && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setFocusedServiceGroupId(court.groupId);
                                        setActiveTab('ADDON_PRODUCTS');
                                      }}
                                      className="inline-flex items-center gap-1.5 rounded-full border border-[#16422C]/25 bg-[#F4F8F4] px-3.5 py-1.5 font-semibold text-[#16422C] hover:bg-[#E7F7D4]"
                                    >
                                      <Sparkles className="h-3.5 w-3.5" />
                                      {t('lessorExtra.portal.inventory.addonsBtn', { count: activeAddonCount })}
                                    </button>
                                  )}
                                </div>

                                {/* Weekly Operating Hours Editor */}
                                {editingHoursGroupId === court.groupId && (() => {
                                  const detail = hoursDetailByGroup[court.groupId];
                                  const storedHours = detail?.operatingHours ?? [];
                                  const draftHours = hoursDraftByGroup[court.groupId] ?? [];
                                  const isLoadingHours = hoursLoadingGroupId === court.groupId;
                                  const isSavingHours = hoursSavingGroupId === court.groupId;
                                  const hoursErr = hoursErrorByGroup[court.groupId];
                                  const slotMinutes = detail?.slotMinutes ?? court.slotMinutes ?? 60;
                                  const timezone = detail?.timezone ?? 'Asia/Ho_Chi_Minh';
                                  const hasUnsavedHours = Boolean(detail) && canonicalOperatingHours(draftHours) !== canonicalOperatingHours(storedHours);
                                  const setDraft = (next: OperatingHoursWindow[]) => {
                                    setHoursDraftByGroup((prev) => ({ ...prev, [court.groupId]: next }));
                                    setHoursErrorByGroup((prev) => ({ ...prev, [court.groupId]: null }));
                                  };

                                  return (
                                    <section
                                      aria-label={t('lessorExtra.portal.hours.sectionAria', { groupName: court.groupName })}
                                      className="space-y-4 rounded-2xl border border-[#BFD5C7] bg-[#F8FBF9] p-4 text-xs"
                                    >
                                      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#E0ECE4] pb-3">
                                        <div className="space-y-1">
                                          <div className="flex flex-wrap items-center gap-2">
                                            <h5 className="text-sm font-bold text-[#16422C]">
                                              {t('lessorExtra.portal.hours.heading')}
                                            </h5>
                                            <span className="rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700">
                                              {t('lessorExtra.portal.hours.timezoneBadge', { timezone })}
                                            </span>
                                            <span className="rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700">
                                              {t('lessorExtra.portal.hours.slotStepBadge', { slotMinutes })}
                                            </span>
                                            {hasUnsavedHours && !isStaffOnly && (
                                              <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold text-amber-900">
                                                {t('lessorExtra.portal.hours.unsavedBadge')}
                                              </span>
                                            )}
                                            {isStaffOnly && (
                                              <span className="rounded-full bg-neutral-200 px-2.5 py-0.5 text-[11px] font-bold text-neutral-700">
                                                {t('lessorExtra.portal.hours.readOnlyStaffBadge')}
                                              </span>
                                            )}
                                          </div>
                                          <p className="text-[11px] text-[#4C6458]">
                                            {t('lessorExtra.portal.hours.subtitle', { count: draftHours.length })}
                                          </p>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2">
                                          <button
                                            type="button"
                                            disabled={isLoadingHours || isSavingHours}
                                            onClick={() => void loadGroupOperatingHours(court.groupId)}
                                            className="rounded-lg border border-neutral-300 bg-white px-2.5 py-1.5 font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                                          >
                                            {isLoadingHours ? t('lessorExtra.portal.hours.loadingBtn') : t('lessorExtra.portal.hours.reloadBtn')}
                                          </button>
                                          {!isStaffOnly && (
                                            <>
                                              <button
                                                type="button"
                                                disabled={isLoadingHours || isSavingHours}
                                                onClick={() => setDraft(buildDefaultOperatingHours())}
                                                className="rounded-lg border border-[#16422C]/25 bg-white px-2.5 py-1.5 font-semibold text-[#16422C] hover:bg-[#E7F7D4] disabled:opacity-50"
                                              >
                                                {t('lessorExtra.portal.hours.defaultHoursBtn')}
                                              </button>
                                              <button
                                                type="button"
                                                disabled={isLoadingHours || isSavingHours || draftHours.length === 0}
                                                onClick={() => setDraft([])}
                                                className="rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                                              >
                                                {t('lessorExtra.portal.hours.closeWeekBtn')}
                                              </button>
                                            </>
                                          )}
                                        </div>
                                      </div>

                                      {isStaffOnly && (
                                        <div role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900">
                                          {t('lessorExtra.portal.hours.staffNotice')}
                                        </div>
                                      )}

                                      {hoursErr && (
                                        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11.5px] font-medium text-rose-800">
                                          {hoursErr}
                                        </div>
                                      )}

                                      {isLoadingHours && !detail ? (
                                        <div className="py-6 text-center text-neutral-500">
                                          {t('lessorExtra.portal.hours.loadingSaved')}
                                        </div>
                                      ) : !detail && hoursErr ? (
                                        <div className="py-4 text-center">
                                          <button
                                            type="button"
                                            onClick={() => void loadGroupOperatingHours(court.groupId)}
                                            className="rounded-lg bg-[#16422C] px-3.5 py-1.5 font-semibold text-white"
                                          >
                                            {t('lessorExtra.portal.hours.retryBtn')}
                                          </button>
                                        </div>
                                      ) : (
                                        <>
                                          <div className="space-y-2.5">
                                            {OPERATING_DAYS.map((day) => {
                                              const dayLabel = t(day.labelKey);
                                              const dayEntries = draftHours
                                                .map((w, index) => ({ w, index }))
                                                .filter(({ w }) => w.dayOfWeek === day.dayOfWeek);
                                              const isClosedDay = dayEntries.length === 0;
                                              return (
                                                <div
                                                  key={day.dayOfWeek}
                                                  className="rounded-xl border border-neutral-200/80 bg-white p-3 space-y-2"
                                                >
                                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                                    <div className="flex items-center gap-2">
                                                      <span className="font-bold text-[#0F172A] min-w-[68px]">
                                                        {dayLabel}
                                                      </span>
                                                      {isClosedDay ? (
                                                        <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[10.5px] font-semibold text-neutral-600">
                                                          {t('lessorExtra.portal.hours.closedDayBadge')}
                                                        </span>
                                                      ) : (
                                                        <span className="rounded-full bg-[#E7F7D4] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#16422C]">
                                                          {t('lessorExtra.portal.hours.openShiftsBadge', { count: dayEntries.length })}
                                                        </span>
                                                      )}
                                                    </div>

                                                    {!isStaffOnly && (
                                                      <div className="flex flex-wrap items-center gap-1.5">
                                                        <button
                                                          type="button"
                                                          disabled={draftHours.length >= 14 || isSavingHours}
                                                          onClick={() =>
                                                            setDraft([
                                                              ...draftHours,
                                                              {
                                                                dayOfWeek: day.dayOfWeek,
                                                                opensAt: dayEntries.length === 0 ? '06:00:00' : '14:00:00',
                                                                closesAt: dayEntries.length === 0 ? '23:00:00' : '22:00:00',
                                                                closesNextDay: false,
                                                              },
                                                            ])
                                                          }
                                                          className="inline-flex items-center gap-1 rounded-lg border border-[#16422C]/25 bg-[#F4F8F4] px-2.5 py-1 font-semibold text-[#16422C] hover:bg-[#E7F7D4] disabled:opacity-40"
                                                        >
                                                          <Plus className="h-3 w-3" />
                                                          {t('lessorExtra.portal.hours.addShiftBtn')}
                                                        </button>
                                                        {!isClosedDay && (
                                                          <button
                                                            type="button"
                                                            disabled={isSavingHours}
                                                            onClick={() =>
                                                              setDraft(draftHours.filter((w) => w.dayOfWeek !== day.dayOfWeek))
                                                            }
                                                            className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 font-semibold text-neutral-600 hover:bg-neutral-50"
                                                          >
                                                            {t('lessorExtra.portal.hours.closeDayBtn')}
                                                          </button>
                                                        )}
                                                      </div>
                                                    )}
                                                  </div>

                                                  {!isClosedDay && (
                                                    <div className="space-y-2">
                                                      {dayEntries.map(({ w, index }, shiftIdx) => (
                                                        <div
                                                          key={`${day.dayOfWeek}-${index}`}
                                                          className="grid grid-cols-1 gap-2 sm:grid-cols-12 sm:items-center rounded-lg bg-[#F8FAFC] p-2 border border-neutral-200/70"
                                                        >
                                                          <label className="sm:col-span-3 flex items-center justify-between gap-2 text-[11px] font-medium text-neutral-700">
                                                            <span>{t('lessorExtra.portal.hours.opensAtLabel')}</span>
                                                            <input
                                                              type="time"
                                                              step={slotMinutes % 60 === 0 ? 3600 : 1800}
                                                              aria-label={t('lessorExtra.portal.hours.opensAtAria', { day: dayLabel, shift: shiftIdx + 1 })}
                                                              disabled={isStaffOnly || isSavingHours}
                                                              value={toShortTime(w.opensAt)}
                                                              onChange={(e) => {
                                                                const next = [...draftHours];
                                                                next[index] = {
                                                                  ...w,
                                                                  opensAt: normalizeTimeToApi(e.target.value),
                                                                };
                                                                setDraft(next);
                                                              }}
                                                              className="rounded-lg border border-neutral-300 bg-white px-2 py-1 text-xs font-semibold tabular-nums text-[#0F172A] disabled:bg-neutral-100"
                                                            />
                                                          </label>

                                                          <label className="sm:col-span-3 flex items-center justify-between gap-2 text-[11px] font-medium text-neutral-700">
                                                            <span>{t('lessorExtra.portal.hours.closesAtLabel')}</span>
                                                            <input
                                                              type="time"
                                                              step={slotMinutes % 60 === 0 ? 3600 : 1800}
                                                              aria-label={t('lessorExtra.portal.hours.closesAtAria', { day: dayLabel, shift: shiftIdx + 1 })}
                                                              disabled={isStaffOnly || isSavingHours}
                                                              value={toShortTime(w.closesAt)}
                                                              onChange={(e) => {
                                                                const next = [...draftHours];
                                                                next[index] = {
                                                                  ...w,
                                                                  closesAt: normalizeTimeToApi(e.target.value),
                                                                };
                                                                setDraft(next);
                                                              }}
                                                              className="rounded-lg border border-neutral-300 bg-white px-2 py-1 text-xs font-semibold tabular-nums text-[#0F172A] disabled:bg-neutral-100"
                                                            />
                                                          </label>

                                                          <label className="sm:col-span-4 inline-flex items-center gap-2 text-[11px] font-medium text-neutral-700 cursor-pointer">
                                                            <input
                                                              type="checkbox"
                                                              aria-label={t('lessorExtra.portal.hours.nextDayAria', { day: dayLabel, shift: shiftIdx + 1 })}
                                                              disabled={isStaffOnly || isSavingHours}
                                                              checked={Boolean(w.closesNextDay)}
                                                              onChange={(e) => {
                                                                const next = [...draftHours];
                                                                next[index] = {
                                                                  ...w,
                                                                  closesNextDay: e.target.checked,
                                                                };
                                                                setDraft(next);
                                                              }}
                                                              className="h-4 w-4 rounded accent-[#16422C]"
                                                            />
                                                            <span>{t('lessorExtra.portal.hours.nextDayLabel')}</span>
                                                          </label>

                                                          {!isStaffOnly && (
                                                            <div className="sm:col-span-2 flex justify-end">
                                                              <button
                                                                type="button"
                                                                aria-label={t('lessorExtra.portal.hours.deleteShiftAria', { day: dayLabel, shift: shiftIdx + 1 })}
                                                                disabled={isSavingHours}
                                                                onClick={() =>
                                                                  setDraft(draftHours.filter((_, i) => i !== index))
                                                                }
                                                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-rose-700 hover:bg-rose-50"
                                                              >
                                                                <Trash2 className="h-3.5 w-3.5" />
                                                                {t('lessorExtra.portal.hours.deleteShiftBtn')}
                                                              </button>
                                                            </div>
                                                          )}
                                                        </div>
                                                      ))}
                                                    </div>
                                                  )}
                                                </div>
                                              );
                                            })}
                                          </div>

                                          {!isStaffOnly && (
                                            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[#E0ECE4] pt-3">
                                              {hasUnsavedHours && (
                                                <button
                                                  type="button"
                                                  disabled={isSavingHours}
                                                  onClick={() => setDraft(storedHours.map((w) => ({ ...w })))}
                                                  className="rounded-xl border border-neutral-300 bg-white px-4 py-2 font-semibold text-neutral-700 hover:bg-neutral-50 disabled:opacity-50"
                                                >
                                                  {t('lessorExtra.portal.hours.undoBtn')}
                                                </button>
                                              )}
                                              <button
                                                type="button"
                                                disabled={isSavingHours || isLoadingHours}
                                                onClick={() => void handleSaveOperatingHours(court)}
                                                className="cursor-pointer rounded-xl bg-[#16422C] px-4 py-2 font-bold text-white hover:bg-[#0F172A] disabled:opacity-50"
                                              >
                                                {isSavingHours ? t('lessorExtra.portal.hours.savingBtn') : t('lessorExtra.portal.hours.saveBtn')}
                                              </button>
                                            </div>
                                          )}
                                        </>
                                      )}
                                    </section>
                                  );
                                })()}

                                {/* Dedicated Lessor Unit & Model Setting Workspace */}
                                {isManagingUnits && !isStaffOnly && (
                                  <div className="space-y-4 rounded-2xl border border-[#BFD5C7] bg-[#F8FBF9] p-4 text-xs">
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E0ECE4] pb-3">
                                      <div>
                                        <h5 className="text-sm font-bold text-[#16422C]">
                                          {t('lessorExtra.portal.units.heading', { count: loadedUnits?.length ?? courtCapacity })}
                                        </h5>
                                        <p className="text-[11px] text-[#4C6458]">
                                          {t('lessorExtra.portal.units.subtitle')}
                                        </p>
                                      </div>
                                      {canEditFloor && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setFloorEditor({
                                              groupId: court.groupId,
                                              groupName: court.groupName,
                                            })
                                          }
                                          className="inline-flex items-center gap-1.5 rounded-xl bg-[#16422C] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#0F172A]"
                                        >
                                          <PencilRuler className="h-3.5 w-3.5" />
                                          {t('lessorExtra.portal.units.editFloorBtn')}
                                        </button>
                                      )}
                                    </div>

                                    {loadingUnitsGroupId === court.groupId && !loadedUnits ? (
                                      <p className="py-3 text-[#537064]">{t('lessorExtra.portal.units.loading')}</p>
                                    ) : (
                                      <>
                                        {/* Existing Units Grid */}
                                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
                                          {(loadedUnits ?? []).map((unit) => {
                                            const isMaintenance = unit.status === 'MAINTENANCE';
                                            const draftName = editingUnitNames[unit.id] ?? unit.unitNumber;
                                            const nameChanged =
                                              draftName.trim().toUpperCase() !== unit.unitNumber.toUpperCase() &&
                                              draftName.trim().length > 0;
                                            const busy = unitBusyId === unit.id;
                                            return (
                                              <div
                                                key={unit.id}
                                                className={`flex flex-col justify-between gap-2.5 rounded-xl border bg-white p-3 transition ${
                                                  isMaintenance
                                                    ? 'border-amber-300 bg-amber-50/40'
                                                    : 'border-[#DCE7E0]'
                                                }`}
                                              >
                                                <div className="flex items-center justify-between gap-2">
                                                  <div className="flex min-w-0 flex-1 items-center gap-1.5">
                                                    <input
                                                      type="text"
                                                      maxLength={20}
                                                      value={draftName}
                                                      onChange={(e) =>
                                                        setEditingUnitNames((prev) => ({
                                                          ...prev,
                                                          [unit.id]: e.target.value,
                                                        }))
                                                      }
                                                      className="w-full min-w-0 rounded-lg border border-neutral-200 bg-[#F8FAFC] px-2.5 py-1.5 text-xs font-bold uppercase text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
                                                    />
                                                    {nameChanged && (
                                                      <button
                                                        type="button"
                                                        disabled={busy}
                                                        title={t('lessorExtra.portal.units.saveCodeTitle')}
                                                        onClick={() =>
                                                          handleUpdateUnit(
                                                            court.groupId,
                                                            unit,
                                                            { unitNumber: draftName.trim() },
                                                            t('lessorExtra.portal.toasts.unitRenamed', { code: draftName.trim().toUpperCase() })
                                                          )
                                                        }
                                                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#16422C] px-2 py-1.5 text-[11px] font-bold text-white hover:bg-[#0F172A] disabled:opacity-50"
                                                      >
                                                        <Check className="h-3 w-3" />
                                                      </button>
                                                    )}
                                                  </div>
                                                  <span
                                                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                                                      isMaintenance
                                                        ? 'bg-amber-100 text-amber-900'
                                                        : 'bg-[#E7F7D4] text-[#16422C]'
                                                    }`}
                                                  >
                                                    {isMaintenance ? t('lessorExtra.portal.units.statusMaintenance') : t('lessorExtra.portal.units.statusActive')}
                                                  </span>
                                                </div>

                                                <div className="flex items-center justify-between gap-2 border-t border-neutral-100 pt-2">
                                                  <button
                                                    type="button"
                                                    disabled={busy}
                                                    onClick={() =>
                                                      handleUpdateUnit(
                                                        court.groupId,
                                                        unit,
                                                        { status: isMaintenance ? 'ACTIVE' : 'MAINTENANCE' },
                                                        isMaintenance
                                                          ? t('lessorExtra.portal.toasts.unitResumed', { unitNumber: unit.unitNumber })
                                                          : t('lessorExtra.portal.toasts.unitMaintenance', { unitNumber: unit.unitNumber })
                                                      )
                                                    }
                                                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                                                      isMaintenance
                                                        ? 'border-[#16422C]/30 bg-[#E7F7D4] text-[#16422C]'
                                                        : 'border-neutral-200 bg-white text-neutral-700 hover:border-amber-400 hover:text-amber-800'
                                                    }`}
                                                  >
                                                    <Wrench className="h-3 w-3" />
                                                    {isMaintenance ? t('lessorExtra.portal.units.resumeBtn') : t('lessorExtra.portal.units.maintenanceBtn')}
                                                  </button>

                                                  <button
                                                    type="button"
                                                    disabled={busy || (loadedUnits?.length ?? 0) <= 1}
                                                    title={
                                                      (loadedUnits?.length ?? 0) <= 1
                                                        ? t('lessorExtra.portal.units.minOneUnitHint')
                                                        : t('lessorExtra.portal.units.retireUnitTitle')
                                                    }
                                                    onClick={() =>
                                                      handleUpdateUnit(
                                                        court.groupId,
                                                        unit,
                                                        { status: 'RETIRED' },
                                                        t('lessorExtra.portal.toasts.unitRetired', { unitNumber: unit.unitNumber })
                                                      )
                                                    }
                                                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                                                  >
                                                    <Trash2 className="h-3 w-3" />
                                                    {t('lessorExtra.portal.units.retireBtn')}
                                                  </button>
                                                </div>
                                              </div>
                                            );
                                          })}
                                        </div>

                                        {/* Add New Units Controls */}
                                        <div className="grid grid-cols-1 gap-3 rounded-xl border border-dashed border-[#BFD5C7] bg-white p-3.5 md:grid-cols-2">
                                          <div className="space-y-2">
                                            <div className="font-bold text-[#0F172A]">
                                              {t('lessorExtra.portal.units.batchAddTitle')}
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2">
                                              <input
                                                type="number"
                                                min={1}
                                                max={40}
                                                value={unitAddCount}
                                                onChange={(e) =>
                                                  setUnitAddCount(Math.max(1, Math.min(40, Number(e.target.value) || 1)))
                                                }
                                                className="w-20 rounded-lg border border-neutral-300 bg-[#F8FAFC] px-2.5 py-1.5 font-bold tabular-nums"
                                                aria-label={t('lessorExtra.portal.units.addCountAria')}
                                              />
                                              <input
                                                type="text"
                                                maxLength={12}
                                                value={unitAddPrefix}
                                                onChange={(e) => setUnitAddPrefix(e.target.value)}
                                                placeholder={t('lessorExtra.portal.units.prefixPlaceholder')}
                                                className="w-28 rounded-lg border border-neutral-300 bg-[#F8FAFC] px-2.5 py-1.5 font-semibold uppercase"
                                              />
                                              <button
                                                type="button"
                                                disabled={unitBusyId === `add:${court.groupId}`}
                                                onClick={() => handleAddUnitsToGroup(court.groupId, court.groupName, 'COUNT')}
                                                className="inline-flex items-center gap-1 rounded-lg bg-[#16422C] px-3 py-1.5 font-bold text-white hover:bg-[#0F172A] disabled:opacity-50"
                                              >
                                                <Plus className="h-3.5 w-3.5" />
                                                {t('lessorExtra.portal.units.addCountBtn')}
                                              </button>
                                            </div>
                                          </div>

                                          <div className="space-y-2">
                                            <div className="font-bold text-[#0F172A]">
                                              {t('lessorExtra.portal.units.customAddTitle')}
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2">
                                              <input
                                                type="text"
                                                value={unitCustomCodes}
                                                onChange={(e) => setUnitCustomCodes(e.target.value)}
                                                placeholder={t('lessorExtra.portal.units.customPlaceholder')}
                                                className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-[#F8FAFC] px-2.5 py-1.5 font-semibold"
                                              />
                                              <button
                                                type="button"
                                                disabled={unitBusyId === `add:${court.groupId}`}
                                                onClick={() => handleAddUnitsToGroup(court.groupId, court.groupName, 'CUSTOM')}
                                                className="inline-flex items-center gap-1 rounded-lg border border-[#16422C] bg-[#F4F8F4] px-3 py-1.5 font-bold text-[#16422C] hover:bg-[#E7F7D4] disabled:opacity-50"
                                              >
                                                <Plus className="h-3.5 w-3.5" />
                                                {t('lessorExtra.portal.units.customAddBtn')}
                                              </button>
                                            </div>
                                          </div>
                                        </div>
                                      </>
                                    )}
                                  </div>
                                )}

                                {/* Inline Price & Booking Horizon Editor */}
                                {isEditingPrice && !isStaffOnly && (
                                  <div className="space-y-3 rounded-2xl border border-[#16422C]/25 bg-[#F4F8F4]/70 p-4 text-xs">
                                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 items-end">
                                      <div>
                                        <label className="mb-1 block font-semibold text-neutral-700">
                                          {t('lessorExtra.portal.inlinePrice.minPriceLabel')}
                                        </label>
                                        <input
                                          type="number"
                                          step={10000}
                                          value={editMin}
                                          onChange={(e) => setEditMin(Number(e.target.value) || 0)}
                                          className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 tabular-nums font-semibold"
                                        />
                                      </div>
                                      <div>
                                        <label className="mb-1 block font-semibold text-neutral-700">
                                          {t('lessorExtra.portal.inlinePrice.basePriceLabel')}
                                        </label>
                                        <input
                                          type="number"
                                          step={10000}
                                          value={editBase}
                                          onChange={(e) => setEditBase(Number(e.target.value) || 0)}
                                          className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 tabular-nums font-semibold text-[#16422C]"
                                        />
                                      </div>
                                      <div>
                                        <label className="mb-1 block font-semibold text-neutral-700">
                                          {t('lessorExtra.portal.inlinePrice.maxPriceLabel')}
                                        </label>
                                        <input
                                          type="number"
                                          step={10000}
                                          value={editMax}
                                          onChange={(e) => setEditMax(Number(e.target.value) || 0)}
                                          className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 tabular-nums font-semibold"
                                        />
                                      </div>
                                      <div>
                                        <label className="mb-1 block font-semibold text-neutral-700">
                                          {t('lessorExtra.portal.inlinePrice.depositLabel')}
                                        </label>
                                        <input
                                          type="number"
                                          min={10}
                                          max={100}
                                          value={editDeposit}
                                          onChange={(e) => setEditDeposit(Number(e.target.value) || 30)}
                                          className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 tabular-nums font-semibold"
                                        />
                                      </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-3 border-t border-[#16422C]/15 pt-3 sm:grid-cols-3 items-end">
                                      <div>
                                        <label className="mb-1 block font-semibold text-[#16422C]">
                                          {t('lessorExtra.portal.inlinePrice.horizonLabel')}
                                        </label>
                                        <select
                                          value={editAllowNextMonth ? 'NEXT_MONTH' : String(editAdvanceDays)}
                                          onChange={(e) => {
                                            const v = e.target.value;
                                            if (v === 'NEXT_MONTH') {
                                              setEditAllowNextMonth(true);
                                              setEditAdvanceDays(45);
                                            } else {
                                              setEditAllowNextMonth(false);
                                              setEditAdvanceDays(Number(v) || 3);
                                            }
                                          }}
                                          className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 font-semibold text-[#0F172A]"
                                        >
                                          <option value="3">{t('lessorExtra.portal.inlinePrice.horizon3D')}</option>
                                          <option value="7">{t('lessorExtra.portal.inlinePrice.horizon7D')}</option>
                                          <option value="14">{t('lessorExtra.portal.inlinePrice.horizon14D')}</option>
                                          <option value="NEXT_MONTH">{t('lessorExtra.portal.inlinePrice.horizonNextMonth')}</option>
                                        </select>
                                      </div>
                                      <div>
                                        <label className="mb-1 block font-semibold text-[#16422C]">
                                          {t('lessorExtra.portal.inlinePrice.maxDurationLabel')}
                                        </label>
                                        <select
                                          value={String(editMaxDurationHours)}
                                          onChange={(e) => setEditMaxDurationHours(Number(e.target.value) || 5)}
                                          className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 font-semibold text-[#0F172A]"
                                        >
                                          <option value="3">{t('lessorExtra.portal.inlinePrice.maxDurationOption', { hours: 3 })}</option>
                                          <option value="4">{t('lessorExtra.portal.inlinePrice.maxDurationOption', { hours: 4 })}</option>
                                          <option value="5">{t('lessorExtra.portal.inlinePrice.maxDurationOption', { hours: 5 })}</option>
                                        </select>
                                      </div>
                                      <div>
                                        <label className="mb-1 block font-semibold text-[#16422C]">
                                          {t('lessorExtra.portal.inlinePrice.balanceModeLabel')}
                                        </label>
                                        <select
                                          value={editBalanceMode}
                                          onChange={(e) =>
                                            setEditBalanceMode(
                                              e.target.value as import('@shared/types/marketplace').BalancePaymentMode
                                            )
                                          }
                                          className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 font-semibold text-[#0F172A]"
                                        >
                                          <option value="AT_VENUE">{t('lessorExtra.portal.inlinePrice.balanceAtVenue')}</option>
                                          <option value="ONLINE_REQUIRED">{t('lessorExtra.portal.inlinePrice.balanceOnline')}</option>
                                          <option value="DIRECT_OPTIONAL">{t('lessorExtra.portal.inlinePrice.balanceDirect')}</option>
                                          <option value="FULL_PREPAY">{t('lessorExtra.portal.inlinePrice.balanceFullPrepay')}</option>
                                        </select>
                                      </div>
                                    </div>

                                    <div className="border-t border-[#16422C]/15 pt-3 space-y-2.5">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="font-bold text-[#16422C]">
                                          {t('lessorExtra.portal.inlinePrice.specsTitle')}
                                        </span>
                                        <span className="text-[10.5px] text-neutral-500">
                                          {t('lessorExtra.portal.inlinePrice.specsHint')}
                                        </span>
                                      </div>
                                      {!isStaffOnly && <CourtPlayProfileEditor groupId={court.groupId} sportCode={court.sportCode} />}
                                      <CourtPostSpecsEditor
                                        compact
                                        draft={editPostDraft}
                                        onChange={setEditPostDraft}
                                      />
                                    </div>

                                    <div className="flex justify-end border-t border-[#16422C]/15 pt-3">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const safeMin = Math.max(50_000, editMin);
                                          const safeMax = Math.max(safeMin + 10_000, editMax);
                                          const safeBase = Math.min(safeMax, Math.max(safeMin, editBase));
                                          onUpdateListingPricing(court.groupId, {
                                            basePrice: safeBase,
                                            minPrice: safeMin,
                                            maxPrice: safeMax,
                                            depositPercent: Math.min(100, Math.max(10, editDeposit)),
                                            allowNextMonthBooking: editAllowNextMonth,
                                            maxAdvanceDays: editAllowNextMonth ? 45 : editAdvanceDays,
                                            maxDurationHours: editMaxDurationHours,
                                            balancePaymentMode: editBalanceMode,
                                            description: editPostDraft.description.trim(),
                                            specs: draftToCourtSpecs(
                                              editPostDraft,
                                              court.checkinMode ?? 'QR_STAFF'
                                            ),
                                          });
                                          setEditingPriceGroupId(null);
                                          flashToast(t('lessorExtra.portal.toasts.inlinePriceSaved', { groupName: court.groupName }));
                                        }}
                                        className="cursor-pointer rounded-xl bg-[#16422C] px-5 py-2.5 font-bold text-white hover:bg-[#0F172A]"
                                      >
                                        {t('lessorExtra.portal.inlinePrice.saveBtn')}
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                  </details>
                  )}
                </motion.div>
              )}

              {/* ===================================================================== */}
              {/* NEWS, EVENT POSTS AND REGISTRATION MANAGEMENT                         */}
              {/* ===================================================================== */}
              {activeTab === 'NEWS_EVENTS' && (
                <motion.div
                  key="lessor-news-events"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                  className="rounded-[26px] border border-neutral-200/90 bg-white p-3 shadow-xs sm:p-5"
                >
                  <NewsPage
                    key={String(session.userId) + '-' + String(tenantId ?? 'none')}
                    activeRole={activeRole}
                    session={session}
                    onNavigate={onNavigate ?? (() => {})}
                    managementOnly
                    managementTenantId={tenantId}
                  />
                </motion.div>
              )}

              {/* ===================================================================== */}
              {/* TAB 2B: REALTIME SOCKET.IO MESSENGER WORKSPACE                        */}
              {/* ===================================================================== */}
              {activeTab === 'MESSAGES' && (
                <motion.div
                  key="lessor-messages"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                >
                  <VenueChatWorkspace
                    mode="PORTAL"
                    session={session}
                    activeRole={activeRole}
                    listings={listings}
                    tenantId={tenantId}
                    staffChatEnabled={staffChatEnabled}
                    onToggleStaffChat={onToggleStaffChat}
                    onUnreadCountChange={setChatUnreadCount}
                  />
                </motion.div>
              )}

              {/* ===================================================================== */}
              {/* TAB 3: ADD-ON PRODUCTS & DRINKS SCOPED TO THIS LESSOR                 */}
              {/* ===================================================================== */}
              {activeTab === 'ADDON_PRODUCTS' && !isStaffOnly && (
                <motion.div
                  key="lessor-addons"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                >
                  <LessorAddOnServicesManager
                    listings={myListings}
                    initialGroupId={focusedServiceGroupId}
                    onUpdateListingServices={onUpdateListingServices}
                    onPreviewCourt={onPreviewCourt}
                  />
                </motion.div>
              )}

              {/* ===================================================================== */}
              {/* TAB 4: DYNAMIC YIELD PRICING & PRIME-TIME SURGE                       */}
              {/* ===================================================================== */}
              {activeTab === 'YIELD_PRICING' && !isStaffOnly && (
                <motion.div
                  key="lessor-pricing"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                  className="space-y-6"
                >
                  <div className="flex flex-col gap-4 rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#16422C]">
                        {t('lessorExtra.portal.yieldPricing.eyebrow')}
                      </span>
                      <h3 className="mt-0.5 text-xl font-bold text-[#0F172A]">
                        {t('lessorExtra.portal.yieldPricing.heading')}
                      </h3>
                      <p className="mt-1 text-xs text-neutral-500">
                        {t('lessorExtra.portal.yieldPricing.subtitle')}
                      </p>
                    </div>

                    {onNavigate && (
                      <ActionButton
                        variant="forest"
                        size="sm"
                        arrow="right"
                        onClick={() => onNavigate('pricing')}
                      >
                        {t('lessorExtra.portal.yieldPricing.openSimulatorBtn')}
                      </ActionButton>
                    )}
                  </div>

                  <div className="space-y-4">
                    {myListings.map((court) => (
                      <div
                        key={court.groupId}
                        className="rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="text-xs font-semibold text-[#16422C]">
                              {t('lessorExtra.portal.yieldPricing.courtMeta', { sportName: court.sportName, depositPct: court.depositPercent })}
                            </span>
                            <h4 className="text-base font-bold text-[#0F172A]">{court.groupName}</h4>
                          </div>

                          <div className="flex flex-wrap gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => {
                                const minP = Math.max(80_000, Math.round((court.basePrice * 0.65) / 10000) * 10000);
                                onUpdateListingPricing(court.groupId, {
                                  basePrice: court.basePrice,
                                  minPrice: minP,
                                  maxPrice: court.maxPrice,
                                  depositPercent: court.depositPercent,
                                });
                                flashToast(t('lessorExtra.portal.toasts.morningBoostApplied', { price: formatVnd(minP) }));
                              }}
                              className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-[#F8FAFC] px-3 py-1.5 font-semibold text-neutral-700 hover:border-[#16422C]"
                            >
                              <Sun className="h-3.5 w-3.5 text-amber-500" />
                              {t('lessorExtra.portal.yieldPricing.morningBoostBtn')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const maxP = Math.round((court.basePrice * 1.45) / 10000) * 10000;
                                onUpdateListingPricing(court.groupId, {
                                  basePrice: court.basePrice,
                                  minPrice: court.minPrice,
                                  maxPrice: maxP,
                                  depositPercent: Math.max(40, court.depositPercent),
                                });
                                flashToast(
                                  t('lessorExtra.portal.toasts.peakSurgeApplied', { price: formatVnd(maxP) })
                                );
                              }}
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F8F4] border border-[#16422C]/25 px-3 py-1.5 font-semibold text-[#16422C] hover:bg-[#E7F7D4]"
                            >
                              <Zap className="h-3.5 w-3.5" />
                              {t('lessorExtra.portal.yieldPricing.peakSurgeBtn')}
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                          <div className="rounded-2xl bg-[#F8FAFC] p-4 border border-neutral-200/70">
                            <span className="text-neutral-500">{t('lessorExtra.portal.yieldPricing.lowTierTitle')}</span>
                            <div className="mt-1 tabular-nums text-lg font-bold text-[#0E4F7E]">
                              {formatVnd(court.minPrice)}
                            </div>
                            <span className="text-[11px] text-neutral-500">
                              {t('lessorExtra.portal.yieldPricing.lowTierDesc')}
                            </span>
                          </div>
                          <div className="rounded-2xl bg-[#F8FAFC] p-4 border border-neutral-200/70">
                            <span className="text-neutral-500">{t('lessorExtra.portal.yieldPricing.standardTierTitle')}</span>
                            <div className="mt-1 tabular-nums text-lg font-bold text-[#0F172A]">
                              {formatVnd(court.basePrice)}
                            </div>
                            <span className="text-[11px] text-neutral-500">
                              {t('lessorExtra.portal.yieldPricing.standardTierDesc')}
                            </span>
                          </div>
                          <div className="rounded-2xl bg-[#F4F8F4] p-4 border border-[#16422C]/25">
                            <span className="text-[#16422C] font-semibold">
                              {t('lessorExtra.portal.yieldPricing.peakTierTitle')}
                            </span>
                            <div className="mt-1 tabular-nums text-lg font-bold text-[#16422C]">
                              {formatVnd(court.maxPrice)}
                            </div>
                            <span className="text-[11px] text-neutral-600">
                              {t('lessorExtra.portal.yieldPricing.peakTierDesc')}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

              {/* ===================================================================== */}
              {/* TAB 5: SHOP PROFILE & VENUE STAFF MANAGEMENT                          */}
              {/* ===================================================================== */}
              {activeTab === 'SHOP_AND_STAFF' && !isStaffOnly && (
                <motion.div
                  key="lessor-shop-staff"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                  className="grid grid-cols-1 gap-6 xl:grid-cols-12"
                >
                  {/* Public Shop Profile Editor */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      onUpdateProviderProfile(activeProvider.providerId, {
                        shopSlogan: sloganDraft.trim(),
                        voucherLabel: voucherDraft.trim(),
                        responseTimeLabel: responseDraft.trim(),
                      });
                      flashToast(t('lessorExtra.portal.toasts.shopProfileSaved'));
                    }}
                    className="xl:col-span-6 rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-4 h-fit"
                  >
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#16422C]">
                        {t('lessorExtra.portal.shopAndStaff.shopEyebrow')}
                      </span>
                      <h3 className="mt-0.5 text-lg font-bold text-[#0F172A]">
                        {t('lessorExtra.portal.shopAndStaff.shopHeading')}
                      </h3>
                      <p className="text-xs text-neutral-500">
                        {t('lessorExtra.portal.shopAndStaff.shopSubtitle')}
                      </p>
                    </div>

                    <div className="space-y-3.5 text-xs">
                      <div>
                        <label className="mb-1 block font-semibold text-neutral-700">
                          {t('lessorExtra.portal.shopAndStaff.sloganLabel')}
                        </label>
                        <textarea
                          rows={3}
                          value={sloganDraft}
                          onChange={(e) => setSloganDraft(e.target.value)}
                          className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block font-semibold text-neutral-700">
                          {t('lessorExtra.portal.shopAndStaff.voucherLabel')}
                        </label>
                        <input
                          type="text"
                          value={voucherDraft}
                          onChange={(e) => setVoucherDraft(e.target.value)}
                          placeholder={t('lessorExtra.portal.shopAndStaff.voucherPlaceholder')}
                          className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-[#0F172A]"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block font-semibold text-neutral-700">
                          {t('lessorExtra.portal.shopAndStaff.responseLabel')}
                        </label>
                        <input
                          type="text"
                          value={responseDraft}
                          onChange={(e) => setResponseDraft(e.target.value)}
                          className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-[#0F172A]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                      {onOpenPublicShop && (
                        <ActionButton
                          type="button"
                          variant="outline"
                          size="sm"
                          arrow="up-right"
                          onClick={() => onOpenPublicShop(activeProvider.providerId)}
                        >
                          {t('lessorExtra.portal.shopAndStaff.viewShopBtn')}
                        </ActionButton>
                      )}
                      <ActionButton type="submit" variant="forest" size="sm">
                        {t('lessorExtra.portal.shopAndStaff.saveShopBtn')}
                      </ActionButton>
                    </div>
                  </form>

                  {/* Venue Staff Provisioning */}
                  <div className="xl:col-span-6 rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-4">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#0E4F7E]">
                        {t('lessorExtra.portal.shopAndStaff.staffEyebrow')}
                      </span>
                      <h3 className="mt-0.5 text-lg font-bold text-[#0F172A]">
                        {t('lessorExtra.portal.shopAndStaff.staffHeading')}
                      </h3>
                      <p className="text-xs text-neutral-500">
                        {t('lessorExtra.portal.shopAndStaff.staffSubtitle')}
                      </p>
                    </div>

                    <form onSubmit={handleCreateStaffAccount} className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="mb-1 block font-semibold text-neutral-700">
                          {t('lessorExtra.portal.shopAndStaff.staffNameLabel')}
                        </label>
                        <input
                          type="text"
                          required
                          value={staffName}
                          onChange={(e) => setStaffName(e.target.value)}
                          placeholder={t('lessorExtra.portal.shopAndStaff.staffNamePlaceholder')}
                          className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2 text-[#0F172A]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-neutral-700">
                          {t('lessorExtra.portal.shopAndStaff.staffEmailLabel')}
                        </label>
                        <input
                          value={staffEmail}
                          onChange={(e) => setStaffEmail(e.target.value)}
                          required
                          type="email"
                          className="w-full rounded-xl border border-neutral-200 px-3 py-2"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-neutral-700">
                          {t('lessorExtra.portal.shopAndStaff.staffUsernameLabel')}
                        </label>
                        <input
                          type="text"
                          required
                          value={staffUsername}
                          onChange={(e) => setStaffUsername(e.target.value)}
                          placeholder={t('lessorExtra.portal.shopAndStaff.staffUsernamePlaceholder')}
                          className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2 text-[#0F172A]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-neutral-700">
                          {t('lessorExtra.portal.shopAndStaff.staffPasswordLabel')}
                        </label>
                        <input
                          type="password"
                          minLength={8}
                          required
                          value={staffPassword}
                          onChange={(e) => setStaffPassword(e.target.value)}
                          className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2 font-mono text-[#0F172A]"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <ActionButton type="submit" variant="ink" size="sm" fullWidth>
                          {t('lessorExtra.portal.shopAndStaff.createStaffBtn')}
                        </ActionButton>
                      </div>
                    </form>

                    <div className="space-y-2 border-t border-neutral-100 pt-3 text-xs">
                      {myStaffMembers.map((st) => (
                        <div
                          key={st.id}
                          className="flex items-center justify-between rounded-xl border border-neutral-200/80 bg-[#F8FAFC] px-3.5 py-2.5"
                        >
                          <div>
                            <div className="font-bold text-[#0F172A]">
                              {st.firstName} {st.lastName} • <code>{st.username}</code>
                            </div>
                            <div className="text-[11px] text-neutral-500">
                              {st.email}
                            </div>
                          </div>
                          <span>{st.status === 'ACTIVE' ? t('lessorExtra.portal.shopAndStaff.staffActive') : t('lessorExtra.portal.shopAndStaff.staffLocked')}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}

              {/* ===================================================================== */}
              {/* TAB: LESSOR CUSTOMER REVIEWS & REPLIES (SHOPEE STYLE)                 */}
              {/* ===================================================================== */}
              {activeTab === 'REVIEWS' && !isStaffOnly && (
                <motion.div
                  key="lessor-reviews"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                >
                  <LessorReviewManager
                    tenantId={tenantId}
                    canReply={activeRole === 'MANAGER' || activeRole === 'ADMIN'}
                    onFlashToast={flashToast}
                  />
                </motion.div>
              )}

              {/* ===================================================================== */}
              {/* TAB 6: ESCROW WALLET & NET PAYOUT SETTLEMENT                          */}
              {/* ===================================================================== */}
              {activeTab === 'ESCROW_WALLET' && !isStaffOnly && (
                <motion.div
                  key="lessor-wallet"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                  className="space-y-6"
                >
                  {escrowWalletError && (
                    <div
                      role="alert"
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-xs text-rose-900"
                    >
                      <span>{escrowWalletError}</span>
                      <button
                        type="button"
                        onClick={() => setWalletRefreshTick((n) => n + 1)}
                        disabled={escrowWalletLoading}
                        className="min-h-9 shrink-0 rounded-full border border-rose-300 bg-white px-4 py-1.5 font-bold text-rose-900 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                      >
                        {isVi ? 'Thử tải lại ví' : 'Retry wallet sync'}
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div className="rounded-[26px] border border-[#16422C]/25 bg-[#F4F8F4] p-6">
                      <span className="text-xs font-bold text-[#16422C]">
                        {isVi ? 'Số dư khả dụng đề nghị đối soát' : 'Available balance for payout request'}
                      </span>
                      <div className="mt-2 tabular-nums text-2xl sm:text-3xl font-bold text-[#16422C]">
                        {escrowWallet
                          ? formatVnd(escrowWallet.withdrawableBalance)
                          : escrowWalletError
                            ? '—'
                            : t('lessorExtra.portal.wallet.unverifiedBalance')}
                        {escrowWallet && <small className="mt-1 block text-xs font-normal text-neutral-700">
                          {t('lessorExtra.portal.wallet.balanceBreakdown', {
                            held: formatVnd(escrowWallet.heldBalance),
                            reserved: formatVnd(escrowWallet.reservedBalance),
                            debt: formatVnd(escrowWallet.commissionDebt),
                          })}
                        </small>}
                      </div>
                      <div className="mt-2 space-y-2 text-xs text-neutral-600">
                        {escrowWallet && escrowWallet.commissionDebt > 0 && (
                          <button
                            type="button"
                            onClick={async () => {
                              if (!tenantId) return;
                              try { setDebtQr(await marketplaceApi.requestCommissionDebtQr(tenantId)); setDebtError(''); }
                              catch (err) { setDebtError(err instanceof Error ? err.message : t('lessorExtra.portal.wallet.debtQrError')); }
                            }}
                            className="inline-flex min-h-10 items-center justify-center rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                          >
                            {t('lessorExtra.portal.wallet.generateDebtQrBtn')}
                          </button>
                        )}
                        {debtQr && <div className="rounded-xl border border-amber-200 bg-white p-3 space-y-2">
                          <span className="block font-semibold text-[#0F172A]">{t('lessorExtra.portal.wallet.debtQrTitle', { amount: formatVnd(debtQr.amount), reference: debtQr.reference })}</span>
                          <QRCodeSVG value={debtQr.payload} size={160} />
                          {debtQr.sandbox && <span className="block text-[11px] text-amber-800">{t('lessorExtra.portal.wallet.debtQrSandbox')}</span>}
                        </div>}
                        {debtError && <p role="alert" className="font-semibold text-rose-700">{debtError}</p>}
                        <p className="tabular-nums">
                          {escrowWallet
                            ? t('lessorExtra.portal.wallet.disbursedSummary', {
                                disbursed: formatVnd(escrowWallet.alreadyDisbursed),
                                commission: formatVnd(escrowWallet.realizedCommissionDeducted),
                              })
                            : isVi
                              ? 'Số liệu đã ghi sổ chi trả & khấu trừ hoa hồng sẽ hiển thị sau khi đồng bộ ví.'
                              : 'Recorded payouts and deducted commission appear once the wallet syncs.'}
                        </p>
                      </div>
                      <form onSubmit={handleSubmitPayoutRequest} className="mt-4 space-y-2">
                        <div className="flex gap-2">
                          <input
                            type="number"
                            min={1000}
                            max={escrowWallet?.withdrawableBalance ?? 0}
                            value={payoutReqAmount}
                            onChange={(e) => setPayoutReqAmount(e.target.value)}
                            placeholder={t('lessorExtra.portal.wallet.payoutAmountPlaceholder')}
                            className="min-h-10 w-full rounded-xl border border-[#16422C]/25 bg-white px-3 py-2 text-xs font-bold tabular-nums text-[#0F172A]"
                          />
                        </div>
                        <input
                          type="text"
                          value={payoutReqNote}
                          onChange={(e) => setPayoutReqNote(e.target.value)}
                          placeholder={t('lessorExtra.portal.wallet.payoutNotePlaceholder')}
                          className="min-h-10 w-full rounded-xl border border-[#16422C]/20 bg-white px-3 py-1.5 text-xs text-[#0F172A]"
                        />
                        <button
                          type="submit"
                          disabled={
                            payoutReqSubmitting ||
                            (!escrowWallet || escrowWallet.withdrawableBalance <= 0)
                          }
                          className="min-h-11 w-full rounded-full bg-[#16422C] py-2.5 text-xs font-bold text-white hover:bg-[#0F172A] transition disabled:opacity-50 cursor-pointer"
                        >
                          {payoutReqSubmitting
                            ? t('lessorExtra.portal.wallet.payoutSubmittingBtn')
                            : t('lessorExtra.portal.wallet.payoutSubmitBtn')}
                        </button>
                        <p className="text-[11px] leading-relaxed text-neutral-500">
                          {isVi
                            ? 'Yêu cầu sẽ chuyển tới Kế toán kiểm tra, thực hiện chuyển khoản ngân hàng bên ngoài và ghi nhận mã UNC trên hệ thống.'
                            : 'Requests are queued for Finance review; bank transfers happen externally and are recorded with a bank reference.'}
                        </p>
                      </form>
                    </div>

                    <div className="rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs">
                      <span className="text-xs font-semibold text-neutral-500">
                        {t('lessorExtra.portal.wallet.gmvTitle')}
                      </span>
                      <div className="mt-2 tabular-nums text-2xl font-bold text-[#0F172A]">
                        {escrowWallet
                          ? formatVnd(escrowWallet.grossGmv)
                          : escrowWalletError
                            ? '—'
                            : formatVnd(metrics.weeklyGross)}
                      </div>
                      <p className="mt-2 text-xs tabular-nums text-neutral-500 leading-relaxed">
                        {escrowWallet
                          ? t('lessorExtra.portal.wallet.gmvBreakdown', {
                              collected: formatVnd(escrowWallet.onlineEscrowCollected),
                              payable: formatVnd(escrowWallet.grossPartnerPayable),
                            })
                          : '—'}
                      </p>
                      {(escrowWallet?.pendingRequests?.length ?? 0) > 0 && (
                        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                          {t('lessorExtra.portal.wallet.pendingPayoutRequests', { count: escrowWallet?.pendingRequests.length ?? 0 })}
                        </div>
                      )}
                    </div>

                    <div className="rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs">
                      <span className="text-xs font-semibold text-neutral-500">
                        {t('lessorExtra.portal.wallet.bankTitle')}
                      </span>
                      <div className="mt-2 text-base font-bold text-[#0F172A]">
                        {escrowWallet
                          ? `${escrowWallet.bankCode} • ${escrowWallet.maskedBankAccountNumber}`
                          : escrowWalletError
                            ? isVi
                              ? 'Chưa tải được thông tin NH'
                              : 'Bank details unavailable'
                            : t('lessorExtra.portal.wallet.bankSyncing')}
                      </div>
                      <p className="mt-1 text-xs text-neutral-600">
                        {t('lessorExtra.portal.wallet.bankHolderLabel', { holder: escrowWallet?.bankAccountHolder ?? activeProvider.providerName.toUpperCase() })}
                      </p>
                      <p className="mt-0.5 text-[11px] text-neutral-500">
                        {t('lessorExtra.portal.wallet.bankTaxAndCommission', {
                          taxCode: escrowWallet?.taxCode ?? '—',
                          rate: escrowWallet?.commissionRatePct ?? activeProvider.commissionRatePct,
                        })}
                      </p>
                      <span className="mt-3 inline-block rounded-full bg-[#E6F1F8] px-3 py-1 text-[11px] font-semibold text-[#0E4F7E]">
                        {t('lessorExtra.portal.wallet.ledgerBadge')}
                      </span>
                    </div>
                  </div>

                  {/* Bank Setting & KYC Verification Workflow */}
                  <LessorBankKycPanel
                    tenantId={tenantId}
                    wallet={escrowWallet}
                    fallbackProviderName={activeProvider.providerName}
                    onRefreshWallet={() =>
                      marketplaceApi
                        .getTenantEscrowWallet(tenantId)
                        .then((w) => setEscrowWallet(w))
                    }
                    onFlashToast={flashToast}
                  />

                  {/* Payout History Table synced with Accountant partner_settlements */}
                  <div className="rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-4">
                    <h3 className="text-base font-bold text-[#0F172A]">
                      {t('lessorExtra.portal.wallet.settlementsHeading', { count: escrowWallet?.settlementHistory?.length ?? 0 })}
                    </h3>

                    {(escrowWallet?.settlementHistory?.length ?? 0) === 0 ? (
                      <div className="rounded-2xl bg-[#F8FAFC] p-5 text-xs text-neutral-500 border border-neutral-200/60">
                        {t('lessorExtra.portal.wallet.settlementsEmpty')}
                      </div>
                    ) : (
                      <div className="space-y-2.5 text-xs">
                        {(escrowWallet?.settlementHistory ?? []).map((p) => (
                          <div
                            key={p.settlementId}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] px-4 py-3"
                          >
                            <div>
                              <span className="font-mono font-bold text-[#16422C]">{p.settlementCode}</span> •{' '}
                              <span className="font-mono font-semibold text-[#0F172A]">UNC: {p.bankTransferRef}</span>
                              <div className="mt-0.5 text-[11px] text-neutral-500">
                                {t('lessorExtra.portal.wallet.settlementItemMeta', {
                                  period: p.periodLabel,
                                  bankCode: p.bankCode,
                                  accountNumber: p.bankAccountNumber,
                                  holder: p.bankAccountHolder,
                                })}
                              </div>
                            </div>
                            <div className="text-right tabular-nums">
                              <div className="font-bold text-[#16422C] text-sm">
                                +{formatVnd(p.disbursedAmount)}
                              </div>
                              <div className="text-[11px] text-neutral-400">
                                {t('lessorExtra.portal.wallet.settlementRemaining', { amount: formatVnd(p.remainingAfterSnapshot) })}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
      {canEditFloor && masterEditorTenant === tenantId && (
        <VenueMasterFloorEditor key={tenantId} tenantId={tenantId} venueName={activeProvider.providerName}
          onClose={() => setMasterEditorTenant(null)} onSaved={() => setCourtRefresh(revision => revision + 1)} />
      )}
      {canEditFloor && floorEditor && (
        <CourtFloorEditor key={`${tenantId}:${floorEditor.groupId}`} tenantId={tenantId} {...floorEditor}
          listing={myListings.find(item => item.groupId === floorEditor.groupId)}
          onClose={() => setFloorEditor(null)}
          onUnitsChanged={() => setCourtRefresh(revision => revision + 1)}
          onSaved={() => {
            setFloorEditor(null);
            setCourtRefresh(revision => revision + 1);
            flashToast(t('lessorExtra.portal.toasts.floorSaved'));
          }} />
      )}
      <BookingOrderDetailModal
        order={selectedDetailOrder}
        courtListing={selectedDetailCourt}
        isStaffOnly={isStaffOnly}
        onClose={() => setDetailOrderId(null)}
        onStartCheckIn={(order, mode) => openCheckInModalForOrder(order, mode)}
        onMarkNoShow={orderId => void updateOrderStatus(orderId, 'NO_SHOW')}
        onUpdateOrderAddOns={handleUpdateOrderAddOns}
        allowEditAddOns={false}
        onOpenManageCourtServices={(groupId) => {
          setFocusedServiceGroupId(groupId);
          setActiveTab('ADDON_PRODUCTS');
        }}
      />
      <CreateCourtGroupModal
        open={showCreateCourtForm && !isStaffOnly}
        onClose={() => setShowCreateCourtForm(false)}
        sports={sports}
        activeProvider={activeProvider}
        defaultVenueName={myListings[0]?.venueName ?? activeProvider.providerName}
        defaultAddress={myListings[0]?.venueAddress ?? `${activeProvider.district}, ${activeProvider.city}`}
        presetCovers={presetCovers}
        onCreateListing={onCreateNewListing}
        onCreatedSuccess={(groupName) =>
          flashToast(t('lessorExtra.portal.toasts.groupCreated', { groupName }))
        }
      />
      <QrCheckInScannerModal
        open={qrModalOpen}
        initialTab={qrModalTab}
        allowedModes={qrModalAllowedModes}
        initialOrder={qrModalOrder}
        initialQuery={qrModalQuery}
        providerOrders={actionableOrders}
        activeVenueName={activeProvider.providerName}
        onClose={() => setQrModalOpen(false)}
        onPinFailedAttempt={handlePinFailedAttempt}
        onConfirmCheckIn={(orderId, method) => {
          updateOrderStatus(orderId, 'COMPLETED');
          setQrScanInput('');
          flashToast(
            method === 'PIN_COUNTER'
              ? t('lessorExtra.portal.toasts.checkinPinSuccess', { orderId })
              : t('lessorExtra.portal.toasts.checkinQrSuccess', { orderId })
          );
        }}
      />
    </section>
  );
};

