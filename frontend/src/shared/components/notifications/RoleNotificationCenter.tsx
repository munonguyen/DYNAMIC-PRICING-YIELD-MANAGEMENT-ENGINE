import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CheckCheck,
  CheckCircle2,
  Clock,
  FileCheck2,
  KeyRound,
  MessageSquare,
  QrCode,
  Receipt,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  Sparkles,
  Ticket,
  Wallet,
} from 'lucide-react';
import type {
  AccountNotificationItem,
  AccountTabId,
  AdminAuditLogEntry,
  AdminLedgerEntry,
  AppPageId,
  AuthSession,
  CheckInHistoryItem,
  LessorApplicationRecord,
  LessorBookingOrder,
  MyTicketRecord,
  PublishedListing,
  RoleCode,
  VenueAnnouncement,
} from '@shared/types/marketplace';
import {
  formatSlotWindow,
  formatVnd,
  marketplaceApi,
  type VenueConversationSummary,
} from '@shared/api/marketplaceApi';
import {
  ANNOUNCEMENTS_EN,
  localizeAnnouncement,
} from '@shared/data/announcementsEnData';
import { useDynamicTranslatedLookup } from '@shared/i18n/dynamicTranslator';
import type { AdminHeaderTabId } from '@web/layouts/FairwayHeader';
import type { LessorPortalTabId } from '@web/roles/lessor/components/LessorPartnerPortal';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import {
  emitNotificationsUpdated,
  NOTIFICATIONS_UPDATED_EVENT,
} from '@shared/hooks/useNotificationSocket';

export interface RoleNotificationItem {
  id: string;
  category: string;
  categoryLabel: string;
  priority: 'URGENT' | 'ACTION' | 'INFO' | 'SUCCESS';
  title: string;
  body: string;
  metaLabel: string;
  timestampLabel: string;
  sortTime: number;
  icon: 'QR' | 'PIN' | 'ORDER' | 'WALLET' | 'CHAT' | 'LEDGER' | 'KYC' | 'AUDIT' | 'VENUE' | 'TICKET';
  backendNotificationId?: string;
  backendRead?: boolean;
  actionLabel: string;
  onAction: () => void;
}

interface RoleNotificationCenterProps {
  activeRole: RoleCode;
  session: AuthSession | null;
  publicAnnouncements: VenueAnnouncement[];
  readPublicIds: string[];
  onMarkPublicRead: (id: string) => void;
  onNavigate: (page: AppPageId) => void;
  onSelectLessorTab?: (tab: LessorPortalTabId) => void;
  onSelectAdminTab?: (tab: AdminHeaderTabId) => void;
  onOpenAccountCenter?: (tab?: AccountTabId) => void;
  onOpenChatDrawer?: () => void;
  onBrowseVenueCourts: (venueName: string, sportCode?: string) => void;
}

function formatRelativeLocalized(
  iso: string | null | undefined,
  isEnglish: boolean,
  t: TFunction
): string {
  const fallback = String(t('notifications.center.time.today'));
  if (!iso) return fallback;
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return fallback;
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  if (diffMin < 1) return String(t('notifications.center.time.justNow'));
  if (diffMin < 60) return String(t('notifications.center.time.minsAgo', { n: diffMin }));
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) return String(t('notifications.center.time.hoursAgo', { n: diffHours }));
  return new Intl.DateTimeFormat(isEnglish ? 'en-US' : 'vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts));
}

function metaTagForRole(role: RoleCode): string {
  switch (role) {
    case 'MANAGER':
      return 'Chủ sân';
    case 'STAFF':
      return 'Nhân viên';
    case 'ACCOUNTANT':
      return 'Kế toán';
    case 'ADMIN':
      return 'Super Admin';
    case 'MODERATOR':
      return 'Kiểm duyệt';
    default:
      return 'Tài khoản';
  }
}

function readLocalSet(storageKey: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(storageKey);
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch {
    return new Set();
  }
}

function writeLocalSet(storageKey: string, values: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify([...values]));
  } catch {
    // Ignore storage quota errors
  }
}

const ROLE_META: Record<
  RoleCode,
  {
    badge: string;
    heading: string;
    subtitle: string;
    categories: { id: string; label: string }[];
  }
> = {
  USER: {
    badge: 'Khách đặt sân • Tin nhắn Chat & Thông báo Cá nhân',
    heading: 'Danh sách Thông báo Cá nhân, Tin nhắn & Vé của bạn',
    subtitle:
      'Tổng hợp tin nhắn phản hồi từ các cụm sân, thông báo cá nhân của tài khoản, vé QR / Mã PIN 6 số vào sân, biến động hoàn cọc ký quỹ và thông báo thời tiết.',
    categories: [
      { id: 'ALL', label: 'Tất cả' },
      { id: 'CUSTOMER_CHAT', label: 'Tin nhắn Chat' },
      { id: 'TICKET_BOOKING', label: 'Cá nhân & Vé QR / PIN' },
      { id: 'PAYMENT_ESCROW', label: 'Thanh toán & Hoàn cọc' },
      { id: 'VENUE_OPS', label: 'Thời tiết & Ưu đãi Sân' },
    ],
  },
  MANAGER: {
    badge: 'Người cho thuê • Tin nhắn, Cá nhân & Quản trị Cơ sở',
    heading: 'Trung tâm Thông báo Chủ sân, Tin nhắn & Vận hành',
    subtitle:
      'Tổng hợp tin nhắn khách hàng, thông báo cá nhân của tài khoản, đơn đặt mới, lượt khách quét QR / nhập PIN tại quầy và đối soát doanh thu ký quỹ.',
    categories: [
      { id: 'ALL', label: 'Tất cả' },
      { id: 'CUSTOMER_CHAT', label: 'Tin nhắn Chat' },
      { id: 'PERSONAL_ACCOUNT', label: 'Thông báo Cá nhân' },
      { id: 'ORDERS', label: 'Đơn đặt & Giữ chỗ' },
      { id: 'CHECKIN_OPS', label: 'Soát QR / PIN' },
      { id: 'FINANCE_INVENTORY', label: 'Đối soát & Cụm sân' },
    ],
  },
  STAFF: {
    badge: 'Nhân viên Sân • Tin nhắn, Cá nhân & Quầy Check-in',
    heading: 'Danh sách Thông báo Trực ca, Tin nhắn & Soát vé',
    subtitle:
      'Bao gồm tin nhắn khách hỏi sân, thông báo cá nhân của nhân sự, hàng chờ quét vé QR / đối chiếu Mã PIN 6 số và biên nhận mở sân trong ca.',
    categories: [
      { id: 'ALL', label: 'Tất cả ca trực' },
      { id: 'CUSTOMER_CHAT', label: 'Tin nhắn Chat' },
      { id: 'PERSONAL_ACCOUNT', label: 'Thông báo Cá nhân' },
      { id: 'CHECKIN_QUEUE', label: 'Chờ Soát QR / PIN' },
      { id: 'LIVE_SHIFT', label: 'Ca sân & Lịch sử Mở sân' },
      { id: 'VENUE_OPS', label: 'Lịch bảo trì & Cụm sân' },
    ],
  },
  ACCOUNTANT: {
    badge: 'Kế toán Doanh thu Hệ thống • Chốt kỳ, Thuế GTGT & Quyết toán Đối tác',
    heading: 'Trung tâm Thông báo Doanh thu, Quyết toán & Sổ cái Hệ thống',
    subtitle:
      'Theo dõi biến động doanh thu hoa hồng sàn, công nợ quyết toán chủ sân, yêu cầu xuất hóa đơn đỏ VAT, bút toán sổ cái kép và đối soát cổng thanh toán.',
    categories: [
      { id: 'ALL', label: 'Tất cả nghiệp vụ' },
      { id: 'PERSONAL_ACCOUNT', label: 'Thông báo Cá nhân' },
      { id: 'LEDGER_ESCROW', label: 'Doanh thu, Quyết toán & Sổ cái' },
      { id: 'KYC_TAX_AUDIT', label: 'Hồ sơ Thuế & Ngân hàng Đối tác' },
      { id: 'AUDIT_TRAIL', label: 'Nhật ký Chứng từ & Giải ngân' },
    ],
  },
  ADMIN: {
    badge: 'Super Admin • Điều hành Toàn Sàn & Tuân thủ',
    heading: 'Trung tâm Thông báo Điều hành Hệ thống',
    subtitle:
      'Theo dõi hồ sơ đối tác chờ duyệt KYC, biến động sổ cái ký quỹ toàn sàn, nhật ký bảo mật phân quyền RBAC và phát hành bản tin thông báo toàn hệ thống.',
    categories: [
      { id: 'ALL', label: 'Toàn hệ thống' },
      { id: 'KYC_TAX_AUDIT', label: 'Hồ sơ KYC Đối tác' },
      { id: 'LEDGER_ESCROW', label: 'Biến động Sổ cái Ký quỹ' },
      { id: 'AUDIT_TRAIL', label: 'Nhật ký Quản trị & RBAC' },
      { id: 'VENUE_OPS', label: 'Bản tin Công khai' },
    ],
  },
  MODERATOR: {
    badge: 'Moderator • Kiểm duyệt Cộng đồng & An toàn Đánh giá',
    heading: 'Trung tâm Thông báo Kiểm duyệt & Chống Toxic',
    subtitle:
      'Theo dõi bài tìm đối chờ duyệt, bình luận bị hệ thống giữ, báo cáo vi phạm từ người chơi và cập nhật quy tắc chống toxic.',
    categories: [
      { id: 'ALL', label: 'Toàn hàng đợi' },
      { id: 'PERSONAL_ACCOUNT', label: 'Thông báo Cá nhân' },
      { id: 'VENUE_OPS', label: 'Bản tin Công khai' },
    ],
  },
};

