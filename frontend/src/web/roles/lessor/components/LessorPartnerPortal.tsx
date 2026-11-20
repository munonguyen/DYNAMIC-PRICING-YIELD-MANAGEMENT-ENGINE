import { QRCodeSVG } from 'qrcode.react';
import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Camera,
  Check,
  ChevronRight,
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
  PartnerEscrowWallet,
  PhysicalCourtUnit,
  PublishedListing,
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
import { CourtFloorEditor } from './CourtFloorEditor';
import { VenueMasterFloorEditor } from './VenueMasterFloorEditor';
import type { VenueFloorArchetype } from '@shared/components/court-floor/CourtFloorCanvas';
import { CourtUnitInventory } from '@web/roles/staff/components/CourtUnitInventory';
import { WeeklyScheduleGrid, type WeeklyFixedBlock } from '@web/roles/staff/components/WeeklyScheduleGrid';
import { VenueChatWorkspace } from '@shared/components/chat/VenueChatWorkspace';
import { getActiveLessorServices, resolveCourtThumbnail } from '@shared/data/courtServicesData';
import { LessorReviewManager } from './LessorReviewManager';
import { LessorBankKycPanel } from './LessorBankKycPanel';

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
  | 'ESCROW_WALLET';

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
  onCreateNewListing: (newListing: PublishedListing) => Promise<void>;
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

