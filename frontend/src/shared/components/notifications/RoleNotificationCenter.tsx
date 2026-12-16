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
import { openNewsNotification } from '@shared/api/newsEventsApi';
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

function metaTagForRole(role: RoleCode, t: TFunction): string {
  switch (role) {
    case 'MANAGER':
      return t('sharedExtra.notifications.roleTags.MANAGER');
    case 'STAFF':
      return t('sharedExtra.notifications.roleTags.STAFF');
    case 'ACCOUNTANT':
      return t('sharedExtra.notifications.roleTags.ACCOUNTANT');
    case 'ADMIN':
      return t('sharedExtra.notifications.roleTags.ADMIN');
    case 'MODERATOR':
      return t('sharedExtra.notifications.roleTags.MODERATOR');
    default:
      return t('sharedExtra.notifications.roleTags.DEFAULT');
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

const ROLE_CATEGORY_IDS: Record<RoleCode, string[]> = {
  USER: ['ALL', 'CUSTOMER_CHAT', 'TICKET_BOOKING', 'PAYMENT_ESCROW', 'VENUE_OPS'],
  MANAGER: ['ALL', 'CUSTOMER_CHAT', 'PERSONAL_ACCOUNT', 'ORDERS', 'CHECKIN_OPS', 'FINANCE_INVENTORY'],
  STAFF: ['ALL', 'CUSTOMER_CHAT', 'PERSONAL_ACCOUNT', 'CHECKIN_QUEUE', 'LIVE_SHIFT', 'VENUE_OPS'],
  ACCOUNTANT: ['ALL', 'PERSONAL_ACCOUNT', 'LEDGER_ESCROW', 'KYC_TAX_AUDIT', 'AUDIT_TRAIL'],
  ADMIN: ['ALL', 'KYC_TAX_AUDIT', 'LEDGER_ESCROW', 'AUDIT_TRAIL', 'VENUE_OPS'],
  MODERATOR: ['ALL', 'PERSONAL_ACCOUNT', 'VENUE_OPS'],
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
        const isNews = n.category === 'VENUE_NEWS' || n.category === 'VENUE_EVENT_UPDATE';
        const isPayment = n.category === 'PAYMENT' || n.category === 'BOOKING_CANCEL';
        list.push({
          id: `acct:${n.id}`,
          backendNotificationId: n.id,
          backendRead: n.read,
          category: isNews ? 'PERSONAL_ACCOUNT' : isPayment ? 'PAYMENT_ESCROW' : 'TICKET_BOOKING',
          categoryLabel: isNews ? t('nav.news') : isPayment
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
          actionLabel: isNews ? t('nav.news') : isPayment
            ? t('notifications.center.labels.viewPaymentHistory')
            : t('notifications.center.labels.openScheduleTickets'),
          onAction: () => {
            if (isNews) { if (n.entityId) void openNewsNotification(n.entityId, () => onNavigate('news')); else onNavigate('news'); return; }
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
          const addonSuffix =
            ord.addOnTotal > 0
              ? t('sharedExtra.notifications.manager.addonSuffix', { amount: formatVnd(ord.addOnTotal) })
              : '';
          list.push({
            id: `mgr-ord:${ord.reservationId}:${ord.status}`,
            category: 'ORDERS',
            categoryLabel:
              ord.status === 'HELD'
                ? t('sharedExtra.notifications.manager.catHeld')
                : t('sharedExtra.notifications.manager.catConfirmed'),
            priority: ord.status === 'HELD' ? 'URGENT' : 'ACTION',
            title: t('sharedExtra.notifications.manager.orderTitle', {
              customer: ord.customerName,
              group: ord.groupName,
              unit: ord.unitNumber,
              slot: ord.slotLabel,
            }),
            body: t('sharedExtra.notifications.manager.orderBody', {
              gateway: ord.paymentGateway || t('sharedExtra.notifications.manager.gatewayFallback'),
              paid: formatVnd(ord.paidEscrow),
              remaining: formatVnd(ord.remainingAtVenue),
              addon: addonSuffix,
            }),
            metaLabel: t('sharedExtra.notifications.manager.orderMeta', {
              orderId: ord.orderId,
              checkin: isPin
                ? t('sharedExtra.notifications.manager.pinCheckin')
                : t('sharedExtra.notifications.manager.qrCheckin'),
            }),
            timestampLabel: ord.createdAtLabel || t('notifications.center.time.today'),
            sortTime: ord.slotStart ? Date.parse(ord.slotStart) : Date.now(),
            icon: 'ORDER',
            actionLabel: t('sharedExtra.notifications.manager.openOrdersAction'),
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
          categoryLabel: isPin
            ? t('sharedExtra.notifications.manager.chkCatPin')
            : t('sharedExtra.notifications.manager.chkCatQr'),
          priority: 'SUCCESS',
          title: t('sharedExtra.notifications.manager.chkTitle', {
            customer: chk.customerName,
            unit: chk.unitNumber,
            group: chk.groupName,
          }),
          body: t('sharedExtra.notifications.manager.chkBody', {
            staff: chk.scannedByName,
            method: isPin
              ? t('sharedExtra.notifications.manager.chkMethodPin')
              : t('sharedExtra.notifications.manager.chkMethodQr'),
            last4: chk.customerPhoneLast4 || '----',
          }),
          metaLabel: t('sharedExtra.notifications.manager.orderMetaShort', { orderId: chk.orderId }),
          timestampLabel: formatRelativeLocalized(chk.scannedAt, isEnglish, t),
          sortTime: Date.parse(chk.scannedAt) || Date.now(),
          icon: isPin ? 'PIN' : 'QR',
          actionLabel: t('sharedExtra.notifications.manager.viewCheckinAction'),
          onAction: () => goLessorTab('QR_CHECKIN'),
        });
      }

      // 3. Unread / Active Customer Conversations
      for (const chat of chatSummaries) {
        if (!chat.lastMessageBody) continue;
        list.push({
          id: `mgr-chat:${chat.id}:${chat.lastMessageAt ?? ''}`,
          category: 'CUSTOMER_CHAT',
          categoryLabel:
            chat.unreadCount > 0
              ? t('sharedExtra.notifications.manager.chatUnreadCat', { count: chat.unreadCount })
              : t('sharedExtra.notifications.manager.chatCat'),
          priority: chat.unreadCount > 0 ? 'URGENT' : 'INFO',
          title: t('sharedExtra.notifications.manager.chatTitle', {
            customer: chat.customerName,
            venue: chat.venueName,
          }),
          body: `"${chat.lastMessageBody}"`,
          metaLabel: chat.customerPhoneLast4
            ? t('sharedExtra.notifications.manager.chatPhoneMeta', { last4: chat.customerPhoneLast4 })
            : t('sharedExtra.notifications.manager.chatRealtimeMeta'),
          timestampLabel: formatRelativeLocalized(chat.lastMessageAt, isEnglish, t),
          sortTime: chat.lastMessageAt ? Date.parse(chat.lastMessageAt) : Date.now(),
          icon: 'CHAT',
          actionLabel: t('sharedExtra.notifications.manager.openInboxAction'),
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
          categoryLabel: t('sharedExtra.notifications.manager.escrowCat'),
          priority: 'INFO',
          title: t('sharedExtra.notifications.manager.escrowTitle', {
            amount: formatVnd(totalEscrowConfirmed),
            count: managedCourts.length,
          }),
          body: t('sharedExtra.notifications.manager.escrowBody'),
          metaLabel: t('sharedExtra.notifications.manager.escrowMeta', {
            active: managedCourts.filter((c) => c.published !== false).length,
            total: managedCourts.length,
          }),
          timestampLabel: t('sharedExtra.notifications.manager.instantUpdate'),
          sortTime: Date.now() - 600_000,
          icon: 'WALLET',
          actionLabel: t('sharedExtra.notifications.manager.openEscrowAction'),
          onAction: () => goLessorTab('ESCROW_WALLET'),
        });
      }

      for (const paused of managedCourts.filter((c) => c.published === false)) {
        list.push({
          id: `mgr-paused:${paused.groupId}`,
          category: 'FINANCE_INVENTORY',
          categoryLabel: t('sharedExtra.notifications.manager.pausedCat'),
          priority: 'URGENT',
          title: t('sharedExtra.notifications.manager.pausedTitle', { group: paused.groupName }),
          body: t('sharedExtra.notifications.manager.pausedBody'),
          metaLabel: t('sharedExtra.notifications.manager.pausedMeta', { count: paused.totalUnits ?? 1 }),
          timestampLabel: t('sharedExtra.notifications.manager.pausedTimestamp'),
          sortTime: Date.now() - 300_000,
          icon: 'VENUE',
          actionLabel: t('sharedExtra.notifications.manager.openInventoryAction'),
          onAction: () => goLessorTab('COURTS_INVENTORY'),
        });
      }
    } else if (activeRole === 'STAFF') {
      // 1. Front-Desk QR / PIN Check-in Queue (Strictly operational — no owner payout exposure)
      for (const ord of venueOrders) {
        if (ord.status === 'CONFIRMED') {
          const isPin = ord.checkinMode === 'PIN_COUNTER' || ord.checkinMode === 'MANUAL';
          const paymentSnippet =
            ord.remainingAtVenue > 0
              ? t('sharedExtra.notifications.staff.collectAtCounter', { amount: formatVnd(ord.remainingAtVenue) })
              : t('sharedExtra.notifications.staff.paidFullOnline');
          const addonPrepSuffix = ord.addOnSummary
            ? t('sharedExtra.notifications.staff.addonPrepSuffix', { summary: ord.addOnSummary })
            : '';
          list.push({
            id: `stf-wait:${ord.reservationId}`,
            category: 'CHECKIN_QUEUE',
            categoryLabel: isPin
              ? t('sharedExtra.notifications.staff.waitCatPin')
              : t('sharedExtra.notifications.staff.waitCatQr'),
            priority: 'URGENT',
            title: t('sharedExtra.notifications.staff.waitTitle', {
              unit: ord.unitNumber,
              group: ord.groupName,
              customer: ord.customerName,
            }),
            body: t('sharedExtra.notifications.staff.waitBody', {
              slot: ord.slotLabel,
              phone: ord.customerPhone,
              payment: paymentSnippet,
              addon: addonPrepSuffix,
            }),
            metaLabel: t('sharedExtra.notifications.staff.waitMeta', {
              orderId: ord.orderId,
              mode: isPin
                ? t('sharedExtra.notifications.staff.pinModeMeta')
                : t('sharedExtra.notifications.staff.qrModeMeta'),
            }),
            timestampLabel: ord.slotLabel,
            sortTime: ord.slotStart ? Date.parse(ord.slotStart) : Date.now(),
            icon: isPin ? 'PIN' : 'QR',
            actionLabel: t('sharedExtra.notifications.staff.openQrDeskAction'),
            onAction: () => goLessorTab('QR_CHECKIN'),
          });
        } else if (ord.status === 'HELD') {
          list.push({
            id: `stf-held:${ord.reservationId}`,
            category: 'LIVE_SHIFT',
            categoryLabel: t('sharedExtra.notifications.staff.heldCat'),
            priority: 'INFO',
            title: t('sharedExtra.notifications.staff.heldTitle', {
              unit: ord.unitNumber,
              group: ord.groupName,
            }),
            body: t('sharedExtra.notifications.staff.heldBody', { slot: ord.slotLabel }),
            metaLabel: t('sharedExtra.notifications.staff.heldMeta', { orderId: ord.orderId }),
            timestampLabel: t('sharedExtra.notifications.staff.heldTimestamp'),
            sortTime: Date.now() - 120_000,
            icon: 'ORDER',
            actionLabel: t('sharedExtra.notifications.staff.viewShiftsAction'),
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
          categoryLabel: t('sharedExtra.notifications.staff.chkCat'),
          priority: 'SUCCESS',
          title: t('sharedExtra.notifications.staff.chkTitle', {
            customer: chk.customerName,
            unit: chk.unitNumber,
          }),
          body: t('sharedExtra.notifications.staff.chkBody', {
            group: chk.groupName,
            staff: chk.scannedByName,
            method: isPin
              ? t('sharedExtra.notifications.staff.chkMethodPin')
              : t('sharedExtra.notifications.staff.chkMethodQr'),
          }),
          metaLabel: t('sharedExtra.notifications.manager.orderMetaShort', { orderId: chk.orderId }),
          timestampLabel: formatRelativeLocalized(chk.scannedAt, isEnglish, t),
          sortTime: Date.parse(chk.scannedAt) || Date.now() - 500_000,
          icon: isPin ? 'PIN' : 'QR',
          actionLabel: t('sharedExtra.notifications.staff.dispatchShiftAction'),
          onAction: () => goLessorTab('LIVE_COURTS'),
        });
      }

      // 3. Customer Chat Requests for Staff
      for (const chat of chatSummaries) {
        if (!chat.lastMessageBody) continue;
        list.push({
          id: `stf-chat:${chat.id}:${chat.lastMessageAt ?? ''}`,
          category: 'CUSTOMER_CHAT',
          categoryLabel:
            chat.unreadCount > 0
              ? t('sharedExtra.notifications.staff.chatUnreadCat', { count: chat.unreadCount })
              : t('sharedExtra.notifications.staff.chatCat'),
          priority: chat.unreadCount > 0 ? 'URGENT' : 'ACTION',
          title: t('sharedExtra.notifications.staff.chatTitle', { customer: chat.customerName }),
          body: `"${chat.lastMessageBody}"`,
          metaLabel: chat.venueName,
          timestampLabel: formatRelativeLocalized(chat.lastMessageAt, isEnglish, t),
          sortTime: chat.lastMessageAt ? Date.parse(chat.lastMessageAt) : Date.now(),
          icon: 'CHAT',
          actionLabel: t('sharedExtra.notifications.staff.openSupportChatAction'),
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
          categoryLabel: t('sharedExtra.notifications.staff.venueOpsCat'),
          priority: ann.severity === 'IMPORTANT' ? 'URGENT' : 'INFO',
          title: ann.title,
          body: ann.summary,
          metaLabel: `${ann.venueName} • ${ann.effectiveWindow}`,
          timestampLabel: formatRelativeLocalized(ann.activeFrom ?? ann.publishedAt, isEnglish, t),
          sortTime: ann.activeFrom ? Date.parse(ann.activeFrom) || Date.now() - 3_600_000 : Date.now() - 3_600_000,
          icon: 'VENUE',
          actionLabel: t('sharedExtra.notifications.staff.viewFloorPlanAction'),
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
            ? t('sharedExtra.notifications.auditor.kycPending')
            : app.status === 'APPROVED'
              ? t('sharedExtra.notifications.auditor.kycApproved')
              : t('sharedExtra.notifications.auditor.kycRejected'),
          priority: isPending ? 'URGENT' : app.status === 'APPROVED' ? 'SUCCESS' : 'INFO',
          title: t('sharedExtra.notifications.auditor.kycTitle', {
            entity: app.legalEntityName,
            venue: app.venueName,
            courts: app.totalCourts,
          }),
          body: t('sharedExtra.notifications.auditor.kycBody', {
            taxCode: app.taxCode,
            bankCode: app.bankCode,
            masked: app.maskedBankAccountNumber,
            holder: app.bankAccountHolder,
            rate: app.acceptedCommissionRate,
            risk: app.riskScore,
          }),
          metaLabel: t('sharedExtra.notifications.auditor.kycMeta', {
            ref: app.referenceCode,
            district: app.district,
            city: app.city,
          }),
          timestampLabel: formatRelativeLocalized(app.createdAt, isEnglish, t),
          sortTime: Date.parse(app.createdAt) || Date.now(),
          icon: 'KYC',
          actionLabel: isPending
            ? t('sharedExtra.notifications.auditor.kycReviewAction')
            : t('sharedExtra.notifications.auditor.kycViewAction'),
          onAction: () => goAdminTab('ADMIN_KYC'),
        });
      }

      // 2. Double-Entry Escrow Ledger Entries
      for (const entry of ledgerEntries.slice(0, 20)) {
        const isRefundOrPayout =
          entry.entryType.includes('REFUND') || entry.entryType.includes('PAYOUT');
        const resSuffix = entry.reservationId
          ? t('sharedExtra.notifications.auditor.ledgerReservationSuffix', {
              id: entry.reservationId.slice(0, 8).toUpperCase(),
            })
          : '';
        list.push({
          id: `aud-led:${entry.entryId}`,
          category: 'LEDGER_ESCROW',
          categoryLabel: t('sharedExtra.notifications.auditor.ledgerCat', {
            direction: entry.direction,
            accountCode: entry.accountCode,
          }),
          priority: isRefundOrPayout ? 'ACTION' : 'INFO',
          title: t('sharedExtra.notifications.auditor.ledgerTitle', {
            entryType: entry.entryType,
            amount: formatVnd(entry.amount),
            tenant: entry.tenantName,
          }),
          body: t('sharedExtra.notifications.auditor.ledgerBody', {
            journal: entry.journalId.slice(0, 8).toUpperCase(),
            accountCode: entry.accountCode,
            direction: entry.direction,
            resSuffix,
          }),
          metaLabel: t('sharedExtra.notifications.auditor.ledgerMeta', {
            entryId: entry.entryId.slice(0, 8).toUpperCase(),
          }),
          timestampLabel: formatRelativeLocalized(entry.occurredAt, isEnglish, t),
          sortTime: Date.parse(entry.occurredAt) || Date.now() - 180_000,
          icon: 'LEDGER',
          actionLabel: t('sharedExtra.notifications.auditor.openLedgerAction'),
          onAction: () => goAdminTab('FINANCE_LEDGER'),
        });
      }

      // 3. Immutable System Audit Trail
      for (const log of auditLogs.slice(0, 15)) {
        list.push({
          id: `aud-log:${log.auditId}`,
          category: 'AUDIT_TRAIL',
          categoryLabel: t('sharedExtra.notifications.auditor.auditCat', {
            role: log.actorRole || 'SYSTEM',
          }),
          priority: log.action.includes('REJECT') || log.action.includes('SUSPEND') ? 'URGENT' : 'INFO',
          title: t('sharedExtra.notifications.auditor.auditTitle', {
            action: log.action,
            actor: log.actorUsername || 'system',
          }),
          body: t('sharedExtra.notifications.auditor.auditBody', {
            entityType: log.entityType,
            entityId: log.entityId.slice(0, 12),
            tenant: log.tenantName || t('sharedExtra.notifications.auditor.auditTenantFallback'),
          }),
          metaLabel: `Audit #${log.auditId.slice(0, 8).toUpperCase()}`,
          timestampLabel: formatRelativeLocalized(log.createdAt, isEnglish, t),
          sortTime: Date.parse(log.createdAt) || Date.now() - 400_000,
          icon: 'AUDIT',
          actionLabel:
            activeRole === 'ACCOUNTANT'
              ? t('sharedExtra.notifications.auditor.openAuditAction')
              : t('sharedExtra.notifications.auditor.openOpsAction'),
          onAction: () => goAdminTab(activeRole === 'ACCOUNTANT' ? 'AUDIT_TRAIL' : 'OPERATIONS'),
        });
      }

      if (activeRole === 'ADMIN') {
        for (const ann of publicAnnouncements.slice(0, 5)) {
          list.push({
            id: `adm-pub:${ann.id}`,
            backendRead: Boolean(ann.read) || readPublicIds.includes(ann.id),
            category: 'VENUE_OPS',
            categoryLabel: t('sharedExtra.notifications.auditor.adminPublicCat'),
            priority: 'INFO',
            title: ann.title,
            body: ann.summary,
            metaLabel: `${ann.venueName} • ${ann.effectiveWindow}`,
            timestampLabel: formatRelativeLocalized(ann.activeFrom ?? ann.publishedAt, isEnglish, t),
            sortTime: ann.activeFrom ? Date.parse(ann.activeFrom) || Date.now() - 3_600_000 : Date.now() - 3_600_000,
            icon: 'VENUE',
            actionLabel: t('sharedExtra.notifications.auditor.viewMarketplaceAction'),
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
          categoryLabel:
            n.category === 'CHAT_MESSAGE'
              ? t('sharedExtra.notifications.acctItem.catChat')
              : t('sharedExtra.notifications.acctItem.catPersonal'),
          priority: n.priority === 'URGENT' ? 'URGENT' : !n.read ? 'ACTION' : 'INFO',
          title: n.title,
          body: n.body,
          metaLabel: n.entityId ? `#${n.entityId.slice(0, 8).toUpperCase()}` : metaTagForRole(activeRole, t),
          timestampLabel: formatRelativeLocalized(n.createdAt, isEnglish, t),
          sortTime: Date.parse(n.createdAt) || Date.now(),
          icon: n.category === 'CHAT_MESSAGE' ? 'CHAT' : 'TICKET',
          actionLabel:
            n.targetPage === 'community'
              ? t('sharedExtra.notifications.acctItem.actionCommunity')
              : t('sharedExtra.notifications.acctItem.actionGovernance'),
          onAction: () => {
            if (n.targetPage === 'news') { if (n.entityId) void openNewsNotification(n.entityId, () => onNavigate('news')); else onNavigate('news'); }
            else if (n.targetPage === 'community') onNavigate('community');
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
    const prefix =
      activeRole === 'MODERATOR'
        ? 'sharedExtra.notifications.roles.MODERATOR'
        : `notifications.roles.${activeRole}`;
    const catIds = ROLE_CATEGORY_IDS[activeRole];
    return {
      badge: t(`${prefix}.badge`),
      heading: t(`${prefix}.heading`),
      subtitle: t(`${prefix}.subtitle`),
      categories: catIds.map((id) => ({
        id,
        label: t(`${prefix}.cat_${id}`),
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
              {t('sharedExtra.notifications.guestBanner.badge')}
            </span>
            <h2 className="text-xl sm:text-2xl font-bold tracking-[-0.02em] text-[#0F172A]">
              {t('sharedExtra.notifications.guestBanner.title')}
            </h2>
            <p className="text-xs sm:text-sm leading-relaxed text-neutral-500">
              {t('sharedExtra.notifications.guestBanner.desc')}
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