function renderItemIcon(icon: RoleNotificationItem['icon'], priority: RoleNotificationItem['priority']) {
  const tone =
    priority === 'URGENT'
      ? 'border-amber-200 bg-amber-50 text-amber-800'
      : priority === 'ACTION'
        ? 'border-[#16422C]/25 bg-[#F4F8F4] text-[#16422C]'
        : priority === 'SUCCESS'
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
          : 'border-[#0E4F7E]/20 bg-[#E6F1F8] text-[#0E4F7E]';

  const IconComp =
    icon === 'QR'
      ? QrCode
      : icon === 'PIN'
        ? KeyRound
        : icon === 'WALLET'
          ? Wallet
          : icon === 'CHAT'
            ? MessageSquare
            : icon === 'LEDGER'
              ? Scale
              : icon === 'KYC'
                ? FileCheck2
                : icon === 'AUDIT'
                  ? ShieldCheck
                  : icon === 'TICKET'
                    ? Ticket
                    : icon === 'VENUE'
                      ? Building2
                      : Receipt;

  return (
    <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border ${tone}`}>
      <IconComp className="h-4.5 w-4.5" />
    </div>
  );
}

export const RoleNotificationCenter: React.FC<RoleNotificationCenterProps> = ({
  activeRole,
  session,
  publicAnnouncements,
  readPublicIds,
  onMarkPublicRead,
  onNavigate,
  onSelectLessorTab,
  onSelectAdminTab,
  onOpenAccountCenter,
  onOpenChatDrawer,
  onBrowseVenueCourts,
}) => {
  const { t, i18n } = useTranslation();
  const isEnglish = (i18n.resolvedLanguage || i18n.language || 'vi').toLowerCase().startsWith('en');
  const storageKey = `arenapulse_role_notif_read_v1:${session?.userId ?? 'guest'}:${activeRole}`;
  const [localReadIds, setLocalReadIds] = useState<Set<string>>(() => readLocalSet(storageKey));
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [unreadOnly, setUnreadOnly] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [refreshTick, setRefreshTick] = useState<number>(0);

  // Live datasets fetched strictly according to activeRole permissions
  const [userFeed, setUserFeed] = useState<AccountNotificationItem[]>([]);
  const [userTickets, setUserTickets] = useState<MyTicketRecord[]>([]);
  const [venueOrders, setVenueOrders] = useState<LessorBookingOrder[]>([]);
  const [checkInLogs, setCheckInLogs] = useState<CheckInHistoryItem[]>([]);
  const [chatSummaries, setChatSummaries] = useState<VenueConversationSummary[]>([]);
  const [managedCourts, setManagedCourts] = useState<PublishedListing[]>([]);
  const [ledgerEntries, setLedgerEntries] = useState<AdminLedgerEntry[]>([]);
  const [kycApps, setKycApps] = useState<LessorApplicationRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLogEntry[]>([]);

  useEffect(() => {
    setLocalReadIds(readLocalSet(storageKey));
    setCategoryFilter('ALL');
  }, [storageKey]);

  const tenantId = useMemo(
    () => session?.roles.find((r) => r.tenantId)?.tenantId ?? session?.managedProviderId ?? null,
    [session]
  );

  const loadRoleFeed = useCallback(async () => {
    if (!session) {
      setUserFeed([]);
      setUserTickets([]);
      return;
    }
    setLoading(true);
    try {
      if (activeRole === 'USER') {
        const [notifRes, ticketsRes, chatsRes] = await Promise.all([
          marketplaceApi.getAccountNotifications(false, 0, 40, undefined, 'USER').catch(() => ({ items: [], unreadCount: 0 })),
          marketplaceApi.getPaymentHistory(0, 10).catch(() => []),
          marketplaceApi.listConversationSummaries().catch(() => []),
        ]);
        setUserFeed(notifRes.items);
        setUserTickets(ticketsRes);
        setChatSummaries(chatsRes);
      } else if ((activeRole === 'MANAGER' || activeRole === 'STAFF') && tenantId) {
        const [ordersRes, checkinsRes, chatsRes, groupsRes, notifRes] = await Promise.all([
          marketplaceApi.getVenueOrders(tenantId).catch(() => []),
          marketplaceApi.getCheckInHistory(tenantId, undefined, 20).catch(() => []),
          marketplaceApi.listConversationSummaries(tenantId).catch(() => []),
          activeRole === 'MANAGER'
            ? marketplaceApi.getManagedListings(tenantId).catch(() => [])
            : Promise.resolve([]),
          marketplaceApi.getAccountNotifications(false, 0, 25, undefined, activeRole).catch(() => ({ items: [], unreadCount: 0 })),
        ]);
        setVenueOrders(ordersRes);
        setCheckInLogs(checkinsRes);
        setChatSummaries(chatsRes);
        setManagedCourts(groupsRes);
        setUserFeed(notifRes.items);
      } else if (activeRole === 'ACCOUNTANT' || activeRole === 'ADMIN') {
        const [ledgerRes, kycRes, auditRes, notifRes] = await Promise.all([
          marketplaceApi.fetchAdminLedgerEntriesStrict(undefined, 30).catch(() => []),
          marketplaceApi.listLessorApplicationsStrict().catch(() => []),
          marketplaceApi.fetchAdminAuditLogsStrict(undefined, undefined, 20).catch(() => []),
          marketplaceApi.getAccountNotifications(false, 0, 25, undefined, activeRole).catch(() => ({ items: [], unreadCount: 0 })),
        ]);
        setLedgerEntries(ledgerRes);
        setKycApps(kycRes);
        setAuditLogs(auditRes);
        setUserFeed(notifRes.items);
      } else {
        const notifRes = await marketplaceApi
          .getAccountNotifications(false, 0, 25, undefined, activeRole)
          .catch(() => ({ items: [], unreadCount: 0 }));
        setUserFeed(notifRes.items);
      }
    } finally {
      setLoading(false);
    }
  }, [session, activeRole, tenantId]);

  useEffect(() => {
    void loadRoleFeed();
  }, [loadRoleFeed, refreshTick, isEnglish]);

  useEffect(() => {
    const onUpdated = () => setRefreshTick((tick) => tick + 1);
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdated);
  }, []);

  const goLessorTab = useCallback(
    (tab: LessorPortalTabId) => {
      onSelectLessorTab?.(tab);
      onNavigate('governance');
    },
    [onSelectLessorTab, onNavigate]
  );

  const goAdminTab = useCallback(
    (tab: AdminHeaderTabId) => {
      onSelectAdminTab?.(tab);
      onNavigate('governance');
    },
    [onSelectAdminTab, onNavigate]
  );

  const items = useMemo<RoleNotificationItem[]>(() => {
    const list: RoleNotificationItem[] = [];

    if (activeRole !== 'USER') {
      // Personal Account Notifications for MANAGER / STAFF / ACCOUNTANT / ADMIN
      for (const n of userFeed) {
        list.push({
          id: `acct-self:${n.id}`,
          backendNotificationId: n.id,
          backendRead: n.read,
          category: 'PERSONAL_ACCOUNT',
          categoryLabel: t('notifications.center.labels.personalAccount'),
          priority: !n.read ? 'ACTION' : 'INFO',
          title: n.title,
          body: n.body,
          metaLabel: t('notifications.center.labels.accountPrefix', { username: session?.username ?? 'user' }),
          timestampLabel: formatRelativeLocalized(n.createdAt, isEnglish, t),
          sortTime: Date.parse(n.createdAt) || Date.now(),
          icon: 'AUDIT',
          actionLabel: t('notifications.center.labels.openAccountCenter'),
          onAction: () => {
            if (onOpenAccountCenter) onOpenAccountCenter('PROFILE');
            else onNavigate('account');
          },
        });
      }
    }

    if (activeRole === 'USER') {
      // 0. Live Customer Chat Messages with Venues
      for (const chat of chatSummaries) {
        if (!chat.lastMessageBody) continue;
        list.push({
          id: `usr-chat:${chat.id}:${chat.lastMessageAt ?? ''}`,
          category: 'CUSTOMER_CHAT',
          categoryLabel:
            chat.unreadCount > 0
              ? t('notifications.center.labels.chatNewCount', { count: chat.unreadCount })
              : t('notifications.center.labels.chatWithVenue'),
          priority: chat.unreadCount > 0 ? 'URGENT' : 'ACTION',
          title: t('notifications.center.labels.chatReplyTitle', { venue: chat.venueName }),
          body: `"${chat.lastMessageBody}"`,
          metaLabel: t('notifications.center.labels.chatRealtime'),
          timestampLabel: formatRelativeLocalized(chat.lastMessageAt, isEnglish, t),
          sortTime: chat.lastMessageAt ? Date.parse(chat.lastMessageAt) : Date.now(),
          icon: 'CHAT',
          actionLabel: t('notifications.center.labels.openChatWithVenue'),
          onAction: () => {
            if (onOpenChatDrawer) onOpenChatDrawer();
            else onNavigate('courts');
          },
        });
      }

      // 1. Live Backend Account Notifications (ONLY for authenticated sessions)
      if (session) {
        for (const n of userFeed) {
        const isPayment = n.category === 'PAYMENT' || n.category === 'BOOKING_CANCEL';
        list.push({
          id: `acct:${n.id}`,
          backendNotificationId: n.id,
          backendRead: n.read,
          category: isPayment ? 'PAYMENT_ESCROW' : 'TICKET_BOOKING',
          categoryLabel: isPayment
            ? t('notifications.center.labels.paymentEscrow')
            : t('notifications.center.labels.ticketAndSchedule'),
          priority: !n.read ? 'ACTION' : 'INFO',
          title: n.title,
          body: n.body,
          metaLabel: n.reservationId
            ? t('notifications.center.labels.bookingCode', { code: n.reservationId.slice(0, 8).toUpperCase() })
            : t('notifications.center.labels.personalTab'),
          timestampLabel: formatRelativeLocalized(n.createdAt, isEnglish, t),
          sortTime: Date.parse(n.createdAt) || Date.now(),
          icon: isPayment ? 'WALLET' : 'TICKET',
          actionLabel: isPayment
            ? t('notifications.center.labels.viewPaymentHistory')
            : t('notifications.center.labels.openScheduleTickets'),
          onAction: () => {
            if (isPayment && onOpenAccountCenter) {
              onOpenAccountCenter('PAYMENTS');
            } else {
              onNavigate('schedule');
            }
          },
        });
        }
      }

      // 2. Upcoming Confirmed / Held Ticket Reminders (if not already covered)
      for (const ticket of userTickets) {
        if (ticket.status !== 'CONFIRMED' && ticket.status !== 'HELD') continue;
        const isPin = Boolean(ticket.checkinPinCode && !ticket.qrToken);
        list.push({
          id: `ticket:${ticket.reservationId}:${ticket.status}`,
          category: 'TICKET_BOOKING',
          categoryLabel:
            ticket.status === 'HELD'
              ? t('notifications.center.labels.holdPending')
              : t('notifications.center.labels.ticketReminder'),
          priority: ticket.status === 'HELD' ? 'URGENT' : 'SUCCESS',
          title:
            ticket.status === 'HELD'
              ? t('notifications.center.labels.holdTitle', { group: ticket.groupName, unit: ticket.unitNumber })
              : t('notifications.center.labels.confirmedTitle', { group: ticket.groupName, unit: ticket.unitNumber }),
          body: `${formatSlotWindow(ticket.slotStart, ticket.slotEnd)} • ${t('notifications.center.labels.paidOnline', {
            amount: formatVnd(ticket.paidOnlineAmount),
          })}${
            ticket.remainingAtVenue > 0
              ? ` • ${t('notifications.center.labels.remainingVenue', { amount: formatVnd(ticket.remainingAtVenue) })}`
              : ` ${t('notifications.center.labels.paidFull')}`
          }`,
          metaLabel: isPin
            ? t('notifications.center.labels.pinMeta', { pin: ticket.checkinPinCode })
            : t('notifications.center.labels.qrMeta'),
          timestampLabel: formatSlotWindow(ticket.slotStart, ticket.slotEnd),
          sortTime: Date.parse(ticket.slotStart) || Date.now(),
          icon: isPin ? 'PIN' : 'QR',
          actionLabel:
            ticket.status === 'HELD'
              ? t('notifications.center.labels.completeCheckout')
              : t('notifications.center.labels.openMyTickets'),
          onAction: () => onNavigate(ticket.status === 'HELD' ? 'checkout' : 'schedule'),
        });
      }

      // 3. Real Operational Venue/Platform Announcements (persisted in MongoDB)
      for (const rawAnn of publicAnnouncements) {
        const ann = localizeAnnouncement(rawAnn, isEnglish);
        list.push({
          id: `pub:${ann.id}`,
          backendRead: Boolean(rawAnn.read) || readPublicIds.includes(ann.id),
          category: 'VENUE_OPS',
          categoryLabel:
            ann.category === 'WEATHER_OPS'
              ? t('notifications.center.labels.catWeather')
              : ann.category === 'MAINTENANCE'
                ? t('notifications.center.labels.catMaintenance')
                : t('notifications.center.labels.catVenuePromo'),
          priority: ann.severity === 'IMPORTANT' ? 'URGENT' : 'INFO',
          title: ann.title,
          body: ann.summary,
          metaLabel: `${ann.venueName} • ${t('notifications.center.labels.effectivePrefix', { window: ann.effectiveWindow })}`,
          timestampLabel: ann.publishedAt,
          sortTime: Date.now() - 3_600_000,
          icon: 'VENUE',
          actionLabel:
            ann.actionLabel ??
            (ann.locationId !== 'ALL'
              ? t('notifications.center.labels.viewVenueGroup')
              : t('notifications.center.labels.browseAvailable')),
          onAction: () => {
            onMarkPublicRead(ann.id);
            if (ann.locationId !== 'ALL') {
              onBrowseVenueCourts(rawAnn.venueName, ann.relatedSportCode);
            } else {
              onNavigate('courts');
            }
          },
        });
      }
    } else if (activeRole === 'MANAGER') {
      // 1. Live Venue Booking Orders for Lessor
      for (const ord of venueOrders.slice(0, 18)) {
        if (ord.status === 'CONFIRMED' || ord.status === 'HELD') {
          const isPin = ord.checkinMode === 'PIN_COUNTER' || ord.checkinMode === 'MANUAL';
          list.push({
            id: `mgr-ord:${ord.reservationId}:${ord.status}`,
            category: 'ORDERS',
            categoryLabel: ord.status === 'HELD' ? 'Khách đang giữ ca (Hold)' : 'Đơn đã đặt cọc ký quỹ',
            priority: ord.status === 'HELD' ? 'URGENT' : 'ACTION',
            title: `${ord.customerName} đặt ${ord.groupName} (${ord.unitNumber}) — ${ord.slotLabel}`,
            body: `Tiền cọc ký quỹ qua ${ord.paymentGateway || 'Cổng thanh toán'}: ${formatVnd(
              ord.paidEscrow
            )} • Còn thu thêm tại sân: ${formatVnd(ord.remainingAtVenue)}${
              ord.addOnTotal > 0 ? ` (gồm ${formatVnd(ord.addOnTotal)} dịch vụ đi kèm)` : ''
            }.`,
            metaLabel: `Mã đơn ${ord.orderId} • ${isPin ? 'Xác thực Mã PIN 6 số' : 'Soát vé QR 1 lần'}`,
            timestampLabel: ord.createdAtLabel || 'Hôm nay',
            sortTime: ord.slotStart ? Date.parse(ord.slotStart) : Date.now(),
            icon: 'ORDER',
            actionLabel: 'Mở Danh sách Đơn →',
            onAction: () => goLessorTab('ORDERS_CHECKIN'),
          });
        }
      }

      // 2. Live Check-in Logs (QR Scan / 6-digit PIN)
      for (const chk of checkInLogs.slice(0, 12)) {
        const isPin = chk.method === 'PIN_COUNTER' || chk.method === 'MANUAL';
        list.push({
          id: `mgr-chk:${chk.checkInId}`,
          category: 'CHECKIN_OPS',
          categoryLabel: isPin ? 'Đã đối chiếu Mã PIN 6 số' : 'Đã quét Vé QR thành công',
          priority: 'SUCCESS',
          title: `Khách ${chk.customerName} đã nhận sân ${chk.unitNumber} (${chk.groupName})`,
          body: `Nhân sự xác nhận: ${chk.scannedByName} • Phương thức: ${
            isPin ? 'Nhập Mã PIN tại quầy' : 'Quét mã QR chống giả'
          } • SĐT đuôi ***${chk.customerPhoneLast4 || '----'}.`,
          metaLabel: `Đơn ${chk.orderId}`,
          timestampLabel: formatRelativeLocalized(chk.scannedAt, isEnglish, t),
          sortTime: Date.parse(chk.scannedAt) || Date.now(),
          icon: isPin ? 'PIN' : 'QR',
          actionLabel: 'Xem Lịch sử Check-in →',
          onAction: () => goLessorTab('QR_CHECKIN'),
        });
      }

      // 3. Unread / Active Customer Conversations
      for (const chat of chatSummaries) {
        if (!chat.lastMessageBody) continue;
        list.push({
          id: `mgr-chat:${chat.id}:${chat.lastMessageAt ?? ''}`,
          category: 'CUSTOMER_CHAT',
          categoryLabel: chat.unreadCount > 0 ? `${chat.unreadCount} tin nhắn chưa đọc` : 'Hội thoại khách hàng',
          priority: chat.unreadCount > 0 ? 'URGENT' : 'INFO',
          title: `Khách ${chat.customerName} nhắn tới cơ sở ${chat.venueName}`,
          body: `"${chat.lastMessageBody}"`,
          metaLabel: chat.customerPhoneLast4 ? `SĐT ***${chat.customerPhoneLast4}` : 'Kênh Chat Realtime',
          timestampLabel: formatRelativeLocalized(chat.lastMessageAt, isEnglish, t),
          sortTime: chat.lastMessageAt ? Date.parse(chat.lastMessageAt) : Date.now(),
          icon: 'CHAT',
          actionLabel: 'Mở Hộp Tin nhắn →',
          onAction: () => goLessorTab('MESSAGES'),
        });
      }

      // 4. Escrow Settlement & Court Inventory Summary for Lessor
      const totalEscrowConfirmed = venueOrders
        .filter((o) => o.status === 'CONFIRMED' || o.status === 'COMPLETED')
        .reduce((sum, o) => sum + (o.paidEscrow || 0), 0);
      if (totalEscrowConfirmed > 0 || managedCourts.length > 0) {
        list.push({
          id: `mgr-escrow-summary:${managedCourts.length}:${totalEscrowConfirmed}`,
          category: 'FINANCE_INVENTORY',
          categoryLabel: 'Đối soát Ký quỹ & Quy mô Cụm sân',
          priority: 'INFO',
          title: `Tổng tiền cọc ký quỹ ghi nhận: ${formatVnd(totalEscrowConfirmed)} trên ${managedCourts.length} cụm sân`,
          body: `Hệ thống tự động đối soát tiền cọc sau khi khách check-in thành công. Bạn có thể tùy chỉnh số lượng sân vật lý, mã sân và sơ đồ mặt bằng riêng cho từng cụm bất cứ lúc nào.`,
          metaLabel: `${managedCourts.filter((c) => c.published !== false).length}/${managedCourts.length} cụm sân đang mở nhận lịch`,
          timestampLabel: 'Cập nhật tức thì',
          sortTime: Date.now() - 600_000,
          icon: 'WALLET',
          actionLabel: 'Mở Ví Đối soát Ký quỹ →',
          onAction: () => goLessorTab('ESCROW_WALLET'),
        });
      }

      for (const paused of managedCourts.filter((c) => c.published === false)) {
        list.push({
          id: `mgr-paused:${paused.groupId}`,
          category: 'FINANCE_INVENTORY',
          categoryLabel: 'Cụm sân đang tạm ngưng',
          priority: 'URGENT',
          title: `Cụm "${paused.groupName}" đang ở trạng thái Tạm ngưng nhận khách`,
          body: `Khách đặt sân sẽ tạm thời không nhìn thấy cụm sân này trên trang tìm kiếm cho tới khi bạn mở nhận lịch trở lại.`,
          metaLabel: `${paused.totalUnits ?? 1} sân vật lý`,
          timestampLabel: 'Đang tạm ngưng',
          sortTime: Date.now() - 300_000,
          icon: 'VENUE',
          actionLabel: 'Mở Setting Cụm Sân →',
          onAction: () => goLessorTab('COURTS_INVENTORY'),
        });
      }
    } else if (activeRole === 'STAFF') {
      // 1. Front-Desk QR / PIN Check-in Queue (Strictly operational — no owner payout exposure)
      for (const ord of venueOrders) {
        if (ord.status === 'CONFIRMED') {
          const isPin = ord.checkinMode === 'PIN_COUNTER' || ord.checkinMode === 'MANUAL';
          list.push({
            id: `stf-wait:${ord.reservationId}`,
            category: 'CHECKIN_QUEUE',
            categoryLabel: isPin ? 'Chờ đối chiếu Mã PIN 6 số' : 'Chờ khách quét Vé QR',
            priority: 'URGENT',
            title: `Chuẩn bị mở ${ord.unitNumber} (${ord.groupName}) cho khách ${ord.customerName}`,
            body: `Ca chơi: ${ord.slotLabel} • SĐT khách: ${ord.customerPhone} • ${
              ord.remainingAtVenue > 0
                ? `Cần thu thêm tại quầy: ${formatVnd(ord.remainingAtVenue)}`
                : 'Khách đã thanh toán đủ 100% online'
            }${ord.addOnSummary ? ` • Chuẩn bị dịch vụ: ${ord.addOnSummary}` : ''}.`,
            metaLabel: `Mã đơn ${ord.orderId} • ${isPin ? 'Chế độ PIN tại quầy' : 'Chế độ Quét QR 1 lần'}`,
            timestampLabel: ord.slotLabel,
            sortTime: ord.slotStart ? Date.parse(ord.slotStart) : Date.now(),
            icon: isPin ? 'PIN' : 'QR',
            actionLabel: 'Mở Quầy Soát QR & PIN →',
            onAction: () => goLessorTab('QR_CHECKIN'),
          });
        } else if (ord.status === 'HELD') {
          list.push({
            id: `stf-held:${ord.reservationId}`,
            category: 'LIVE_SHIFT',
            categoryLabel: 'Sân đang khóa tạm 10 phút',
            priority: 'INFO',
            title: `Sân ${ord.unitNumber} (${ord.groupName}) đang được khách giữ chỗ online`,
            body: `Ca ${ord.slotLabel} đang khóa tạm chờ khách hoàn tất thanh toán cọc; tuyệt đối không nhận khách vãng lai trùng vào khung giờ này.`,
            metaLabel: `Mã đơn ${ord.orderId}`,
            timestampLabel: 'Đang giữ chỗ',
            sortTime: Date.now() - 120_000,
            icon: 'ORDER',
            actionLabel: 'Xem Ca Sân Hôm Nay →',
            onAction: () => goLessorTab('LIVE_COURTS'),
          });
        }
      }

      // 2. Recent Check-in History for Shift Handover
      for (const chk of checkInLogs.slice(0, 12)) {
        const isPin = chk.method === 'PIN_COUNTER' || chk.method === 'MANUAL';
        list.push({
          id: `stf-chk:${chk.checkInId}`,
          category: 'LIVE_SHIFT',
          categoryLabel: 'Biên nhận mở sân trong ca',
          priority: 'SUCCESS',
          title: `Đã xác nhận khách ${chk.customerName} vào sân ${chk.unitNumber}`,
          body: `${chk.groupName} • Xác thực bởi ${chk.scannedByName} qua ${
            isPin ? 'Mã PIN 6 số' : 'Quét QR'
          }.`,
          metaLabel: `Đơn ${chk.orderId}`,
          timestampLabel: formatRelativeLocalized(chk.scannedAt, isEnglish, t),
          sortTime: Date.parse(chk.scannedAt) || Date.now() - 500_000,
          icon: isPin ? 'PIN' : 'QR',
          actionLabel: 'Điều phối Ca Sân →',
          onAction: () => goLessorTab('LIVE_COURTS'),
        });
      }

      // 3. Customer Chat Requests for Staff
      for (const chat of chatSummaries) {
        if (!chat.lastMessageBody) continue;
        list.push({
          id: `stf-chat:${chat.id}:${chat.lastMessageAt ?? ''}`,
          category: 'CUSTOMER_CHAT',
          categoryLabel: chat.unreadCount > 0 ? `${chat.unreadCount} tin mới cần phản hồi` : 'Tin nhắn khách hàng',
          priority: chat.unreadCount > 0 ? 'URGENT' : 'ACTION',
          title: `Khách ${chat.customerName} gửi tin nhắn hỏi sân`,
          body: `"${chat.lastMessageBody}"`,
          metaLabel: chat.venueName,
          timestampLabel: formatRelativeLocalized(chat.lastMessageAt, isEnglish, t),
          sortTime: chat.lastMessageAt ? Date.parse(chat.lastMessageAt) : Date.now(),
          icon: 'CHAT',
          actionLabel: 'Mở Hộp Chat Hỗ trợ →',
          onAction: () => {
            if (onOpenChatDrawer) onOpenChatDrawer();
            else goLessorTab('MESSAGES');
          },
        });
      }

      // 4. Facility Weather & Maintenance Notices relevant to Staff
      for (const ann of publicAnnouncements.slice(0, 4)) {
        list.push({
          id: `stf-ann:${ann.id}`,
          backendRead: Boolean(ann.read) || readPublicIds.includes(ann.id),
          category: 'VENUE_OPS',
          categoryLabel: 'Thông báo Vận hành & Thời tiết',
          priority: ann.severity === 'IMPORTANT' ? 'URGENT' : 'INFO',
          title: ann.title,
          body: ann.summary,
          metaLabel: `${ann.venueName} • ${ann.effectiveWindow}`,
          timestampLabel: formatRelativeLocalized(ann.activeFrom ?? ann.publishedAt, isEnglish, t),
          sortTime: ann.activeFrom ? Date.parse(ann.activeFrom) || Date.now() - 3_600_000 : Date.now() - 3_600_000,
          icon: 'VENUE',
          actionLabel: 'Xem Sơ đồ Cụm sân →',
          onAction: () => {
            onMarkPublicRead(ann.id);
            goLessorTab('COURTS_INVENTORY');
          },
        });
      }
    } else if (activeRole === 'ACCOUNTANT' || activeRole === 'ADMIN') {
      // 1. KYC Legal / Tax / Bank Account Applications Audit
      for (const app of kycApps.slice(0, 15)) {
        const isPending = app.status === 'PENDING_REVIEW';
        list.push({
          id: `aud-kyc:${app.id}:${app.status}`,
          category: 'KYC_TAX_AUDIT',
          categoryLabel: isPending
            ? 'Chờ kiểm toán Pháp lý & TK Thụ hưởng'
            : app.status === 'APPROVED'
              ? 'Hồ sơ KYC đã duyệt'
              : 'Hồ sơ KYC đã từ chối',
          priority: isPending ? 'URGENT' : app.status === 'APPROVED' ? 'SUCCESS' : 'INFO',
          title: `${app.legalEntityName} — Cơ sở "${app.venueName}" (${app.totalCourts} sân)`,
          body: `MST: ${app.taxCode} • Ngân hàng nhận giải ngân: ${app.bankCode} (${app.maskedBankAccountNumber} - ${app.bankAccountHolder}) • Hoa hồng cam kết: ${app.acceptedCommissionRate}% • Điểm rủi ro: ${app.riskScore}/100.`,
          metaLabel: `Mã hồ sơ ${app.referenceCode} • ${app.district}, ${app.city}`,
          timestampLabel: formatRelativeLocalized(app.createdAt, isEnglish, t),
          sortTime: Date.parse(app.createdAt) || Date.now(),
          icon: 'KYC',
          actionLabel: isPending ? 'Rà soát & Đối chiếu KYC →' : 'Xem Hồ sơ Đối tác →',
          onAction: () => goAdminTab('ADMIN_KYC'),
        });
      }

      // 2. Double-Entry Escrow Ledger Entries
      for (const entry of ledgerEntries.slice(0, 20)) {
        const isRefundOrPayout =
          entry.entryType.includes('REFUND') || entry.entryType.includes('PAYOUT');
        list.push({
          id: `aud-led:${entry.entryId}`,
          category: 'LEDGER_ESCROW',
          categoryLabel: `Bút toán ${entry.direction} • ${entry.accountCode}`,
          priority: isRefundOrPayout ? 'ACTION' : 'INFO',
          title: `[${entry.entryType}] ${formatVnd(entry.amount)} — Đối tác: ${entry.tenantName}`,
          body: `Bút toán kép #${entry.journalId.slice(0, 8).toUpperCase()} trên tài khoản kế toán ${
            entry.accountCode
          } (${entry.direction})${
            entry.reservationId
              ? ` • Gắn với đơn đặt sân #${entry.reservationId.slice(0, 8).toUpperCase()}`
              : ''
          }.`,
          metaLabel: `Mã bút toán ${entry.entryId.slice(0, 8).toUpperCase()}`,
          timestampLabel: formatRelativeLocalized(entry.occurredAt, isEnglish, t),
          sortTime: Date.parse(entry.occurredAt) || Date.now() - 180_000,
          icon: 'LEDGER',
          actionLabel: 'Mở Sổ cái Kế toán Kép →',
          onAction: () => goAdminTab('FINANCE_LEDGER'),
        });
      }

      // 3. Immutable System Audit Trail
      for (const log of auditLogs.slice(0, 15)) {
        list.push({
          id: `aud-log:${log.auditId}`,
          category: 'AUDIT_TRAIL',
          categoryLabel: `Audit Trail • ${log.actorRole || 'SYSTEM'}`,
          priority: log.action.includes('REJECT') || log.action.includes('SUSPEND') ? 'URGENT' : 'INFO',
          title: `Hành động "${log.action}" bởi @${log.actorUsername || 'system'}`,
          body: `Đối tượng tác động: ${log.entityType} (${log.entityId.slice(0, 12)}) • Cơ sở: ${
            log.tenantName || 'Toàn sàn ArenaPulse'
          }.`,
          metaLabel: `Audit #${log.auditId.slice(0, 8).toUpperCase()}`,
          timestampLabel: formatRelativeLocalized(log.createdAt, isEnglish, t),
          sortTime: Date.parse(log.createdAt) || Date.now() - 400_000,
          icon: 'AUDIT',
          actionLabel:
            activeRole === 'ACCOUNTANT'
              ? 'Mở Nhật ký Kiểm toán →'
              : 'Mở Bảng Điều hành Đối soát →',
          onAction: () => goAdminTab(activeRole === 'ACCOUNTANT' ? 'AUDIT_TRAIL' : 'OPERATIONS'),
        });
      }

      if (activeRole === 'ADMIN') {
        for (const ann of publicAnnouncements.slice(0, 5)) {
          list.push({
            id: `adm-pub:${ann.id}`,
            backendRead: Boolean(ann.read) || readPublicIds.includes(ann.id),
            category: 'VENUE_OPS',
            categoryLabel: 'Bản tin Công khai Toàn sàn',
            priority: 'INFO',
            title: ann.title,
            body: ann.summary,
            metaLabel: `${ann.venueName} • ${ann.effectiveWindow}`,
            timestampLabel: formatRelativeLocalized(ann.activeFrom ?? ann.publishedAt, isEnglish, t),
            sortTime: ann.activeFrom ? Date.parse(ann.activeFrom) || Date.now() - 3_600_000 : Date.now() - 3_600_000,
            icon: 'VENUE',
            actionLabel: 'Xem trên Sàn Đặt Sân →',
            onAction: () => {
              onMarkPublicRead(ann.id);
              onNavigate('courts');
            },
          });
        }
      }
    }

    if (session && activeRole !== 'USER') {
      for (const n of userFeed) {
        const mappedCategory =
          (activeRole === 'MANAGER' || activeRole === 'STAFF') && n.category === 'CHAT_MESSAGE'
            ? 'CUSTOMER_CHAT'
            : 'PERSONAL_ACCOUNT';
        list.push({
          id: `acct:${n.id}`,
          backendNotificationId: n.id,
          backendRead: n.read,
          category: mappedCategory,
          categoryLabel: n.category === 'CHAT_MESSAGE' ? 'Tin nhắn Chat' : 'Thông báo Cá nhân',
          priority: n.priority === 'URGENT' ? 'URGENT' : !n.read ? 'ACTION' : 'INFO',
          title: n.title,
          body: n.body,
          metaLabel: n.entityId ? `#${n.entityId.slice(0, 8).toUpperCase()}` : metaTagForRole(activeRole),
          timestampLabel: formatRelativeLocalized(n.createdAt, isEnglish, t),
          sortTime: Date.parse(n.createdAt) || Date.now(),
          icon: n.category === 'CHAT_MESSAGE' ? 'CHAT' : 'TICKET',
          actionLabel: n.targetPage === 'community' ? 'Mở Cộng đồng →' : 'Mở Trung tâm Điều hành →',
          onAction: () => {
            if (n.targetPage === 'community') onNavigate('community');
            else if (n.targetTab && (activeRole === 'MANAGER' || activeRole === 'STAFF')) {
              goLessorTab(n.targetTab as LessorPortalTabId);
            } else {
              onNavigate('governance');
            }
          },
        });
      }
    }

    return list.sort((a, b) => b.sortTime - a.sortTime);
  }, [
    session,
    activeRole,
    userFeed,
    userTickets,
    publicAnnouncements,
    readPublicIds,
    venueOrders,
    checkInLogs,
    chatSummaries,
    managedCourts,
    kycApps,
    ledgerEntries,
    auditLogs,
    goLessorTab,
    goAdminTab,
    onNavigate,
    onOpenAccountCenter,
    onOpenChatDrawer,
    onMarkPublicRead,
    onBrowseVenueCourts,
    isEnglish,
    t,
  ]);

  const isItemRead = useCallback(
    (item: RoleNotificationItem): boolean => {
      if (!session && item.id.startsWith('pub:')) return true;
      if (item.backendRead) return true;
      return localReadIds.has(item.id);
    },
    [localReadIds, session]
  );

  const unreadCount = useMemo(
    () => items.filter((item) => !isItemRead(item)).length,
    [items, isItemRead]
  );

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'ALL' && item.category !== categoryFilter) return false;
      if (unreadOnly && isItemRead(item)) return false;
      if (
        q &&
        !item.title.toLowerCase().includes(q) &&
        !item.body.toLowerCase().includes(q) &&
        !item.metaLabel.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [items, categoryFilter, unreadOnly, searchQuery, isItemRead]);

  const handleMarkItemRead = async (item: RoleNotificationItem) => {
    setLocalReadIds((prev) => {
      const next = new Set(prev);
      next.add(item.id);
      writeLocalSet(storageKey, next);
      return next;
    });
    if (item.backendNotificationId && !item.backendRead) {
      await marketplaceApi.markAccountNotificationRead(item.backendNotificationId).catch(() => {});
      setUserFeed((prev) =>
        prev.map((n) => (n.id === item.backendNotificationId ? { ...n, read: true } : n))
      );
      emitNotificationsUpdated();
    }
    if (item.id.startsWith('pub:')) {
      onMarkPublicRead(item.id.slice(4));
    } else if (item.id.startsWith('adm-pub:')) {
      onMarkPublicRead(item.id.slice(8));
    }
  };

  const handleMarkAllRead = async () => {
    const next = new Set(localReadIds);
    for (const item of items) next.add(item.id);
    setLocalReadIds(next);
    writeLocalSet(storageKey, next);

    if (session) {
      await Promise.all([
        marketplaceApi.markAllAccountNotificationsRead(activeRole).catch(() => {}),
        marketplaceApi.markAllAnnouncementsRead().catch(() => {}),
      ]);
      setUserFeed((prev) => prev.map((n) => ({ ...n, read: true })));
      for (const ann of publicAnnouncements) {
        onMarkPublicRead(ann.id);
      }
      emitNotificationsUpdated();
    }
  };

  // Batch auto-translate any newly created / unmapped runtime strings (announcements, chat, live notices)
  const dynamicTextsToTranslate = useMemo(() => {
    if (!isEnglish) return [];
    const collected: string[] = [];
    for (const item of items) {
      const pubId = item.id.startsWith('pub:') ? item.id.slice(4) : null;
      const hasStaticEn = Boolean(pubId && ANNOUNCEMENTS_EN[pubId]);
      if (!hasStaticEn) {
        collected.push(item.title, item.body, item.timestampLabel, item.actionLabel);
        if (activeRole !== 'USER') {
          collected.push(item.categoryLabel, item.metaLabel);
        }
      }
    }
    return collected;
  }, [isEnglish, items, activeRole]);

  const dynTr = useDynamicTranslatedLookup(dynamicTextsToTranslate);

  const meta = useMemo(() => {
    const base = ROLE_META[activeRole];
    return {
      badge: t(`notifications.roles.${activeRole}.badge`, { defaultValue: base.badge }),
      heading: t(`notifications.roles.${activeRole}.heading`, { defaultValue: base.heading }),
      subtitle: t(`notifications.roles.${activeRole}.subtitle`, { defaultValue: base.subtitle }),
      categories: base.categories.map((c) => ({
        ...c,
        label: t(`notifications.roles.${activeRole}.cat_${c.id}`, { defaultValue: c.label }),
      })),
    };
  }, [activeRole, t]);

  if (!session) {
    return (
      <div className="rounded-[28px] border border-neutral-200/90 bg-white p-6 sm:p-8 shadow-[0_18px_48px_rgba(15,23,42,0.05)]">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="max-w-2xl space-y-2">
            <span className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-[#F8FAFC] px-3.5 py-1 text-xs font-semibold text-neutral-600">
              <Bell className="h-3.5 w-3.5" />
              Chưa đăng nhập • 0 thông báo cá nhân
            </span>
            <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A]">
              Đăng nhập để nhận Thông báo cá nhân, Vé QR &amp; Tin nhắn từ Sân
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed text-neutral-500">
              Thông báo đặt sân, mã QR/PIN vào sân, biến động thanh toán và tin nhắn trò chuyện với chủ sân chỉ hiển thị sau khi bạn đăng nhập tài khoản.
            </p>
          </div>
          <div className="shrink-0">
            <ActionButton variant="forest" size="sm" arrow="right" onClick={() => onNavigate('login')}>
              {t('notifications.center.loginPrompt')}
            </ActionButton>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Executive Role-Aware Header Card */}
      <div className="rounded-[28px] border border-neutral-200/90 bg-white p-6 sm:p-8 shadow-[0_18px_48px_rgba(15,23,42,0.05)]">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-3xl space-y-2.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-2 rounded-full border border-[#16422C]/20 bg-[#F4F8F4] px-3.5 py-1 text-xs font-bold text-[#16422C]">
                <Bell className="h-3.5 w-3.5" />
                {meta.badge}
              </span>
              <span
                className={`rounded-full px-3 py-1 text-[11px] font-bold tabular-nums ${
                  unreadCount > 0
                    ? 'bg-rose-600 text-white'
                    : 'bg-neutral-100 text-neutral-600'
                }`}
              >
                {unreadCount > 0
                  ? t('notifications.center.unreadBadge', { count: unreadCount })
                  : t('notifications.center.allReadBadge')}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold tracking-[-0.025em] text-[#0F172A]">
              {meta.heading}
            </h1>
            <p className="text-xs sm:text-sm leading-relaxed text-neutral-500">
              {meta.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {session && activeRole !== 'USER' && (
              <ActionButton
                variant="forest"
                size="sm"
                arrow="right"
                onClick={() => onNavigate('governance')}
              >
                {t('notifications.center.openConsole')}
              </ActionButton>
            )}

            <button
              type="button"
              onClick={() => setRefreshTick((tick) => tick + 1)}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-[#0F172A] hover:border-[#16422C] transition disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {t('notifications.center.refresh')}
            </button>

            <ActionButton
              variant="outline"
              size="sm"
              disabled={unreadCount === 0}
              onClick={() => void handleMarkAllRead()}
            >
              <CheckCheck className="mr-1.5 h-3.5 w-3.5" />
              {t('notifications.center.markAllRead')}
            </ActionButton>

            {!session && (
              <ActionButton variant="forest" size="sm" onClick={() => onNavigate('login')}>
                {t('notifications.center.loginPrompt')}
              </ActionButton>
            )}
          </div>
        </div>

        {/* Role-Tailored Quick KPI & Filter Strip */}
        <div className="mt-6 flex flex-col gap-3 border-t border-neutral-100 pt-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {meta.categories.map((cat) => {
              const count =
                cat.id === 'ALL'
                  ? items.length
                  : items.filter((i) => i.category === cat.id).length;
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryFilter(cat.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition cursor-pointer ${
                    active
                      ? 'bg-[#16422C] text-white shadow-2xs'
                      : 'border border-neutral-200 bg-[#F8FAFC] text-neutral-600 hover:border-[#16422C]/40 hover:text-[#0F172A]'
                  }`}
                >
                  {cat.label}{' '}
                  <span className={`ml-1 tabular-nums ${active ? 'text-[#E7F7D4]' : 'text-neutral-400'}`}>
                    ({count})
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setUnreadOnly((v) => !v)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                unreadOnly
                  ? 'border-[#0F172A] bg-[#0F172A] text-white'
                  : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-400'
              }`}
            >
              {t('notifications.center.unreadOnly', { count: unreadCount })}
            </button>

            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('notifications.center.searchPlaceholder')}
                className="w-full rounded-full border border-neutral-200 bg-[#F8FAFC] py-1.5 pl-8 pr-3.5 text-xs text-[#0F172A] placeholder:text-neutral-400 focus:border-[#16422C] focus:bg-white focus:outline-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Role-Specific Notification List */}
      <div className="overflow-hidden rounded-[28px] border border-neutral-200/90 bg-white shadow-xs">
        {loading && items.length === 0 ? (
          <div className="p-12 text-center text-sm text-neutral-500">
            {t('notifications.center.syncing')}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F4F8F4] text-[#16422C]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div className="text-sm font-semibold text-[#0F172A]">
              {t('notifications.center.emptyTitle')}
            </div>
            <p className="mx-auto max-w-md text-xs text-neutral-500">
              {t('notifications.center.emptyDesc')}
            </p>
            {(categoryFilter !== 'ALL' || unreadOnly || searchQuery) && (
              <ActionButton
                variant="outline"
                size="sm"
                onClick={() => {
                  setCategoryFilter('ALL');
                  setUnreadOnly(false);
                  setSearchQuery('');
                }}
              >
                {t('notifications.center.resetFilters')}
              </ActionButton>
            )}
          </div>
        ) : (
          <div className="divide-y divide-neutral-100">
            {filteredItems.map((item, idx) => {
              const read = isItemRead(item);
              const priorityBadge =
                item.priority === 'URGENT'
                  ? 'bg-amber-100 text-amber-900'
                  : item.priority === 'SUCCESS'
                    ? 'bg-[#E7F7D4] text-[#16422C]'
                    : item.priority === 'ACTION'
                      ? 'bg-[#16422C] text-[#E7F7D4]'
                      : 'bg-[#F1F5F9] text-neutral-700';

              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.24, delay: Math.min(idx * 0.025, 0.15), ease: EXPO_EASE }}
                  onClick={() => void handleMarkItemRead(item)}
                  className={`group flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between transition-colors cursor-pointer ${
                    read ? 'bg-white hover:bg-[#F8FAFC]' : 'bg-[#F4F8F4]/55 hover:bg-[#F4F8F4]/85'
                  }`}
                >
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    {renderItemIcon(item.icon, item.priority)}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {!read && (
                          <span
                            className="inline-flex h-2 w-2 rounded-full bg-rose-600"
                            title={t('notifications.center.unreadDotTitle')}
                          />
                        )}
                        <span className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${priorityBadge}`}>
                          {activeRole !== 'USER' ? dynTr(item.categoryLabel) : item.categoryLabel}
                        </span>
                        <span className="text-[11px] font-medium text-neutral-500">
                          {activeRole !== 'USER' ? dynTr(item.metaLabel) : item.metaLabel}
                        </span>
                        <span className="text-neutral-300">•</span>
                        <span className="inline-flex items-center gap-1 tabular-nums text-[11px] text-neutral-400">
                          <Clock className="h-3 w-3" />
                          {dynTr(item.timestampLabel)}
                        </span>
                      </div>

                      <h3
                        className={`text-sm sm:text-[15px] leading-snug ${
                          read ? 'font-semibold text-[#0F172A]' : 'font-bold text-[#0F172A]'
                        }`}
                      >
                        {dynTr(item.title)}
                      </h3>

                      <p className="text-xs sm:text-[13px] leading-relaxed text-neutral-600">
                        {dynTr(item.body)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-2 shrink-0 sm:pl-4">
                    {!read && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleMarkItemRead(item);
                        }}
                        className="rounded-full border border-neutral-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-neutral-600 hover:border-[#16422C] hover:text-[#16422C] cursor-pointer"
                      >
                        {t('notifications.center.markReadBtn')}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleMarkItemRead(item);
                        item.onAction();
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-[#16422C] px-3.5 py-1.5 text-xs font-semibold text-white shadow-2xs hover:bg-[#0F172A] transition cursor-pointer"
                    >
                      <span>{dynTr(item.actionLabel).replace(/\s*→$/, '')}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>
        )}
      </div>

      {/* Role-Specific Shortcut Bar at Footer */}
      {session && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200/80 bg-white px-5 py-3.5 text-xs">
          <span className="inline-flex items-center gap-2 font-medium text-neutral-600">
            <Sparkles className="h-4 w-4 text-[#16422C]" />
            {t('notifications.center.shortcutPrefix')} <strong>{meta.badge.split('•')[0].trim()}</strong>:
          </span>

          <div className="flex flex-wrap items-center gap-2">
            {activeRole === 'USER' && (
              <>
                <ActionButton variant="outline" size="sm" onClick={() => onNavigate('schedule')}>
                  <CalendarDays className="mr-1.5 h-3.5 w-3.5" />
                  {t('notifications.center.shortcuts.userSchedule')}
                </ActionButton>
                <ActionButton variant="forest" size="sm" onClick={() => onNavigate('courts')}>
                  {t('notifications.center.shortcuts.userBook')}
                </ActionButton>
              </>
            )}

            {activeRole === 'MANAGER' && (
              <>
                <ActionButton variant="outline" size="sm" onClick={() => goLessorTab('OVERVIEW')}>
                  <BarChart3 className="mr-1.5 h-3.5 w-3.5" />
                  {t('notifications.center.shortcuts.mgrOverview')}
                </ActionButton>
                <ActionButton variant="outline" size="sm" onClick={() => goLessorTab('ORDERS_CHECKIN')}>
                  {t('notifications.center.shortcuts.mgrOrders')}
                </ActionButton>
                <ActionButton variant="forest" size="sm" onClick={() => goLessorTab('COURTS_INVENTORY')}>
                  {t('notifications.center.shortcuts.mgrInventory')}
                </ActionButton>
              </>
            )}

            {activeRole === 'STAFF' && (
              <>
                <ActionButton variant="outline" size="sm" onClick={() => goLessorTab('LIVE_COURTS')}>
                  {t('notifications.center.shortcuts.staffLive')}
                </ActionButton>
                <ActionButton variant="forest" size="sm" onClick={() => goLessorTab('QR_CHECKIN')}>
                  <QrCode className="mr-1.5 h-3.5 w-3.5" />
                  {t('notifications.center.shortcuts.staffQr')}
                </ActionButton>
              </>
            )}

            {(activeRole === 'ACCOUNTANT' || activeRole === 'ADMIN') && (
              <>
                <ActionButton variant="outline" size="sm" onClick={() => goAdminTab('ADMIN_KYC')}>
                  <AlertTriangle className="mr-1.5 h-3.5 w-3.5" />
                  {t('notifications.center.shortcuts.adminKyc')}
                </ActionButton>
                <ActionButton variant="forest" size="sm" onClick={() => goAdminTab('FINANCE_LEDGER')}>
                  <Scale className="mr-1.5 h-3.5 w-3.5" />
                  {t('notifications.center.shortcuts.adminLedger')}
                </ActionButton>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