const PRESET_COURT_COVERS: { label: string; url: string }[] = [
  { label: 'Sân Pickleball Mái Vòm Chuẩn Giải', url: '/images/court-pickleball-dome.jpg' },
  { label: 'Sân Pickleball Ngoài Trời', url: '/images/real-pickleball-outdoor.jpg' },
  { label: 'Sân Bóng Đá Cỏ Nhân Tạo Đèn Đêm', url: '/images/court-football-night.jpg' },
  { label: 'Sân Cầu Lông Thảm BWF Trong Nhà', url: '/images/court-badminton-arena.jpg' },
  { label: 'Sân Tennis Acrylic Tiêu Chuẩn', url: '/images/court-tennis-pro.jpg' },
  { label: 'Sân Bóng Rổ Sàn Gỗ FIBA', url: '/images/court-basketball-fiba.jpg' },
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
  const actionableOrders = useMemo(() => {
    if (!courtWorkspaceActive || !currentCourtSnapshot) return providerOrders;
    const latest = new Map(providerOrders.map(order => [order.reservationId, order]));
    for (const order of currentCourtSnapshot.bookings) latest.set(order.reservationId, order);
    return [...latest.values()];
  }, [providerOrders, currentCourtSnapshot, courtWorkspaceActive]);
  const [orderFilter, setOrderFilter] = useState<
    'ALL' | 'HELD' | 'CONFIRMED' | 'COMPLETED' | 'NO_SHOW' | 'CANCELLED'
  >('ALL');
  const [orderSearchQuery, setOrderSearchQuery] = useState<string>('');
  const [orderCourtFilter, setOrderCourtFilter] = useState<string>('ALL');
  const [orderDateScope, setOrderDateScope] = useState<'ALL' | 'TODAY' | 'WEEK'>('ALL');
  const [orderPage, setOrderPage] = useState<number>(1);
  const ORDERS_PAGE_SIZE = 10;
  const [qrScanInput, setQrScanInput] = useState<string>('');
  const [qrGroupScope, setQrGroupScope] = useState<string>('ALL');
  const [checkinHistory, setCheckinHistory] = useState<CheckInHistoryItem[]>([]);
  const [checkinHistoryLoading, setCheckinHistoryLoading] = useState<boolean>(false);
  const [checkinHistoryFilter, setCheckinHistoryFilter] = useState<'ALL' | 'QR_SCAN' | 'PIN_COUNTER'>('ALL');
  const [chatUnreadCount, setChatUnreadCount] = useState<number>(0);
  const [analyticsDays, setAnalyticsDays] = useState<number>(7);
  const [analyticsData, setAnalyticsData] = useState<AnalyticsDashboardData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState<boolean>(false);
  const [reindexingEs, setReindexingEs] = useState<boolean>(false);

  // Setting sân vật lý & mô hình mặt bằng (tùy biến số lượng/mã sân theo từng cơ sở)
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
      flashToast(error instanceof Error ? error.message : 'Không tải được danh sách sân vật lý.');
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
        flashToast('Nhập ít nhất 1 mã sân riêng (ví dụ: VIP_01, A2).');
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
      flashToast(`✓ Đã cập nhật "${groupName}" lên ${nextUnits.length} sân vật lý. Hãy mở Sơ đồ để sắp xếp vị trí sân mới.`);
    } catch (error) {
      flashToast(error instanceof Error ? error.message : 'Không thêm được sân vật lý.');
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
      flashToast(error instanceof Error ? error.message : 'Không cập nhật được sân vật lý.');
    } finally {
      setUnitBusyId(null);
    }
  };

  useEffect(() => {
    let active = true;
    setProviderOrders([]);
    if (!tenantId) return;
    const poll = async () => {
      if (document.visibilityState === 'hidden') return;
      try {
        const orders = await marketplaceApi.getVenueOrders(tenantId);
        if (active) setProviderOrders(orders);
      } catch (error) {
        if (active) setToastMsg(error instanceof Error ? error.message : 'Không tải được danh sách đơn.');
      }
    };
    void poll();
    const timer = window.setInterval(poll, 15_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [tenantId, orderRevision]);

  useEffect(() => {
    if (!tenantId || activeTab !== 'QR_CHECKIN') return;
    const controller = new AbortController();
    setCheckinHistoryLoading(true);
    void marketplaceApi
      .getCheckInHistory(tenantId, undefined, 50, controller.signal)
      .then((rows) => {
        if (!controller.signal.aborted) setCheckinHistory(rows);
      })
      .catch(() => {
        // Silent fallback if transient network error; orders table still tracks check-ins
      })
      .finally(() => {
        if (!controller.signal.aborted) setCheckinHistoryLoading(false);
      });
    return () => controller.abort();
  }, [tenantId, activeTab, orderRevision]);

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
          setCourtStatusError(error instanceof Error ? error.message : 'Không tải được trạng thái sân.');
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
      flashToast(error instanceof Error ? error.message : 'Không tải được báo cáo.');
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
        if (live) setToastMsg(error instanceof Error ? error.message : 'Không tải được báo cáo.');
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
        if (!order) throw new Error('Không tìm thấy đơn đặt sân để cập nhật.');
        await marketplaceApi.markNoShow(order.reservationId);
        flashToast(`Đã đánh dấu đơn ${orderId} bỏ lịch.`);
      }
      setOrderRevision((revision) => revision + 1);
    } catch (error) {
      flashToast(error instanceof Error ? error.message : 'Không thể cập nhật trạng thái đơn.');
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
    flashToast('Lịch định kỳ chưa có dịch vụ lưu. Vui lòng tạo từng ca sân.');
  const handleRemoveWeeklyFixedBlock = (_blockId: string) =>
    flashToast('Lịch định kỳ chưa có dịch vụ lưu.');
  const handleToggleWalkInLock = (_groupId: string, _unitNumber: string, _groupName: string) =>
    flashToast('Giữ sân tại quầy chưa có dịch vụ lưu.');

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
    flashToast('Chỉnh dịch vụ trên đơn đã đặt cần nghiệp vụ điều chỉnh hóa đơn.');

  const venueSupportsQr = myListings.some((l) => l.checkinMode === 'QR_STAFF');
  const venueSupportsPin = myListings.some(
    (l) => l.checkinMode === 'PIN_COUNTER' || l.checkinMode === 'MANUAL'
  );

  const handlePinFailedAttempt = () => setOrderRevision((revision) => revision + 1);

  const handleManualQrVerify = (e: React.FormEvent) => {
    e.preventDefault();
    const q = qrScanInput.trim();
    const matchedPinOrder = !venueSupportsQr
      ? providerOrders.find(
          (o) =>
            o.orderId.toLowerCase() === q.toLowerCase() ||
            o.orderId.replace('#', '').toLowerCase() === q.replace('#', '').toLowerCase()
        ) ?? null
      : null;

    setQrModalOrder(matchedPinOrder);
    if (venueSupportsQr) {
      setQrModalTab('SCANNER');
      setQrModalAllowedModes(['SCANNER']);
      setQrModalQuery(q);
    } else {
      setQrModalTab('PIN_VERIFY');
      setQrModalAllowedModes(['PIN_VERIFY']);
      setQrModalQuery('');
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
    activeProvider.responseTimeLabel ?? 'Trong vài phút'
  );

  useEffect(() => {
    setSloganDraft(activeProvider.shopSlogan ?? '');
    setVoucherDraft(activeProvider.voucherLabel ?? '');
    setResponseDraft(activeProvider.responseTimeLabel ?? 'Trong vài phút');
  }, [activeProvider]);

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
      flashToast(`Đã cấp tài khoản @${staff.username}.`);
    } catch (error) {
      flashToast(error instanceof Error ? error.message : 'Không thể cấp tài khoản.');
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
  const [payoutReqAmount, setPayoutReqAmount] = useState<string>('');
  const [payoutReqNote, setPayoutReqNote] = useState<string>('');
  const [payoutReqSubmitting, setPayoutReqSubmitting] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    if (tenantId && !isStaffOnly) {
      marketplaceApi
        .getTenantEscrowWallet(tenantId)
        .then((w) => {
          if (!active) return;
          setEscrowWallet(w);
          if (w.withdrawableBalance > 0) {
            setPayoutReqAmount(String(w.withdrawableBalance));
          }
        })
        .catch(() => {
          if (active) setEscrowWallet(null);
        });
    }
    return () => {
      active = false;
    };
  }, [tenantId, isStaffOnly, activeTab, orderRevision]);

  const handleSubmitPayoutRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tenantId) return;
    const amt = Number(payoutReqAmount);
    if (!Number.isFinite(amt) || amt < 1000) {
      flashToast('Số tiền yêu cầu giải ngân tối thiểu là 1.000₫.');
      return;
    }
    setPayoutReqSubmitting(true);
    try {
      const receipt = await marketplaceApi.submitTenantPayoutRequest(tenantId, {
        amount: amt,
        note: payoutReqNote.trim(),
      });
      flashToast(
        `✓ Đã gửi yêu cầu giải ngân ${formatVnd(receipt.requestedAmount)} (${receipt.requestCode}) sang Kế toán Sàn!`
      );
      setPayoutReqNote('');
      const refreshed = await marketplaceApi.getTenantEscrowWallet(tenantId);
      setEscrowWallet(refreshed);
    } catch (error) {
      flashToast(error instanceof Error ? error.message : 'Không thể gửi yêu cầu giải ngân.');
    } finally {
      setPayoutReqSubmitting(false);
    }
  };

  // --- COMPUTED METRICS FOR THIS LESSOR (100% REAL DATA FROM DB/ES + STORED ORDERS) ---
  const metrics = useMemo(() => {
    const publishedGroups = myListings.filter((l) => l.published !== false);
    const totalPhysicalCourts = myListings.reduce(
      (sum, l) => sum + (l.upcomingSlots[0]?.totalCapacity ?? 4),
      0
    );
    const totalActiveAddons = myListings.reduce(
      (sum, l) => sum + (l.addOnServices ?? []).filter((s) => s.enabled !== false).length,
      0
    );
    const useRemoteAnalytics =
      analyticsData && analyticsData.dataSource !== 'LOCAL_SESSION_DB';

    const activeOrders = providerOrders.filter((o) => o.status !== 'CANCELLED');
    const localGross = activeOrders.reduce((s, o) => s + o.courtPrice + o.addOnTotal, 0);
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
    const withdrawnNet = escrowWallet?.alreadyDisbursed ?? 0;
    const rawWithdrawable = escrowWallet
      ? escrowWallet.grossPartnerPayable
      : useRemoteAnalytics
        ? analyticsData.withdrawableBalance
        : Math.max(0, localCompletedGross - commissionAmt);
    const withdrawableBalance = escrowWallet
      ? escrowWallet.withdrawableBalance
      : Math.max(0, rawWithdrawable - withdrawnNet);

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
      label: 'Tổng quan & Biểu đồ',
      sub: 'Doanh thu, lấp đầy & kênh thanh toán',
      staffAllowed: true,
    },
    {
      id: 'QR_CHECKIN',
      label: 'Quầy Soát QR & PIN',
      sub: 'Quét vé chống giả, nhập PIN & hàng chờ nhận sân',
      badge: `${metrics.pendingCheckins} chờ`,
      staffAllowed: true,
    },
    {
      id: 'ORDERS_CHECKIN',
      label: 'Danh sách Đơn Đặt Sân',
      sub: 'Tra cứu toàn bộ đơn, lọc ca & xử lý',
      badge: `${providerOrders.length} đơn`,
      staffAllowed: true,
    },
    {
      id: 'LIVE_COURTS',
      label: isAdminInspector ? 'Sân & Ca Hôm Nay' : 'Ca Sân Hôm Nay',
      sub: 'Điều phối khách nhận sân, lọc ca & trạng thái',
      badge: `${currentCourtSnapshot?.bookings.length ?? actionableOrders.length} ca`,
      staffAllowed: true,
    },
    {
      id: 'WEEKLY_SCHEDULE',
      label: 'Lịch Thuê Theo Tuần',
      sub: 'Thời khóa biểu T2 → CN theo ca giờ',
      badge: `${weeklyFixedBlocks.length > 0 ? `${weeklyFixedBlocks.length} cố định` : 'T2–CN'}`,
      staffAllowed: true,
    },
    {
      id: 'COURTS_INVENTORY',
      label: 'Quản lý Cụm Sân & Đăng Sân',
      sub: 'Sơ đồ mặt bằng và danh sách các cụm sân',
      badge: `${metrics.publishedCount}/${metrics.totalGroups}`,
      staffAllowed: true,
    },
    {
      id: 'ADDON_PRODUCTS',
      label: 'Nước uống & Dịch vụ Đi kèm',
      sub: 'Menu riêng từng sân, giá & tồn kho',
      badge: `${metrics.totalActiveAddons} món`,
      staffAllowed: false,
    },
    {
      id: 'YIELD_PRICING',
      label: 'Định giá Động & Giờ Vàng',
      sub: 'Biên độ giá sàn/trần & chiến lược ca',
      staffAllowed: false,
    },
    {
      id: 'SHOP_AND_STAFF',
      label: 'Hồ sơ Gian hàng & Nhân sự',
      sub: 'Ưu đãi shop công khai & cấp TK Staff',
      staffAllowed: false,
    },
    {
      id: 'REVIEWS',
      label: 'Đánh giá Khách hàng',
      sub: 'Shopee 1-5★ & Phản hồi Chủ sân',
      staffAllowed: false,
    },
    {
      id: 'ESCROW_WALLET',
      label: 'Ví Chủ Sân & Rút tiền Ký quỹ',
      sub: `Hoa hồng ${activeProvider.commissionRatePct}% • Đối soát tự động`,
      staffAllowed: false,
    },
  ];

  const visibleNavItems = navItems.filter((item) => !isStaffOnly || item.staffAllowed);

  const todayIsoLocal = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const sevenDaysAgoIsoLocal = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const orderStatusCounts = useMemo(() => {
    return {
      ALL: providerOrders.length,
      HELD: providerOrders.filter((o) => o.status === 'HELD').length,
      CANCELLED: providerOrders.filter((o) => o.status === 'CANCELLED').length,
      CONFIRMED: providerOrders.filter((o) => o.status === 'CONFIRMED').length,
      COMPLETED: providerOrders.filter((o) => o.status === 'COMPLETED').length,
      NO_SHOW: providerOrders.filter((o) => o.status === 'NO_SHOW').length,
    };
  }, [providerOrders]);

  const filteredOrders = useMemo(() => {
    const q = orderSearchQuery.trim().toLowerCase();
    return providerOrders.filter((o) => {
      if (orderFilter !== 'ALL' && o.status !== orderFilter) return false;
      if (orderCourtFilter !== 'ALL' && o.groupId !== orderCourtFilter) return false;
      if (orderDateScope === 'TODAY') {
        const isToday = o.dateIso ? o.dateIso === todayIsoLocal : o.slotLabel.includes('Hôm nay');
        if (!isToday) return false;
      } else if (orderDateScope === 'WEEK') {
        if (o.dateIso && o.dateIso < sevenDaysAgoIsoLocal) return false;
      }
      if (q) {
        const matchText =
          o.orderId.toLowerCase().includes(q) ||
          o.qrCode.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.customerPhone.toLowerCase().includes(q) ||
          (o.customerEmail ?? '').toLowerCase().includes(q) ||
          o.unitNumber.toLowerCase().includes(q);
        if (!matchText) return false;
      }
      return true;
    });
  }, [
    providerOrders,
    orderFilter,
    orderCourtFilter,
    orderDateScope,
    orderSearchQuery,
    todayIsoLocal,
    sevenDaysAgoIsoLocal,
  ]);

  const totalOrderPages = Math.max(1, Math.ceil(filteredOrders.length / ORDERS_PAGE_SIZE));
  const safeOrderPage = Math.min(orderPage, totalOrderPages);
  const paginatedOrders = useMemo(
    () =>
      filteredOrders.slice(
        (safeOrderPage - 1) * ORDERS_PAGE_SIZE,
        safeOrderPage * ORDERS_PAGE_SIZE
      ),
    [filteredOrders, safeOrderPage, ORDERS_PAGE_SIZE]
  );

  useEffect(() => {
    setOrderPage(1);
  }, [orderFilter, orderSearchQuery, orderCourtFilter, orderDateScope, activeProvider.providerId]);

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
                    ? 'Quầy Trực Sân • STAFF'
                    : isAdminInspector
                      ? 'Chế độ Giám sát Đối tác • ADMIN'
                      : 'Hệ thống Quản trị Người Cho Thuê • LESSOR PORTAL'}
                </span>
                <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-medium text-emerald-100">
                  ✓ {activeProvider.legalEntityType || 'Đã xác thực KYC Pháp lý'}
                </span>
                <span className="rounded-full border border-white/15 bg-black/25 px-3 py-1 text-[11px] text-white/80">
                  Tài khoản: @{session.username}
                </span>
              </div>

              <h1 className="text-2xl sm:text-[32px] font-bold tracking-[-0.025em] leading-tight text-white">
                {activeProvider.providerName}
              </h1>
              <p className="max-w-2xl text-xs sm:text-sm text-emerald-100/80">
                {[activeProvider.district, activeProvider.city].filter(Boolean).join(', ')
                  ? `${[activeProvider.district, activeProvider.city].filter(Boolean).join(', ')} • `
                  : ''}
                Quản lý <strong>{metrics.totalGroups} cụm sân</strong> ({metrics.totalPhysicalCourts} sân vật lý) •
                Chiết khấu hoa hồng sàn: <strong>{activeProvider.commissionRatePct}%/đơn</strong>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {isAdminInspector && (
                <div className="rounded-full bg-white px-1 py-0.5 text-[#0F172A]">
                  <PillSelect
                    prefix="Đối tác:"
                    ariaLabel="Chọn đối tác cho thuê cần kiểm tra"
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
                  Xem Hồ sơ Gian hàng Công khai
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
                  + Đăng Cụm Sân Mới
                </button>
              )}

              {onLogout && !embeddedForAdmin && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="rounded-full border border-white/25 bg-white/8 px-3.5 py-2 text-xs font-semibold text-white/90 hover:bg-white/18"
                >
                  Đăng xuất
                </button>
              )}
            </div>
          </div>
        </motion.div>

        {/* GLOBAL LIVE FEEDBACK BANNER */}
        <AnimatePresence>
          {toastMsg && (
            <motion.div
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
              aria-label="Phân hệ quản lý cho thuê"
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
                <span className="font-bold text-[#0F172A]">Trạng thái Kênh Chat Khách</span>
                <div className="flex items-center gap-1.5">
                  {chatUnreadCount > 0 && (
                    <span className="rounded-full bg-[#16422C] px-2 py-0.5 text-[10px] font-bold text-white tabular-nums">
                      {chatUnreadCount} mới
                    </span>
                  )}
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                      staffChatEnabled
                        ? 'bg-[#E7F7D4] text-[#16422C]'
                        : 'bg-rose-50 text-rose-700'
                    }`}
                  >
                    {staffChatEnabled ? 'ĐANG BẬT' : 'TẠM KHÓA'}
                  </span>
                </div>
              </div>
              <p className="text-[11px] leading-relaxed text-neutral-500">
                Tỷ lệ phản hồi hiện tại: <strong>{activeProvider.responseRatePct}%</strong> ({activeProvider.responseTimeLabel}).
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
                  {activeTab === 'MESSAGES' ? 'Đang mở Chat (Đóng)' : 'Mở Hộp Chat'}
                </button>
                {!isStaffOnly && (
                  <button
                    type="button"
                    onClick={onToggleStaffChat}
                    className="rounded-xl border border-neutral-200 bg-[#F8FAFC] py-2 text-[11px] font-semibold text-neutral-700 hover:bg-neutral-100"
                  >
                    {staffChatEnabled ? 'Tạm khóa Staff' : 'Mở lại Staff'}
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
                            Doanh thu thực tế ({analyticsDays} ngày)
                          </span>
                          <div className="mt-1.5 text-xl sm:text-2xl font-bold text-[#0F172A]">
                            <AnimatedCounter value={metrics.grossRevenue} formatAsVnd />
                          </div>
                          <span className="mt-1 inline-block text-[11px] font-semibold text-[#16422C]">
                            ↑ Tiền sân + Nước &amp; Dịch vụ
                          </span>
                        </motion.div>

                        <motion.div
                          variants={DASHBOARD_STAGGER_ITEM}
                          className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs"
                        >
                          <span className="text-[11px] font-semibold text-neutral-500">
                            Tiền cọc giữ tại Ký quỹ
                          </span>
                          <div className="mt-1.5 text-xl sm:text-2xl font-bold text-[#0E4F7E]">
                            <AnimatedCounter value={metrics.escrowHeld} formatAsVnd />
                          </div>
                          <span className="mt-1 inline-block text-[11px] text-neutral-500">
                            Giải ngân ngay khi quét QR
                          </span>
                        </motion.div>

                        <motion.div
                          variants={DASHBOARD_STAGGER_ITEM}
                          className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs"
                        >
                          <span className="text-[11px] font-semibold text-neutral-500">
                            Đơn chờ khách nhận sân
                          </span>
                          <div className="mt-1.5 text-xl sm:text-2xl font-bold text-[#16422C]">
                            <AnimatedCounter value={metrics.pendingCheckins} suffix=" ca" />
                          </div>
                          <span className="mt-1 inline-block text-[11px] text-neutral-500">
                            Ân hạn trễ tối đa 15 phút
                          </span>
                        </motion.div>

                        <motion.div
                          variants={DASHBOARD_STAGGER_ITEM}
                          className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs"
                        >
                          <span className="text-[11px] font-semibold text-neutral-500">
                            Quy mô mở thuê hiện tại
                          </span>
                          <div className="mt-1.5 tabular-nums text-xl sm:text-2xl font-bold text-[#0F172A]">
                            {metrics.publishedCount}/{metrics.totalGroups} cụm
                          </div>
                          <span className="mt-1 inline-block text-[11px] text-neutral-500">
                            {metrics.totalPhysicalCourts} sân con • {metrics.totalActiveAddons} dịch vụ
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
                              flashToast(error instanceof Error ? error.message : 'Không thể lập lại chỉ mục.');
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
                        Điều phối Đơn &amp; Quầy Nhận Sân (Khu vực làm việc riêng)
                      </span>
                      <p className="text-xs text-neutral-600">
                        Hiện có <strong className="text-[#0F172A]">{metrics.pendingCheckins} đơn chờ nhận sân</strong> trong tổng số{' '}
                        <strong className="text-[#0F172A]">{providerOrders.length} đơn</strong>. Mở khu làm việc riêng để lọc tìm và xác thực khách đến sân.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <ActionButton
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setActiveTab('QR_CHECKIN')}
                      >
                        Mở Quầy Soát QR ({metrics.pendingCheckins}) →
                      </ActionButton>
                      <ActionButton
                        type="button"
                        variant="forest"
                        size="sm"
                        onClick={() => setActiveTab('ORDERS_CHECKIN')}
                      >
                        Mở Danh sách Đơn ({providerOrders.length}) →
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
                      <span className="text-[11px] font-semibold text-emerald-100/85">Chờ quét QR / PIN nhận sân</span>
                      <div className="mt-1 text-2xl font-bold tabular-nums">
                        <AnimatedCounter value={orderStatusCounts.CONFIRMED} suffix=" ca" />
                      </div>
                    </motion.div>
                    <motion.div
                      variants={DASHBOARD_STAGGER_ITEM}
                      whileHover={{ y: -2 }}
                      className="rounded-[22px] border border-[#DFECE9] bg-[#F5FAF9] p-4 text-[#153F37] transition-shadow hover:shadow-md"
                    >
                      <span className="text-[11px] font-semibold text-[#3B594D]">Đã hoàn tất nhận sân</span>
                      <div className="mt-1 text-2xl font-bold tabular-nums">
                        <AnimatedCounter value={orderStatusCounts.COMPLETED} suffix=" ca" />
                      </div>
                    </motion.div>
                    <motion.div
                      variants={DASHBOARD_STAGGER_ITEM}
                      whileHover={{ y: -2 }}
                      className="rounded-[22px] border border-rose-200 bg-rose-50/70 p-4 text-rose-800 transition-shadow hover:shadow-md"
                    >
                      <span className="text-[11px] font-semibold text-rose-700">Khách bỏ lịch (&gt;15 phút)</span>
                      <div className="mt-1 text-2xl font-bold tabular-nums">
                        <AnimatedCounter value={orderStatusCounts.NO_SHOW} suffix=" ca" />
                      </div>
                    </motion.div>
                  </motion.div>

                  {/* Adaptive Venue Verification Center */}
                  {(() => {
                    const scopedListings =
                      qrGroupScope === 'ALL'
                        ? myListings
                        : myListings.filter((l) => l.groupId === qrGroupScope);
                    const deskQr = scopedListings.some((l) => l.checkinMode === 'QR_STAFF');
                    const deskPin = scopedListings.some(
                      (l) => l.checkinMode === 'PIN_COUNTER' || l.checkinMode === 'MANUAL'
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
                                  <KeyRound className="h-3.5 w-3.5" /> Quầy Xác Thực Mã PIN (Cài đặt của Chủ sân)
                                </>
                              ) : qrOnlyDesk ? (
                                <>
                                  <QrCode className="h-3.5 w-3.5" /> Trung Tâm Soát Vé QR (Cài đặt của Chủ sân)
                                </>
                              ) : (
                                <>
                                  <QrCode className="h-3.5 w-3.5" /> Trung Tâm Soát QR &amp; PIN (Theo Cấu Hình Cụm)
                                </>
                              )}
                            </span>
                            <h3 className="text-lg sm:text-xl font-bold text-[#152938]">
                              {pinOnlyDesk
                                ? 'Nhập Mã PIN 6 chữ số từ Email khách & 4 số cuối SĐT để mở sân'
                                : qrOnlyDesk
                                  ? 'Quét mã QR khách xuất trình trên Email để đối chiếu & mở sân'
                                  : 'Chọn đúng phương thức của từng cụm sân (Quét QR hoặc Nhập Mã PIN 6 số)'}
                            </h3>
                            <p className="text-xs text-neutral-600">
                              {pinOnlyDesk
                                ? 'Chủ sân cấu hình chỉ dùng Mã PIN 6 số dùng 1 lần tại quầy (không dùng máy quét QR) và đối chiếu 4 số cuối SĐT.'
                                : qrOnlyDesk
                                  ? 'Chủ sân cấu hình Quét mã QR chống giả dùng 1 lần tại quầy, đúng cơ sở quản lý và đối chiếu 4 số cuối SĐT.'
                                  : 'Cụm dùng máy quét chỉ xử lý bằng QR; cụm không máy quét chỉ xử lý bằng Mã PIN 6 số theo thiết lập từng cụm.'}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 xl:shrink-0">
                            {myListings.length > 1 && (
                              <div className="min-w-[190px]">
                                <PillSelect
                                  variant="soft"
                                  ariaLabel="Chọn cụm sân cần soát vé"
                                  value={qrGroupScope}
                                  onChange={(val) => {
                                    setQrGroupScope(val);
                                    setCheckinHistoryFilter('ALL');
                                  }}
                                  options={[
                                    { value: 'ALL', label: `Tất cả cụm sân (${myListings.length})` },
                                    ...myListings.map((l) => ({
                                      value: l.groupId,
                                      label: `${l.groupName} (${l.checkinMode === 'PIN_COUNTER' || l.checkinMode === 'MANUAL' ? 'PIN' : 'QR'})`,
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
                                  setQrModalAllowedModes(['SCANNER']);
                                  setQrModalOpen(true);
                                }}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <QrCode className="h-3.5 w-3.5" /> Mở Máy Quét Camera QR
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
                                  setQrModalAllowedModes(['PIN_VERIFY']);
                                  setQrModalOpen(true);
                                }}
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <KeyRound className="h-3.5 w-3.5" /> Nhập Mã PIN 6 số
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
                              placeholder="Nhập nhanh mã vé QR (JTI / JWT) hoặc mã đơn (#AP-...) để đối chiếu ngay..."
                              className="flex-1 rounded-xl border border-[#D8E5DF] bg-white px-4 py-2.5 text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-[#16422C] focus:outline-none"
                            />
                            <ActionButton type="submit" variant="forest" size="sm">
                              Kiểm tra &amp; Mở sân
                            </ActionButton>
                          </form>
                        )}

                        <div className="grid gap-2.5 text-xs sm:grid-cols-3">
                          <div className="rounded-xl border border-[#E6EFEC] bg-[#FAFDFC] px-3.5 py-2.5">
                            <span className="font-bold text-[#145D4A]">Bước 1 · Quét / Nhập mã</span>
                            <p className="mt-0.5 text-[11px] text-[#526674]">Mở camera quét mã QR trên Email hoặc nhập mã PIN 6 chữ số.</p>
                          </div>
                          <div className="rounded-xl border border-[#E6EFEC] bg-[#FAFDFC] px-3.5 py-2.5">
                            <span className="font-bold text-[#145D4A]">Bước 2 · Soát 4 số SĐT</span>
                            <p className="mt-0.5 text-[11px] text-[#526674]">Đối chiếu đúng tên khách, 4 số cuối SĐT và mã sân vật lý.</p>
                          </div>
                          <div className="rounded-xl border border-[#E6EFEC] bg-[#FAFDFC] px-3.5 py-2.5">
                            <span className="font-bold text-[#145D4A]">Bước 3 · Thu dư &amp; Mở sân</span>
                            <p className="mt-0.5 text-[11px] text-[#526674]">Xác nhận tiền còn lại tại quầy (nếu có) và kích hoạt ca chơi.</p>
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
                    const deskQr = scopedListings.some((l) => l.checkinMode === 'QR_STAFF');
                    const deskPin = scopedListings.some(
                      (l) => l.checkinMode === 'PIN_COUNTER' || l.checkinMode === 'MANUAL'
                    );
                    const pinOnlyDesk = deskPin && !deskQr;
                    const qrOnlyDesk = deskQr && !deskPin;

                    const pendingQueue = providerOrders.filter(
                      (o) => o.status === 'CONFIRMED' && (qrGroupScope === 'ALL' || o.groupId === qrGroupScope)
                    );

                    const scopedHistory = checkinHistory.filter(
                      (row) => qrGroupScope === 'ALL' || row.groupId === qrGroupScope
                    );
                    const effectiveHistory = scopedHistory.filter((row) => {
                      if (pinOnlyDesk) return row.method !== 'QR_SCAN';
                      if (qrOnlyDesk) return row.method === 'QR_SCAN';
                      if (checkinHistoryFilter === 'QR_SCAN') return row.method === 'QR_SCAN';
                      if (checkinHistoryFilter === 'PIN_COUNTER') return row.method !== 'QR_SCAN';
                      return true;
                    });
                    const qrHistoryCount = scopedHistory.filter((r) => r.method === 'QR_SCAN').length;
                    const pinHistoryCount = scopedHistory.filter((r) => r.method !== 'QR_SCAN').length;

                    const formatCheckinClock = (iso?: string) => {
                      if (!iso) return '—';
                      return new Intl.DateTimeFormat('vi-VN', {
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
                                ? `Hàng chờ Nhập PIN Nhận sân (${pendingQueue.length})`
                                : qrOnlyDesk
                                  ? `Hàng chờ Quét mã QR Nhận sân (${pendingQueue.length})`
                                  : `Hàng chờ Soát vé & Nhận sân (${pendingQueue.length})`}
                            </h3>
                            <p className="text-xs text-[#526674]">
                              Chỉ hiển thị các đơn đã cọc đang chờ khách đến đối chiếu tại quầy.
                            </p>
                          </div>
                          <ActionButton
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setActiveTab('ORDERS_CHECKIN')}
                          >
                            Xem tất cả đơn ({providerOrders.length}) →
                          </ActionButton>
                        </div>

                        {pendingQueue.length === 0 ? (
                          <div className="px-6 py-10 text-center space-y-2">
                            <p className="text-sm font-semibold text-[#15382A]">
                              Hiện không còn khách nào trong hàng chờ soát vé.
                            </p>
                            <p className="text-xs text-[#526674]">
                              Các đơn mới được thanh toán cọc sẽ tự động xuất hiện tại đây.
                            </p>
                          </div>
                        ) : (
                          <div className="divide-y divide-[#E6EFEC]">
                            {pendingQueue.map((order) => {
                              const matchedListing =
                                myListings.find((l) => l.groupId === order.groupId) ??
                                listings.find((l) => l.groupId === order.groupId) ??
                                null;
                              const mode = matchedListing?.checkinMode ?? order.checkinMode ?? 'QR_STAFF';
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
                                      <span className="block text-[10.5px] font-medium text-[#526674]">Thu thêm tại quầy</span>
                                      <span className="text-sm font-bold tabular-nums text-[#C66312]">
                                        {formatVnd(order.remainingAtVenue)}
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setDetailOrderId(order.orderId)}
                                      className="cursor-pointer rounded-xl border border-[#DCEAE7] bg-white px-3 py-2 text-xs font-semibold text-[#152938] hover:bg-[#F3F8F6]"
                                    >
                                      Chi tiết
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setQrModalOrder(order);
                                        if (usesPin) {
                                          setQrModalTab('PIN_VERIFY');
                                          setQrModalAllowedModes(['PIN_VERIFY']);
                                          setQrModalQuery('');
                                        } else {
                                          setQrModalTab('SCANNER');
                                          setQrModalAllowedModes(['SCANNER']);
                                          setQrModalQuery(order.qrToken || order.qrCode);
                                        }
                                        setQrModalOpen(true);
                                      }}
                                      className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-[#16422C] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#23563C]"
                                    >
                                      {usesPin ? <KeyRound className="h-3.5 w-3.5" /> : <QrCode className="h-3.5 w-3.5" />}
                                      {usesPin ? 'Nhập PIN mở sân' : 'Quét QR nhận sân'}
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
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
                                  ? 'Chế độ Mã PIN 6 số'
                                  : qrOnlyDesk
                                    ? 'Chế độ Quét QR 1 lần'
                                    : 'Tự thích ứng theo cụm sân'}
                              </span>
                            </div>
                            <h3 className="mt-1 text-base sm:text-lg font-bold text-[#152938]">
                              {pinOnlyDesk
                                ? `Lịch sử Xác nhận Mã PIN tại quầy (${effectiveHistory.length})`
                                : qrOnlyDesk
                                  ? `Lịch sử Quét mã QR nhận sân (${effectiveHistory.length})`
                                  : `Lịch sử Quét QR & Xác nhận Mã PIN (${effectiveHistory.length})`}
                            </h3>
                            <p className="text-xs text-[#526674]">
                              {pinOnlyDesk
                                ? 'Hiển thị nhật ký các lượt nhân viên đã xác nhận Mã PIN 6 số mở sân theo cấu hình của chủ sân.'
                                : qrOnlyDesk
                                  ? 'Hiển thị nhật ký các vé QR chống giả đã quét thành công kèm mã phiên JTI và nhân viên soát.'
                                  : 'Ghi nhận thời điểm xác thực, người soát tại quầy và phương thức tương ứng cài đặt của từng cụm sân.'}
                            </p>
                          </div>

                          {!pinOnlyDesk && !qrOnlyDesk && (
                            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Lọc lịch sử theo phương thức">
                              {[
                                { id: 'ALL' as const, label: `Tất cả (${scopedHistory.length})` },
                                { id: 'QR_SCAN' as const, label: `Quét QR (${qrHistoryCount})` },
                                { id: 'PIN_COUNTER' as const, label: `Mã PIN (${pinHistoryCount})` },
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
                            Đang tải lịch sử soát vé từ hệ thống…
                          </p>
                        ) : effectiveHistory.length === 0 ? (
                          <div className="px-6 py-10 text-center space-y-1.5">
                            <p className="text-sm font-semibold text-[#15382A]">
                              {pinOnlyDesk
                                ? 'Chưa có lượt xác nhận Mã PIN nào được ghi nhận.'
                                : qrOnlyDesk
                                  ? 'Chưa có lượt quét mã QR nào được ghi nhận.'
                                  : 'Chưa có lịch sử quét mã QR hoặc xác nhận Mã PIN.'}
                            </p>
                            <p className="text-xs text-[#526674]">
                              Mỗi lượt quét QR hoặc nhập PIN thành công ở quầy sẽ được lưu vết tự động tại đây.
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
                                            {item.method === 'MANUAL' ? 'Xác nhận thủ công' : 'Xác nhận Mã PIN 6 số'}
                                          </>
                                        ) : (
                                          <>
                                            <QrCode className="h-3 w-3" />
                                            Quét QR hợp lệ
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
                                        Lúc {formatCheckinClock(item.scannedAt)}
                                      </p>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => setDetailOrderId(item.orderId)}
                                      className="cursor-pointer rounded-xl border border-[#DCEAE7] bg-white px-3 py-1.5 text-xs font-semibold text-[#152938] hover:bg-[#F3F8F6]"
                                    >
                                      Xem đơn
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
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
                        label: 'Tổng đơn cụm sân',
                        value: orderStatusCounts.ALL,
                        tone: 'bg-white border-neutral-200 text-[#0F172A]',
                        target: 'ALL' as const,
                      },
                      {
                        label: 'Chờ quét QR nhận sân',
                        value: orderStatusCounts.CONFIRMED,
                        tone: 'bg-[#F4F8F4] border-[#16422C]/30 text-[#16422C]',
                        target: 'CONFIRMED' as const,
                      },
                      {
                        label: 'Đã nhận sân (Hoàn tất)',
                        value: orderStatusCounts.COMPLETED,
                        tone: 'bg-white border-emerald-200 text-emerald-800',
                        target: 'COMPLETED' as const,
                      },
                      {
                        label: 'Khách bỏ lịch (>15p)',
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
                            Khu vực Danh sách Đơn riêng biệt
                          </span>
                          <h3 className="mt-1 text-lg sm:text-xl font-bold text-[#152938]">
                            Danh sách Đơn Đặt Sân &amp; Điều phối Ca ({filteredOrders.length}/{providerOrders.length})
                          </h3>
                          <p className="text-xs text-neutral-500">
                            Tìm nhanh theo tên khách, SĐT, email, mã đơn hoặc lọc theo cụm sân và ngày chơi.
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5">
                        {[
                          { id: 'ALL', label: `Đơn gần đây (${orderStatusCounts.ALL})` },
                          { id: 'HELD', label: `Chờ thanh toán (${orderStatusCounts.HELD})` },
                          { id: 'CANCELLED', label: `Đã hủy (${orderStatusCounts.CANCELLED})` },
                          { id: 'CONFIRMED', label: `Chờ nhận sân (${orderStatusCounts.CONFIRMED})` },
                          { id: 'COMPLETED', label: `Đã nhận sân (${orderStatusCounts.COMPLETED})` },
                          { id: 'NO_SHOW', label: `Bỏ lịch (${orderStatusCounts.NO_SHOW})` },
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
                            value={orderSearchQuery}
                            onChange={(e) => setOrderSearchQuery(e.target.value)}
                            placeholder="Tìm tên khách, 4 số SĐT, mã đơn (#AP-...) hoặc mã vé..."
                            className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2 text-xs text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
                          />
                        </div>

                        <div className="md:col-span-4">
                          <PillSelect
                            variant="soft"
                            ariaLabel="Lọc đơn theo cụm sân"
                            value={orderCourtFilter}
                            onChange={setOrderCourtFilter}
                            options={[
                              { value: 'ALL', label: `Tất cả cụm sân (${myListings.length})` },
                              ...myListings.map((l) => ({ value: l.groupId, label: l.groupName })),
                            ]}
                          />
                        </div>

                        <div className="md:col-span-3 flex items-center gap-1 rounded-xl border border-neutral-200 bg-[#F8FAFC] p-1">
                          {[
                            { id: 'ALL', label: 'Tất cả' },
                            { id: 'TODAY', label: 'Hôm nay' },
                            { id: 'WEEK', label: '7 ngày' },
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
                        const orderListingMode =
                          matchedListing?.checkinMode ?? order.checkinMode ?? 'QR_STAFF';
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
                            : 'Đã bảo mật';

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
                                        ? usesPinCounter
                                          ? 'Chờ đối chiếu PIN'
                                          : 'Chờ quét QR'
                                        : order.status === 'COMPLETED'
                                          ? 'Đã nhận sân'
                                          : order.status === 'HELD'
                                            ? 'Chờ thanh toán'
                                            : order.status === 'CANCELLED'
                                              ? 'Đã hủy'
                                              : 'Bỏ lịch'}
                                    </span>
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold ${
                                        usesPinCounter
                                          ? 'bg-[#E6F1F8] text-[#0E4F7E]'
                                          : 'bg-[#F4F8F4] text-[#16422C]'
                                      }`}
                                    >
                                      {usesPinCounter ? (
                                        <>
                                          <KeyRound className="h-3 w-3" /> PIN 6 số
                                        </>
                                      ) : (
                                        <>
                                          <QrCode className="h-3 w-3" /> Quét QR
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
                                        ? `${courtServiceCount} dịch vụ sân sẵn có`
                                        : 'Không kèm dịch vụ'}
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
                                    Tiền sân còn lại{' '}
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
                                    Đã thu online{' '}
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
                                    Chi tiết
                                    <ChevronRight className="h-3.5 w-3.5 text-neutral-400" />
                                  </button>

                                  {order.status === 'CONFIRMED' && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setQrModalOrder(order);
                                        if (usesPinCounter) {
                                          setQrModalTab('PIN_VERIFY');
                                          setQrModalAllowedModes(['PIN_VERIFY']);
                                          setQrModalQuery('');
                                        } else {
                                          setQrModalTab('SCANNER');
                                          setQrModalAllowedModes(['SCANNER']);
                                          setQrModalQuery(order.qrToken || order.qrCode);
                                        }
                                        setQrModalOpen(true);
                                      }}
                                      className="inline-flex items-center gap-1.5 rounded-full bg-[#16422C] px-3.5 py-1.5 text-xs font-bold text-white transition hover:bg-[#0F172A] cursor-pointer"
                                    >
                                      {usesPinCounter ? (
                                        <>
                                          <KeyRound className="h-3.5 w-3.5" /> Nhập PIN
                                        </>
                                      ) : (
                                        <>
                                          <QrCode className="h-3.5 w-3.5" /> Quét QR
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

                      {filteredOrders.length === 0 && (
                        <div className="p-8 text-center text-xs text-neutral-500">
                          Không tìm thấy đơn đặt sân nào khớp với từ khóa hoặc bộ lọc hiện tại. Hãy xóa bộ lọc để xem lại toàn bộ danh sách.
                        </div>
                      )}
                    </div>

                    {totalOrderPages > 1 && (
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 bg-[#F8FAFC] px-5 py-3.5 text-xs">
                        <span className="text-neutral-500 tabular-nums">
                          Hiển thị{' '}
                          <strong className="text-[#0F172A]">
                            {(safeOrderPage - 1) * ORDERS_PAGE_SIZE + 1}–
                            {Math.min(safeOrderPage * ORDERS_PAGE_SIZE, filteredOrders.length)}
                          </strong>{' '}
                          trong <strong className="text-[#0F172A]">{filteredOrders.length}</strong> đơn
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={safeOrderPage <= 1}
                            onClick={() => setOrderPage((p) => Math.max(1, p - 1))}
                            className="rounded-full border border-neutral-200 bg-white px-3 py-1 font-semibold text-[#0F172A] disabled:opacity-40 hover:bg-neutral-50 cursor-pointer"
                          >
                            ← Trước
                          </button>
                          <span className="px-2 font-bold text-[#16422C] tabular-nums">
                            Trang {safeOrderPage} / {totalOrderPages}
                          </span>
                          <button
                            type="button"
                            disabled={safeOrderPage >= totalOrderPages}
                            onClick={() => setOrderPage((p) => Math.min(totalOrderPages, p + 1))}
                            className="rounded-full border border-neutral-200 bg-white px-3 py-1 font-semibold text-[#0F172A] disabled:opacity-40 hover:bg-neutral-50 cursor-pointer"
                          >
                            Sau →
                          </button>
                        </div>
                      </div>
                    )}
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
                    onStartCheckIn={(order, mode) => {
                      setQrModalOrder(order);
                      if (mode === 'PIN_COUNTER' || mode === 'MANUAL') {
                        setQrModalTab('PIN_VERIFY');
                        setQrModalAllowedModes(['PIN_VERIFY']);
                        setQrModalQuery('');
                      } else {
                        setQrModalTab('SCANNER');
                        setQrModalAllowedModes(['SCANNER']);
                        setQrModalQuery(order.qrToken || order.qrCode);
                      }
                      setQrModalOpen(true);
                    }}
                    onCompleteActiveOrder={(orderId) => {
                      flashToast(`✓ Đã mở chi tiết hoàn tất thanh toán tại sân cho đơn ${orderId}.`);
                      setDetailOrderId(orderId);
                    }}
                  />}
                </motion.div>
              )}

              {/* ===================================================================== */}
              {/* TAB 1D: WEEKLY TIMETABLE VIEW (THỜI KHÓA BIỂU THEO TUẦN)               */}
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
                      onInspectCourt={(court) => setInspectedCourtId(court.id)}
                      onRefresh={() => setCourtRefresh(revision => revision + 1)}
                      onOpenVenue={isStaffOnly && onOpenPublicShop ? () => onOpenPublicShop(activeProvider.providerId) : undefined}
                      onEditMasterFloor={canEditFloor ? () => setMasterEditorTenant(tenantId) : undefined}
                      onEditFloor={canEditFloor ? (groupId, groupName) => setFloorEditor({ groupId, groupName }) : undefined}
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
                      Setting Cụm Sân, Sân Vật Lý &amp; Mô Hình ({myListings.length} cụm)
                    </span>
                    <span className="text-xs font-medium text-neutral-500">
                      Tùy chỉnh số sân, mã sân và mặt bằng riêng từng cơ sở
                    </span>
                  </summary>
                  <div className="mt-3 rounded-[26px] border border-neutral-200/90 bg-white p-5 sm:p-6 shadow-xs space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-bold uppercase tracking-wider text-[#16422C]">
                            Setting Cụm Sân &amp; Sân Vật Lý
                          </span>
                          <span className="rounded-full bg-[#F4F8F4] px-2.5 py-0.5 text-[11px] font-semibold text-[#16422C] tabular-nums">
                            {myListings.filter((l) => l.published !== false).length}/{myListings.length} đang mở
                          </span>
                        </div>
                        <h3 className="mt-0.5 text-xl font-bold text-[#0F172A]">
                          Tùy chỉnh số sân vật lý, mô hình mặt bằng, giá &amp; ảnh
                        </h3>
                        <p className="mt-0.5 text-xs text-neutral-500">
                          Mỗi cơ sở có quy mô sân khác nhau (không cố định mẫu). Thêm/đổi tên sân vật lý hoặc vẽ lại sơ đồ mặt bằng cho từng cụm bên dưới.
                        </p>
                      </div>

                      {!isStaffOnly && (
                        <ActionButton
                          variant="forest"
                          size="sm"
                          onClick={() => setShowCreateCourtForm(true)}
                        >
                          <Plus className="mr-1.5 h-3.5 w-3.5" />
                          Thêm cụm sân mới
                        </ActionButton>
                      )}
                    </div>

                    {/* Filter Tabs + Search Input */}
                    <div className="flex flex-col gap-3 border-t border-neutral-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {[
                          {
                            id: 'ALL' as const,
                            label: `Tất cả (${myListings.length})`,
                          },
                          {
                            id: 'PUBLISHED' as const,
                            label: `Đang mở (${myListings.filter((l) => l.published !== false).length})`,
                          },
                          {
                            id: 'PAUSED' as const,
                            label: `Tạm ngưng (${myListings.filter((l) => l.published === false).length})`,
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
                          placeholder="Tìm tên sân, bộ môn..."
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
                          Không tìm thấy cụm sân nào phù hợp bộ lọc hiện tại.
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
                            Hiển thị lại tất cả cụm sân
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
                                  {court.sportName} • {court.slotMinutes}p/ca
                                </span>
                                {!isStaffOnly && onUploadCourtPhoto && (
                                  <label className="absolute bottom-3 right-3 inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-[11px] font-bold text-[#0F172A] shadow-sm hover:bg-[#E7F7D4]">
                                    <Camera className="h-3 w-3" />
                                    Đổi ảnh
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
                                          `Ảnh thực tế ${court.groupName}`,
                                          true
                                        );
                                        flashToast(`✓ Đã cập nhật ảnh mới cho "${court.groupName}"!`);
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
                                        {isPublished ? 'Đang mở đặt lịch' : 'Đang tạm ngưng'}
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
                                        <LayoutGrid aria-hidden="true" size={14} /> Xem trên sơ đồ
                                      </a>
                                    )}
                                  </div>

                                  {!isStaffOnly && (
                                    <div className="flex flex-wrap items-center gap-2">
                                      {canEditFloor && (
                                        <button type="button" onClick={() => setFloorEditor({ groupId: court.groupId, groupName: court.groupName })}
                                          className="inline-flex items-center gap-1.5 rounded-full border border-[#BFD5C7] bg-[#EAF4EC] px-3 py-1.5 text-xs font-semibold text-[#16422C] hover:bg-[#DDEFE2]">
                                          <PencilRuler aria-hidden="true" size={14} /> Bố trí sân
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => {
                                          onToggleListingPublished(court.groupId);
                                          flashToast(
                                            isPublished
                                              ? `Đã tạm ngưng nhận khách cho "${court.groupName}".`
                                              : `✓ Đã mở nhận lịch trở lại cho "${court.groupName}"!`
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
                                            Tạm ngưng
                                          </>
                                        ) : (
                                          <>
                                            <PlayCircle className="h-3.5 w-3.5" />
                                            Mở lại
                                          </>
                                        )}
                                      </button>

                                      {onPreviewCourt && isPublished && (
                                        <button
                                          type="button"
                                          onClick={() => onPreviewCourt(court)}
                                          className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-[#F8FAFC] px-3 py-1.5 text-xs font-semibold text-[#0F172A] hover:bg-neutral-100"
                                        >
                                          Xem trên sàn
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
                                      Giá thuê tiêu chuẩn
                                    </div>
                                    <div className="mt-0.5 font-bold text-[#16422C] tabular-nums text-sm">
                                      {formatVnd(court.basePrice)}/ca
                                    </div>
                                    <div className="text-[10.5px] text-neutral-500 tabular-nums">
                                      Biên độ: {formatVnd(court.minPrice)} – {formatVnd(court.maxPrice)}
                                    </div>
                                  </div>

                                  <div className="rounded-2xl border border-neutral-200/75 bg-[#F8FAFC] px-3.5 py-2.5">
                                    <div className="text-[11px] font-medium text-neutral-500">
                                      Quy mô &amp; Tiền cọc
                                    </div>
                                    <div className="mt-0.5 font-bold text-[#0F172A] tabular-nums text-sm">
                                      {courtCapacity} sân con • Cọc {court.depositPercent}%
                                    </div>
                                    <div className="text-[10.5px] text-neutral-500">
                                      {court.slotMinutes}p/ca · Thuê tối đa {court.maxDurationHours ?? 5}h ·{' '}
                                      {court.allowNextMonthBooking
                                        ? `Đặt sang tháng sau (${court.maxAdvanceDays ?? 45} ngày)`
                                        : `Đặt trước ${court.maxAdvanceDays ?? 3} ngày`}
                                    </div>
                                  </div>

                                  <div className="rounded-2xl border border-neutral-200/75 bg-[#F8FAFC] px-3.5 py-2.5 flex flex-col justify-between">
                                    <div className="text-[11px] font-medium text-neutral-500">
                                      Cách kiểm tra vé tại quầy
                                    </div>
                                    <button
                                      type="button"
                                      disabled={isStaffOnly}
                                      onClick={() => {
                                        const nextMode: CheckinVerificationMode = isPinMode
                                          ? 'QR_STAFF'
                                          : 'PIN_COUNTER';
                                        onUpdateListingPricing(court.groupId, {
                                          basePrice: court.basePrice,
                                          minPrice: court.minPrice,
                                          maxPrice: court.maxPrice,
                                          depositPercent: court.depositPercent,
                                          checkinMode: nextMode,
                                        });
                                        flashToast(
                                          nextMode === 'PIN_COUNTER'
                                            ? `Đã đổi "${court.groupName}" sang kiểm tra bằng Mã PIN 6 số.`
                                            : `Đã đổi "${court.groupName}" sang quét mã QR tại quầy.`
                                        );
                                      }}
                                      title={isStaffOnly ? undefined : 'Bấm để đổi hình thức kiểm tra vé'}
                                      className={`mt-1 inline-flex w-fit items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                                        isPinMode
                                          ? 'border-[#0E4F7E]/30 bg-[#E6F1F8] text-[#0E4F7E]'
                                          : 'border-[#16422C]/25 bg-[#E7F7D4]/70 text-[#16422C]'
                                      } ${isStaffOnly ? 'cursor-default' : 'cursor-pointer hover:opacity-85'}`}
                                    >
                                      {isPinMode ? (
                                        <>
                                          <KeyRound className="h-3 w-3" />
                                          Mã PIN 6 số
                                        </>
                                      ) : (
                                        <>
                                          <QrCode className="h-3 w-3" />
                                          Quét mã QR
                                        </>
                                      )}
                                      {!isStaffOnly && (
                                        <span className="text-[10px] opacity-65">(Đổi)</span>
                                      )}
                                    </button>
                                  </div>
                                </div>

                                <div className="space-y-2 rounded-2xl border border-neutral-200 bg-white p-3.5 text-xs">
                                  <strong>Ca sân sắp tới</strong>
                                  {court.upcomingSlots.slice(0, 3).map((slot) => (
                                    <div key={slot.slotStart} className="flex justify-between gap-2">
                                      <span>{formatSlotWindow(slot.slotStart, slot.slotEnd)}</span>
                                      <span>{slot.availableCourts}/{slot.totalCapacity} sân trống</span>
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
                                          flashToast(error instanceof Error ? error.message : 'Không tạo được ca.');
                                        }
                                      }}>
                                      <label className="grid gap-1">
                                        Giờ bắt đầu ca (Việt Nam)
                                        <input name="start" type="datetime-local" required
                                          className="rounded-lg border border-neutral-300 px-2 py-1" />
                                      </label>
                                      <ActionButton type="submit" variant="outline" size="sm">Tạo ca</ActionButton>
                                    </form>
                                  )}
                                </div>

                                {/* Layer 4: Clean Footer Actions */}
                                {!isStaffOnly && (
                                  <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-neutral-100 pt-3 text-xs">
                                    <div className="flex flex-wrap items-center gap-2">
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
                                          ? 'Đóng Setting Sân'
                                          : `Setting Sân Vật Lý (${courtCapacity} sân)`}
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
                                        {isEditingPrice ? 'Đóng chỉnh giá & bài viết' : 'Sửa giá, lịch & Bài viết sân'}
                                      </button>
                                    </div>

                                    <button
                                      type="button"
                                      onClick={() => {
                                        setFocusedServiceGroupId(court.groupId);
                                        setActiveTab('ADDON_PRODUCTS');
                                      }}
                                      className="inline-flex items-center gap-1.5 rounded-full border border-[#16422C]/25 bg-[#F4F8F4] px-3.5 py-1.5 font-semibold text-[#16422C] hover:bg-[#E7F7D4]"
                                    >
                                      <Sparkles className="h-3.5 w-3.5" />
                                      Nước &amp; Dịch vụ ({activeAddonCount} món) →
                                    </button>
                                  </div>
                                )}

                                {/* Dedicated Lessor Unit & Model Setting Workspace */}
                                {isManagingUnits && !isStaffOnly && (
                                  <div className="space-y-4 rounded-2xl border border-[#BFD5C7] bg-[#F8FBF9] p-4 text-xs">
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E0ECE4] pb-3">
                                      <div>
                                        <h5 className="text-sm font-bold text-[#16422C]">
                                          Setting Sân Vật Lý &amp; Mô Hình ({loadedUnits?.length ?? courtCapacity} sân)
                                        </h5>
                                        <p className="text-[11px] text-[#4C6458]">
                                          Thêm/bớt sân con, đổi mã sân (SAN_01, VIP_01…), bật bảo trì từng sân và tùy chỉnh sơ đồ mặt bằng cho đúng thực tế cơ sở.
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
                                          Chỉnh Mô Hình &amp; Kích thước
                                        </button>
                                      )}
                                    </div>

                                    {loadingUnitsGroupId === court.groupId && !loadedUnits ? (
                                      <p className="py-3 text-[#537064]">Đang tải danh sách sân vật lý…</p>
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
                                                        title="Lưu mã sân mới"
                                                        onClick={() =>
                                                          handleUpdateUnit(
                                                            court.groupId,
                                                            unit,
                                                            { unitNumber: draftName.trim() },
                                                            `✓ Đã đổi mã sân thành ${draftName.trim().toUpperCase()}.`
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
                                                    {isMaintenance ? 'Bảo trì' : 'Hoạt động'}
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
                                                          ? `✓ Sân ${unit.unitNumber} đã mở hoạt động trở lại.`
                                                          : `Đã chuyển sân ${unit.unitNumber} sang trạng thái Bảo trì.`
                                                      )
                                                    }
                                                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                                                      isMaintenance
                                                        ? 'border-[#16422C]/30 bg-[#E7F7D4] text-[#16422C]'
                                                        : 'border-neutral-200 bg-white text-neutral-700 hover:border-amber-400 hover:text-amber-800'
                                                    }`}
                                                  >
                                                    <Wrench className="h-3 w-3" />
                                                    {isMaintenance ? 'Mở lại sân' : 'Tạm bảo trì'}
                                                  </button>

                                                  <button
                                                    type="button"
                                                    disabled={busy || (loadedUnits?.length ?? 0) <= 1}
                                                    title={
                                                      (loadedUnits?.length ?? 0) <= 1
                                                        ? 'Mỗi cụm cần giữ ít nhất 1 sân vật lý'
                                                        : 'Ngưng sử dụng sân này'
                                                    }
                                                    onClick={() =>
                                                      handleUpdateUnit(
                                                        court.groupId,
                                                        unit,
                                                        { status: 'RETIRED' },
                                                        `Đã gỡ sân ${unit.unitNumber} khỏi danh sách hoạt động.`
                                                      )
                                                    }
                                                    className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2 py-1 text-[11px] font-semibold text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                                                  >
                                                    <Trash2 className="h-3 w-3" />
                                                    Gỡ sân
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
                                              + Thêm nhanh nhiều sân (tự đánh số tiếp theo)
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
                                                aria-label="Số sân thêm mới"
                                              />
                                              <input
                                                type="text"
                                                maxLength={12}
                                                value={unitAddPrefix}
                                                onChange={(e) => setUnitAddPrefix(e.target.value)}
                                                placeholder="Tiền tố (SAN_)"
                                                className="w-28 rounded-lg border border-neutral-300 bg-[#F8FAFC] px-2.5 py-1.5 font-semibold uppercase"
                                              />
                                              <button
                                                type="button"
                                                disabled={unitBusyId === `add:${court.groupId}`}
                                                onClick={() => handleAddUnitsToGroup(court.groupId, court.groupName, 'COUNT')}
                                                className="inline-flex items-center gap-1 rounded-lg bg-[#16422C] px-3 py-1.5 font-bold text-white hover:bg-[#0F172A] disabled:opacity-50"
                                              >
                                                <Plus className="h-3.5 w-3.5" />
                                                Thêm sân
                                              </button>
                                            </div>
                                          </div>

                                          <div className="space-y-2">
                                            <div className="font-bold text-[#0F172A]">
                                              Hoặc nhập mã sân tùy chỉnh (cách nhau dấu phẩy)
                                            </div>
                                            <div className="flex flex-wrap items-center gap-2">
                                              <input
                                                type="text"
                                                value={unitCustomCodes}
                                                onChange={(e) => setUnitCustomCodes(e.target.value)}
                                                placeholder="VD: VIP_01, VIP_02, SAN_THAM_09"
                                                className="min-w-0 flex-1 rounded-lg border border-neutral-300 bg-[#F8FAFC] px-2.5 py-1.5 font-semibold"
                                              />
                                              <button
                                                type="button"
                                                disabled={unitBusyId === `add:${court.groupId}`}
                                                onClick={() => handleAddUnitsToGroup(court.groupId, court.groupName, 'CUSTOM')}
                                                className="inline-flex items-center gap-1 rounded-lg border border-[#16422C] bg-[#F4F8F4] px-3 py-1.5 font-bold text-[#16422C] hover:bg-[#E7F7D4] disabled:opacity-50"
                                              >
                                                <Plus className="h-3.5 w-3.5" />
                                                Thêm theo mã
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
                                          Giá thấp nhất (₫)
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
                                          Giá tiêu chuẩn (₫)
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
                                          Giá giờ vàng (₫)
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
                                          Cọc (%)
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
                                          Phạm vi mở đặt lịch trước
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
                                          <option value="3">3 ngày tới (Nay / Mai / Kia)</option>
                                          <option value="7">7 ngày tới</option>
                                          <option value="14">14 ngày tới</option>
                                          <option value="NEXT_MONTH">Mở đặt sang tháng sau (45 ngày)</option>
                                        </select>
                                      </div>
                                      <div>
                                        <label className="mb-1 block font-semibold text-[#16422C]">
                                          Thời lượng thuê liên tiếp tối đa
                                        </label>
                                        <select
                                          value={String(editMaxDurationHours)}
                                          onChange={(e) => setEditMaxDurationHours(Number(e.target.value) || 5)}
                                          className="w-full rounded-xl border border-neutral-300 bg-white px-2.5 py-2 font-semibold text-[#0F172A]"
                                        >
                                          <option value="3">Tối đa 3 giờ / lượt</option>
                                          <option value="4">Tối đa 4 giờ / lượt</option>
                                          <option value="5">Tối đa 5 giờ / lượt</option>
                                        </select>
                                      </div>
                                      <div>
                                        <label className="mb-1 block font-semibold text-[#16422C]">
                                          Thu phần còn lại sau cọc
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
                                          <option value="AT_VENUE">Trả tại sân hoặc Online</option>
                                          <option value="ONLINE_REQUIRED">Bắt buộc trả Online trước check-in</option>
                                          <option value="DIRECT_OPTIONAL">Cho phép khách xác nhận trả tại sân, không cọc</option>
                                          <option value="FULL_PREPAY">Bắt buộc trả đủ 100% khi đặt</option>
                                        </select>
                                      </div>
                                    </div>

                                    <div className="border-t border-[#16422C]/15 pt-3 space-y-2.5">
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="font-bold text-[#16422C]">
                                          Bài viết mô tả, Thông số kỹ thuật &amp; Tiện ích đi kèm
                                        </span>
                                        <span className="text-[10.5px] text-neutral-500">
                                          Hiển thị trực tiếp trên trang chi tiết sân cho khách xem
                                        </span>
                                      </div>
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
                                          flashToast(`✓ Đã lưu giá, bài viết & thông số kỹ thuật cho "${court.groupName}"!`);
                                        }}
                                        className="cursor-pointer rounded-xl bg-[#16422C] px-5 py-2.5 font-bold text-white hover:bg-[#0F172A]"
                                      >
                                        Lưu cấu hình &amp; bài viết sân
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
                        Chiến lược Doanh thu &amp; Lấp đầy Ca trống
                      </span>
                      <h3 className="mt-0.5 text-xl font-bold text-[#0F172A]">
                        Cấu hình Định giá Động Tự động theo Khung Giờ &amp; Mật độ Đặt Sân
                      </h3>
                      <p className="mt-1 text-xs text-neutral-500">
                        Áp dụng nhanh chiến lược giá cho từng cụm sân hoặc mở trình mô phỏng Monte Carlo 1.000 kịch bản.
                      </p>
                    </div>

                    {onNavigate && (
                      <ActionButton
                        variant="forest"
                        size="sm"
                        arrow="right"
                        onClick={() => onNavigate('pricing')}
                      >
                        Mở Mô phỏng Doanh thu Chi tiết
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
                              {court.sportName} • Cọc giữ chỗ {court.depositPercent}%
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
                                flashToast(`✓ Đã kích hoạt gói Kích cầu Ca Sáng (Sàn ${formatVnd(minP)})!`);
                              }}
                              className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-[#F8FAFC] px-3 py-1.5 font-semibold text-neutral-700 hover:border-[#16422C]"
                            >
                              <Sun className="h-3.5 w-3.5 text-amber-500" />
                              Kích cầu Ca Sáng (-35% sàn)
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
                                  `✓ Đã áp dụng tối ưu Giờ Vàng 18h–21h (Trần ${formatVnd(maxP)}, cọc ≥40%)!`
                                );
                              }}
                              className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F8F4] border border-[#16422C]/25 px-3 py-1.5 font-semibold text-[#16422C] hover:bg-[#E7F7D4]"
                            >
                              <Zap className="h-3.5 w-3.5" />
                              Tối ưu Biên Giờ Vàng (+45% trần)
                            </button>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                          <div className="rounded-2xl bg-[#F8FAFC] p-4 border border-neutral-200/70">
                            <span className="text-neutral-500">Ca Thấp Điểm (06:00 – 11:00)</span>
                            <div className="mt-1 tabular-nums text-lg font-bold text-[#0E4F7E]">
                              {formatVnd(court.minPrice)}
                            </div>
                            <span className="text-[11px] text-neutral-500">
                              Thu hút CLB sinh viên &amp; người tập buổi sáng
                            </span>
                          </div>
                          <div className="rounded-2xl bg-[#F8FAFC] p-4 border border-neutral-200/70">
                            <span className="text-neutral-500">Ca Tiêu Chuẩn (14:00 – 17:00)</span>
                            <div className="mt-1 tabular-nums text-lg font-bold text-[#0F172A]">
                              {formatVnd(court.basePrice)}
                            </div>
                            <span className="text-[11px] text-neutral-500">
                              Hệ số cơ sở 1.00x khi lấp đầy &lt; 60%
                            </span>
                          </div>
                          <div className="rounded-2xl bg-[#F4F8F4] p-4 border border-[#16422C]/25">
                            <span className="text-[#16422C] font-semibold">
                              Ca Giờ Vàng Cao Điểm (18:00 – 21:30)
                            </span>
                            <div className="mt-1 tabular-nums text-lg font-bold text-[#16422C]">
                              {formatVnd(court.maxPrice)}
                            </div>
                            <span className="text-[11px] text-neutral-600">
                              Tự động khóa trần bảo vệ khách đặt sớm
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
                      flashToast('✓ Đã cập nhật Hồ sơ Gian hàng Công khai của Chủ sân!');
                    }}
                    className="xl:col-span-6 rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-4 h-fit"
                  >
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#16422C]">
                        Thương hiệu Đối tác Cho thuê
                      </span>
                      <h3 className="mt-0.5 text-lg font-bold text-[#0F172A]">
                        Cấu hình Hồ sơ Gian hàng Công khai
                      </h3>
                      <p className="text-xs text-neutral-500">
                        Hiển thị trực tiếp trên trang hồ sơ công khai khi khách bấm xem thông tin cơ sở.
                      </p>
                    </div>

                    <div className="space-y-3.5 text-xs">
                      <div>
                        <label className="mb-1 block font-semibold text-neutral-700">
                          Khẩu hiệu giới thiệu cơ sở (Slogan)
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
                          Nhãn Ưu đãi / Voucher hiển thị trên Gian hàng
                        </label>
                        <input
                          type="text"
                          value={voucherDraft}
                          onChange={(e) => setVoucherDraft(e.target.value)}
                          placeholder="VD: Giảm 15% ca sáng < 11h + Tặng trà đá..."
                          className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-[#0F172A]"
                        />
                      </div>

                      <div>
                        <label className="mb-1 block font-semibold text-neutral-700">
                          Cam kết tốc độ phản hồi Chat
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
                          Xem trang Gian hàng
                        </ActionButton>
                      )}
                      <ActionButton type="submit" variant="forest" size="sm">
                        Lưu Hồ sơ Gian hàng
                      </ActionButton>
                    </div>
                  </form>

                  {/* Venue Staff Provisioning */}
                  <div className="xl:col-span-6 rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-4">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#0E4F7E]">
                        Phân quyền Nhân sự Trực Sân (STAFF)
                      </span>
                      <h3 className="mt-0.5 text-lg font-bold text-[#0F172A]">
                        Cấp Tài khoản Nhân viên Quét QR &amp; Trực Quầy
                      </h3>
                      <p className="text-xs text-neutral-500">
                        Nhân viên chỉ được quét vé QR 1 lần và chat hỗ trợ khách — không được phép sửa giá hay rút tiền.
                      </p>
                    </div>

                    <form onSubmit={handleCreateStaffAccount} className="grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <label className="mb-1 block font-semibold text-neutral-700">
                          Họ và tên nhân viên *
                        </label>
                        <input
                          type="text"
                          required
                          value={staffName}
                          onChange={(e) => setStaffName(e.target.value)}
                          placeholder="VD: Phạm Văn Hùng"
                          className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2 text-[#0F172A]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-neutral-700">
                          Email nhân viên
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
                          Tên đăng nhập cấp mới *
                        </label>
                        <input
                          type="text"
                          required
                          value={staffUsername}
                          onChange={(e) => setStaffUsername(e.target.value)}
                          placeholder="VD: nhanvien.ca2"
                          className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3 py-2 text-[#0F172A]"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block font-semibold text-neutral-700">
                          Mật khẩu đăng nhập *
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
                      <div className="col-span-2">
                        <ActionButton type="submit" variant="ink" size="sm" fullWidth>
                          + Cấp tài khoản Nhân viên trực sân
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
                          <span>{st.status === 'ACTIVE' ? 'Đang hoạt động' : 'Đã khóa'}</span>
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
                  <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div className="rounded-[26px] border border-[#16422C]/25 bg-[#F4F8F4] p-6">
                      <span className="text-xs font-bold text-[#16422C]">
                        Số dư Ký quỹ Khả dụng Chờ Giải ngân
                      </span>
                      <div className="mt-2 tabular-nums text-2xl sm:text-3xl font-bold text-[#16422C]">
                        {formatVnd(escrowWallet?.withdrawableBalance ?? metrics.withdrawableBalance)}
                        {escrowWallet && <small className="block text-xs font-normal">
                          Chờ đối soát {formatVnd(escrowWallet.heldBalance)} · Đã dành cho lệnh chi {formatVnd(escrowWallet.reservedBalance)}
                          {' · '}Nợ phí sân {formatVnd(escrowWallet.commissionDebt)}
                        </small>}
                      </div>
                      <p className="mt-1 text-xs text-neutral-600">
                        {escrowWallet && escrowWallet.commissionDebt > 0 && <button type="button" onClick={async () => {
                          if (!tenantId) return;
                          try { setDebtQr(await marketplaceApi.requestCommissionDebtQr(tenantId)); setDebtError(''); }
                          catch (err) { setDebtError(err instanceof Error ? err.message : 'Không tạo được QR.'); }
                        }}>Tạo VietQR tất toán phí</button>}
                        {debtQr && <span className="block">Thanh toán phí {formatVnd(debtQr.amount)} · {debtQr.reference}
                          <QRCodeSVG value={debtQr.payload} size={160} />
                          {debtQr.sandbox && 'Môi trường thử nghiệm · Không chuyển tiền thật'}
                        </span>}
                        {debtError && <span role="alert">{debtError}</span>}
                        Đã giải ngân: <strong>{formatVnd(escrowWallet?.alreadyDisbursed ?? 0)}</strong> • Khấu trừ HH Sàn:{' '}
                        <strong>-{formatVnd(escrowWallet?.realizedCommissionDeducted ?? metrics.commissionAmt)}</strong>
                      </p>
                      <form onSubmit={handleSubmitPayoutRequest} className="mt-4 space-y-2">
                        <div className="flex gap-2">
                          <input
                            type="number"
                            min={1000}
                            max={escrowWallet?.withdrawableBalance ?? metrics.withdrawableBalance}
                            value={payoutReqAmount}
                            onChange={(e) => setPayoutReqAmount(e.target.value)}
                            placeholder="Số tiền rút (VND)"
                            className="w-full rounded-xl border border-[#16422C]/25 bg-white px-3 py-2 text-xs font-bold text-[#0F172A]"
                          />
                        </div>
                        <input
                          type="text"
                          value={payoutReqNote}
                          onChange={(e) => setPayoutReqNote(e.target.value)}
                          placeholder="Ghi chú gửi Kế toán Sàn (tùy chọn)..."
                          className="w-full rounded-xl border border-[#16422C]/20 bg-white px-3 py-1.5 text-xs text-[#0F172A]"
                        />
                        <button
                          type="submit"
                          disabled={
                            payoutReqSubmitting ||
                            (escrowWallet?.withdrawableBalance ?? metrics.withdrawableBalance) <= 0
                          }
                          className="w-full rounded-full bg-[#16422C] py-2.5 text-xs font-bold text-white hover:bg-[#0F172A] transition disabled:opacity-50 cursor-pointer"
                        >
                          {payoutReqSubmitting
                            ? 'Đang gửi sang Kế toán Sàn...'
                            : 'Gửi Yêu cầu Giải ngân sang Kế toán Sàn'}
                        </button>
                      </form>
                    </div>

                    <div className="rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs">
                      <span className="text-xs font-semibold text-neutral-500">
                        Tổng GMV &amp; Dòng tiền Thu hộ Qua Sàn
                      </span>
                      <div className="mt-2 tabular-nums text-2xl font-bold text-[#0F172A]">
                        {formatVnd(escrowWallet?.grossGmv ?? metrics.weeklyGross)}
                      </div>
                      <p className="mt-2 text-xs text-neutral-500 leading-relaxed">
                        Sàn thu hộ Online:{' '}
                        <strong className="text-[#0F172A]">
                          {formatVnd(escrowWallet?.onlineEscrowCollected ?? 0)}
                        </strong>{' '}
                        • Tổng công nợ phải trả cơ sở:{' '}
                        <strong className="text-[#16422C]">
                          {formatVnd(escrowWallet?.grossPartnerPayable ?? 0)}
                        </strong>
                      </p>
                      {(escrowWallet?.pendingRequests?.length ?? 0) > 0 && (
                        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-semibold text-amber-900">
                          Đang có {escrowWallet?.pendingRequests.length} yêu cầu giải ngân chờ Kế toán Sàn lập UNC.
                        </div>
                      )}
                    </div>

                    <div className="rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs">
                      <span className="text-xs font-semibold text-neutral-500">
                        Tài khoản Ngân hàng Thụ hưởng KYC (DB)
                      </span>
                      <div className="mt-2 text-base font-bold text-[#0F172A]">
                        {escrowWallet
                          ? `${escrowWallet.bankCode} • ${escrowWallet.maskedBankAccountNumber}`
                          : 'Đang đồng bộ...'}
                      </div>
                      <p className="mt-1 text-xs text-neutral-600">
                        Chủ TK: {escrowWallet?.bankAccountHolder ?? activeProvider.providerName.toUpperCase()}
                      </p>
                      <p className="mt-0.5 text-[11px] text-neutral-500">
                        MST Pháp nhân: <strong>{escrowWallet?.taxCode ?? '—'}</strong> • HH:{' '}
                        <strong>{escrowWallet?.commissionRatePct ?? activeProvider.commissionRatePct}%</strong>
                      </p>
                      <span className="mt-3 inline-block rounded-full bg-[#E6F1F8] px-3 py-1 text-[11px] font-semibold text-[#0E4F7E]">
                        Đối soát Sổ cái Kép Trực tiếp với Kế toán Sàn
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
                      Lịch sử Chứng từ Giải ngân Ký quỹ từ Kế toán Hệ thống ({escrowWallet?.settlementHistory?.length ?? 0})
                    </h3>

                    {(escrowWallet?.settlementHistory?.length ?? 0) === 0 ? (
                      <div className="rounded-2xl bg-[#F8FAFC] p-5 text-xs text-neutral-500 border border-neutral-200/60">
                        Chưa có đợt giải ngân nào được hạch toán cho cơ sở này. Bạn có thể gửi yêu cầu giải ngân ở ô phía trên.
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
                                {p.periodLabel} • Thụ hưởng: {p.bankCode} {p.bankAccountNumber} ({p.bankAccountHolder})
                              </div>
                            </div>
                            <div className="text-right tabular-nums">
                              <div className="font-bold text-[#16422C] text-sm">
                                +{formatVnd(p.disbursedAmount)}
                              </div>
                              <div className="text-[11px] text-neutral-400">
                                Số dư còn lại sau chi: {formatVnd(p.remainingAfterSnapshot)}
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
            flashToast('Đã lưu sơ đồ sân.');
          }} />
      )}
      <BookingOrderDetailModal
        order={selectedDetailOrder}
        courtListing={selectedDetailCourt}
        isStaffOnly={isStaffOnly}
        onClose={() => setDetailOrderId(null)}
        onStartCheckIn={(order, mode) => {
          setQrModalOrder(order);
          if (mode === 'PIN_COUNTER' || mode === 'MANUAL') {
            setQrModalTab('PIN_VERIFY');
            setQrModalAllowedModes(['PIN_VERIFY']);
            setQrModalQuery('');
          } else {
            setQrModalTab('SCANNER');
            setQrModalAllowedModes(['SCANNER']);
            setQrModalQuery(order.qrToken || order.qrCode);
          }
          setQrModalOpen(true);
        }}
        onMarkNoShow={orderId => void updateOrderStatus(orderId, 'NO_SHOW')}
        onUpdateOrderAddOns={handleUpdateOrderAddOns}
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
        presetCovers={PRESET_COURT_COVERS}
        onCreateListing={onCreateNewListing}
        onCreatedSuccess={(groupName) =>
          flashToast(`✓ Đã tạo & mở bán cụm sân "${groupName}" thành công!`)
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
              ? `✓ Xác thực PIN 6 số thành công! Đã mở sân & giải ngân ký quỹ cho đơn ${orderId}.`
              : `✓ Check-in QR hợp lệ! Đã mở sân & giải ngân ký quỹ cho đơn ${orderId}.`
          );
        }}
      />
    </section>
  );
};

