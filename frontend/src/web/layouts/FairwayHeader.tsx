import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ArrowRightLeft,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  CheckCircle2,
  Menu,
  MessageSquare,
  Receipt,
  Scale,
  ShieldCheck,
  Store,
  Ticket,
  UserCheck,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  AnimatePresence,
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
} from 'framer-motion';
import type {
  AccountNotificationItem,
  AccountTabId,
  AppPageId,
  AuthSession,
  MyTicketRecord,
  RoleCode,
  VenueAnnouncement,
} from '@shared/types/marketplace';
import {
  formatSlotWindow,
  formatVnd,
  marketplaceApi,
  type VenueConversationSummary,
} from '@shared/api/marketplaceApi';
import type { LessorPortalTabId } from '@web/roles/lessor/components/LessorPartnerPortal';
import { ArenaPulseLogo } from '@shared/components/ui/ArenaPulseLogo';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { PaymentMethodLogo } from '@shared/components/ui/PaymentMethodLogo';
import { CustomerBalancePayment } from '@web/roles/user/components/CustomerBalancePayment';
import type { BookingPaymentStatus } from '@shared/types/marketplace';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import { MobileHeaderDrawer } from '@mobile/layouts/MobileHeaderDrawer';
import { LanguageSwitcher } from '@shared/components/ui/LanguageSwitcher';
import { NOTIFICATIONS_UPDATED_EVENT } from '@shared/hooks/useNotificationSocket';

export interface PageNavItem {
  id: AppPageId;
  path: string;
  sectionId: string;
  label: string;
  labelEn: string;
}

export const PAGE_NAV_ITEMS: PageNavItem[] = [
  { id: 'home', path: '/', sectionId: 'hero', label: 'Home', labelEn: 'Home' },
  { id: 'courts', path: '/courts', sectionId: 'marketplace', label: 'Book Courts', labelEn: 'Book Courts' },
  { id: 'community', path: '/community', sectionId: 'community', label: 'Community', labelEn: 'Community' },
  { id: 'news', path: '/news', sectionId: 'news', label: 'News', labelEn: 'News' },
  { id: 'announcements', path: '/announcements', sectionId: 'announcements', label: 'Notices', labelEn: 'Notices' },
  { id: 'rankings', path: '/rankings', sectionId: 'rankings', label: 'Rankings', labelEn: 'Rankings' },
  { id: 'schedule', path: '/my-schedule', sectionId: 'my-schedule', label: 'My Schedule', labelEn: 'My Schedule' },
  { id: 'checkout', path: '/checkout', sectionId: 'booking-flow', label: 'Checkout & Passes', labelEn: 'Checkout & Pass' },
  { id: 'pricing', path: '/pricing', sectionId: 'yield-matrix', label: 'Dynamic Pricing', labelEn: 'Dynamic Pricing' },
  { id: 'governance', path: '/governance', sectionId: 'command-center', label: 'Partner With Us', labelEn: 'Partner Portal' },
];

export type AdminHeaderTabId =
  | 'OPERATIONS'
  | 'PARTNER_SETTLEMENT'
  | 'ORDER_REVENUE_SHEET'
  | 'USER_ACCOUNTS'
  | 'LESSOR_INSPECTOR'
  | 'FINANCE_LEDGER'
  | 'GATEWAY_RECON'
  | 'COMMISSION_RULES'
  | 'ADMIN_KYC'
  | 'COMMUNITY_MODERATION'
  | 'AUDIT_TRAIL';

interface InternalNavOption {
  key: string;
  label: string;
  targetPage: AppPageId;
  lessorTab?: LessorPortalTabId;
  adminTab?: AdminHeaderTabId;
}

interface FairwayHeaderProps {
  currentPage: AppPageId;
  onNavigate: (page: AppPageId) => void;
  activeRole: RoleCode;
  onSelectRole: (role: RoleCode) => void;
  session: AuthSession | null;
  onOpenAuthModal: () => void;
  onLogout: () => void;
  lessorTab: LessorPortalTabId;
  onSelectLessorTab: (tab: LessorPortalTabId) => void;
  adminTab: AdminHeaderTabId;
  onSelectAdminTab: (tab: AdminHeaderTabId) => void;
  onOpenPublicShop?: (providerId: string) => void;
  onOpenChatDrawer?: () => void;
  onOpenAccountCenter?: (tab?: AccountTabId) => void;
  onOpenUserProfile?: (userId: string) => void;
  isViewingProfile?: boolean;
  unreadPublicCount?: number;
  publicAnnouncements?: VenueAnnouncement[];
}

export const FairwayHeader: React.FC<FairwayHeaderProps> = ({
  currentPage,
  onNavigate,
  activeRole,
  onSelectRole,
  session,
  onOpenAuthModal,
  onLogout,
  lessorTab,
  onSelectLessorTab,
  adminTab,
  onSelectAdminTab,
  onOpenPublicShop,
  onOpenChatDrawer,
  onOpenAccountCenter,
  onOpenUserProfile,
  isViewingProfile = false,
  unreadPublicCount = 0,
  publicAnnouncements = [],
}) => {
  const { t, i18n } = useTranslation();
  const currentLang = i18n.resolvedLanguage || i18n.language || 'vi';
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [notifHoverOpen, setNotifHoverOpen] = useState(false);
  const [notifPreviewTab, setNotifPreviewTab] = useState<'ALL' | 'CHAT' | 'PERSONAL'>('ALL');
  const notifCloseTimerRef = useRef<number | null>(null);

  const openNotifPreview = () => {
    if (notifCloseTimerRef.current !== null) {
      window.clearTimeout(notifCloseTimerRef.current);
      notifCloseTimerRef.current = null;
    }
    setAccountMenuOpen(false);
    setNotifHoverOpen(true);
  };

  const scheduleCloseNotifPreview = () => {
    if (notifCloseTimerRef.current !== null) {
      window.clearTimeout(notifCloseTimerRef.current);
    }
    notifCloseTimerRef.current = window.setTimeout(() => {
      setNotifHoverOpen(false);
      notifCloseTimerRef.current = null;
    }, 170);
  };
  const [isCompact, setIsCompact] = useState(false);
  const [isRetracted, setIsRetracted] = useState(false);
  const lastScrollYRef = useRef(0);
  const accountMenuRef = useRef<HTMLDivElement | null>(null);

  const { scrollY, scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 220,
    damping: 32,
    restDelta: 0.001,
  });

  useMotionValueEvent(scrollY, 'change', (latest) => {
    const prev = lastScrollYRef.current;
    const delta = latest - prev;
    lastScrollYRef.current = latest;

    // Keep the phone toolbar stable while the page scrolls.
    const phoneViewport = window.matchMedia('(max-width: 767px)').matches;
    const nextCompact = !phoneViewport && latest > 44;
    if (nextCompact !== isCompact) {
      setIsCompact(nextCompact);
    }

    if (phoneViewport || mobileOpen || accountMenuOpen || notifHoverOpen || latest < 140) {
      if (isRetracted) setIsRetracted(false);
      return;
    }

    if (delta > 8 && latest > 300) {
      if (!isRetracted) setIsRetracted(true);
    } else if (delta < -6) {
      if (isRetracted) setIsRetracted(false);
    }
  });

  useEffect(() => {
    setMobileOpen(false);
    setAccountMenuOpen(false);
    setNotifHoverOpen(false);
    setIsRetracted(false);
    setIsCompact(window.innerWidth >= 768 && window.scrollY > 44);
  }, [currentPage, activeRole]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        setAccountMenuOpen(false);
        setNotifHoverOpen(false);
      }
    };
    const onOutsideClick = (e: MouseEvent) => {
      if (accountMenuRef.current && !accountMenuRef.current.contains(e.target as Node)) {
        setAccountMenuOpen(false);
        setNotifHoverOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onOutsideClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onOutsideClick);
    };
  }, []);

  const historyPageSize = 2;
  const [accountTickets, setAccountTickets] = useState<MyTicketRecord[]>([]);
  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null);
  const [historyPage, setHistoryPage] = useState(0);
  const [historyRequest, setHistoryRequest] = useState(0);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [roleAlertCount, setRoleAlertCount] = useState(0);
  const [hoverPreviewItems, setHoverPreviewItems] = useState<
    {
      id: string;
      stream: 'CHAT' | 'PERSONAL';
      tag: string;
      title: string;
      body: string;
      timeLabel: string;
      unread: boolean;
      onClick: () => void;
    }[]
  >([]);

  const [notifRefreshTick, setNotifRefreshTick] = useState(0);

  useEffect(() => {
    const onUpdated = () => setNotifRefreshTick((tick) => tick + 1);
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, onUpdated);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const mapPersonalFeed = (items: AccountNotificationItem[]) =>
      items.slice(0, 4).map((n) => ({
        id: `acct:${n.id}`,
        stream: 'PERSONAL' as const,
        tag: t('header.tagPersonal'),
        title: n.title,
        body: n.body,
        timeLabel: t('header.timeAccount'),
        unread: !n.read,
        onClick: () => {
          setNotifHoverOpen(false);
          onNavigate('announcements');
        },
      }));

    if (!session) {
      setUnreadNotifications(0);
      setRoleAlertCount(0);
      setHoverPreviewItems([]);
      return () => controller.abort();
    }

    const tenantId =
      session.roles.find((r) => r.tenantId)?.tenantId ?? session.managedProviderId ?? null;

    if (activeRole === 'USER') {
      void Promise.all([
        marketplaceApi.getAccountNotifications(false, 0, 6, controller.signal, 'USER').catch(() => null),
        marketplaceApi.listConversationSummaries().catch(() => [] as VenueConversationSummary[]),
      ]).then(([feed, chats]) => {
        if (controller.signal.aborted) return;
        const unreadAcct = feed?.unreadCount ?? 0;
        const unreadChats = chats.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
        setUnreadNotifications(unreadAcct);
        setRoleAlertCount(unreadAcct + unreadChats + unreadPublicCount);

        const chatPreviews = chats
          .filter((c) => Boolean(c.lastMessageBody))
          .slice(0, 3)
          .map((c) => ({
            id: `chat:${c.id}`,
            stream: 'CHAT' as const,
            tag: c.unreadCount > 0 ? t('header.chatNewCount', { count: c.unreadCount }) : t('header.tagChat'),
            title: t('header.chatTitle', { venue: c.venueName }),
            body: c.lastMessageBody || t('header.chatFallbackBody'),
            timeLabel: t('header.timeVenueChat'),
            unread: c.unreadCount > 0,
            onClick: () => {
              setNotifHoverOpen(false);
              if (onOpenChatDrawer) onOpenChatDrawer();
              else onNavigate('announcements');
            },
          }));

        const personalPreviews =
          feed && feed.items.length > 0 ? mapPersonalFeed(feed.items) : [];

        setHoverPreviewItems([...chatPreviews, ...personalPreviews].slice(0, 6));
      });
    } else if ((activeRole === 'MANAGER' || activeRole === 'STAFF') && tenantId) {
      void Promise.all([
        marketplaceApi.getVenueOrders(tenantId).catch(() => []),
        marketplaceApi.listConversationSummaries(tenantId).catch(() => [] as VenueConversationSummary[]),
        marketplaceApi.getAccountNotifications(false, 0, 4, controller.signal, activeRole).catch(() => null),
      ]).then(([orders, chats, acctFeed]) => {
        if (controller.signal.aborted) return;
        const actionableOrders = orders.filter(
          (o) => o.status === 'CONFIRMED' || o.status === 'HELD'
        );
        const unreadChats = chats.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
        const unreadAcct = acctFeed?.unreadCount ?? 0;
        setUnreadNotifications(unreadAcct);
        setRoleAlertCount(actionableOrders.length + unreadChats + unreadAcct);

        const chatPreviews = chats
          .filter((c) => Boolean(c.lastMessageBody))
          .slice(0, 3)
          .map((c) => ({
            id: `vchat:${c.id}`,
            stream: 'CHAT' as const,
            tag: c.unreadCount > 0 ? t('header.chatNewCount', { count: c.unreadCount }) : t('header.tagPlayerChat'),
            title: t('header.playerChatTitle', { name: c.customerName }),
            body: c.lastMessageBody || t('header.playerChatFallbackBody'),
            timeLabel: c.venueName,
            unread: c.unreadCount > 0,
            onClick: () => {
              setNotifHoverOpen(false);
              if (activeRole === 'STAFF' && onOpenChatDrawer) {
                onOpenChatDrawer();
              } else {
                onSelectLessorTab('MESSAGES');
                onNavigate('governance');
              }
            },
          }));

        const orderPreviews = actionableOrders.slice(0, 3).map((ord) => ({
          id: `vord:${ord.reservationId}`,
          stream: 'PERSONAL' as const,
          tag:
            activeRole === 'STAFF'
              ? ord.checkinMode === 'PIN_COUNTER'
                ? t('header.tagAwaitPin')
                : t('header.tagAwaitQr')
              : ord.status === 'HELD'
                ? t('header.tagOnHold')
                : t('header.tagNewBooking'),
          title: `${ord.customerName} • ${ord.unitNumber} (${ord.slotLabel})`,
          body:
            activeRole === 'STAFF'
              ? ord.remainingAtVenue > 0
                ? t('header.staffCollectDesk', {
                    amount: formatVnd(ord.remainingAtVenue),
                    orderId: ord.orderId,
                  })
                : t('header.staffPaidOnline', { orderId: ord.orderId })
              : t('header.mgrOrderBody', {
                  paid: formatVnd(ord.paidEscrow),
                  remaining: formatVnd(ord.remainingAtVenue),
                }),
          timeLabel: ord.orderId,
          unread: true,
          onClick: () => {
            setNotifHoverOpen(false);
            onSelectLessorTab(activeRole === 'STAFF' ? 'QR_CHECKIN' : 'ORDERS_CHECKIN');
            onNavigate('governance');
          },
        }));

        const personalPreviews = acctFeed?.items ? mapPersonalFeed(acctFeed.items.slice(0, 2)) : [];
        setHoverPreviewItems([...chatPreviews, ...orderPreviews, ...personalPreviews].slice(0, 6));
      });
    } else if (activeRole === 'ACCOUNTANT' || activeRole === 'ADMIN') {
      void Promise.all([
        marketplaceApi.listLessorApplicationsStrict().catch(() => []),
        marketplaceApi.fetchAdminLedgerEntriesStrict(undefined, 8).catch(() => []),
        marketplaceApi.getAccountNotifications(false, 0, 4, controller.signal, activeRole).catch(() => null),
      ]).then(([apps, ledger, acctFeed]) => {
        if (controller.signal.aborted) return;
        const pendingKyc = apps.filter((a) => a.status === 'PENDING_REVIEW');
        const unreadAcct = acctFeed?.unreadCount ?? 0;
        setUnreadNotifications(unreadAcct);
        setRoleAlertCount(pendingKyc.length + Math.min(ledger.length, 4) + unreadAcct);

        const kycPreviews = pendingKyc.slice(0, 2).map((app) => ({
          id: `kyc:${app.id}`,
          stream: 'PERSONAL' as const,
          tag: t('header.tagPendingKyc'),
          title: `${app.legalEntityName} (${app.venueName})`,
          body: `${t('header.taxCodePrefix')} ${app.taxCode} • ${app.bankCode} ${app.maskedBankAccountNumber}`,
          timeLabel: app.referenceCode,
          unread: true,
          onClick: () => {
            setNotifHoverOpen(false);
            onSelectAdminTab('ADMIN_KYC');
            onNavigate('governance');
          },
        }));

        const ledgerPreviews = ledger.slice(0, 3).map((entry) => ({
          id: `led:${entry.entryId}`,
          stream: 'PERSONAL' as const,
          tag: t('header.tagLedger', { dir: entry.direction }),
          title: `[${entry.entryType}] ${formatVnd(entry.amount)}`,
          body: `${entry.tenantName} • ${t('header.ledgerAccountPrefix')} ${entry.accountCode}`,
          timeLabel: `#${entry.journalId.slice(0, 6).toUpperCase()}`,
          unread: true,
          onClick: () => {
            setNotifHoverOpen(false);
            onSelectAdminTab('FINANCE_LEDGER');
            onNavigate('governance');
          },
        }));

        const personalPreviews = acctFeed?.items ? mapPersonalFeed(acctFeed.items.slice(0, 2)) : [];
        setHoverPreviewItems([...kycPreviews, ...ledgerPreviews, ...personalPreviews].slice(0, 6));
      });
    } else {
      void marketplaceApi
        .getAccountNotifications(false, 0, 5, controller.signal, activeRole)
        .catch(() => null)
        .then((feed) => {
          if (controller.signal.aborted) return;
          const unreadAcct = feed?.unreadCount ?? 0;
          setUnreadNotifications(unreadAcct);
          setRoleAlertCount(unreadAcct + unreadPublicCount);
          setHoverPreviewItems(feed?.items ? mapPersonalFeed(feed.items) : []);
        });
    }

    return () => controller.abort();
  }, [
    currentLang,
    t,
    session,
    activeRole,
    currentPage,
    unreadPublicCount,
    notifHoverOpen,
    notifRefreshTick,
    publicAnnouncements,
    onNavigate,
    onOpenChatDrawer,
    onSelectLessorTab,
    onSelectAdminTab,
  ]);

  useEffect(() => {
    if (!accountMenuOpen) return;
    const onBalanceUpdated = (event: Event) => {
      const status = (event as CustomEvent<BookingPaymentStatus>).detail;
      setAccountTickets((tickets) =>
        tickets.map((ticket) =>
          status?.reservationId === ticket.reservationId
            ? {
                ...ticket,
                paidOnlineAmount: status.paidAmount,
                remainingAtVenue: status.remainingAtVenue,
                paymentProvider: status.provider,
                providerReference: status.providerReference,
                paidAt: status.verifiedAt,
              }
            : ticket
        )
      );
    };
    window.addEventListener('arenapulse:balance-updated', onBalanceUpdated);
    return () => window.removeEventListener('arenapulse:balance-updated', onBalanceUpdated);
  }, [accountMenuOpen]);

  useEffect(() => {
    setHistoryPage(0);
    if (!accountMenuOpen) return;
    const refreshHistory = () => {
      setHistoryPage(0);
      setHistoryRequest((request) => request + 1);
    };
    window.addEventListener('arenapulse:tickets-updated', refreshHistory);
    return () => window.removeEventListener('arenapulse:tickets-updated', refreshHistory);
  }, [accountMenuOpen, session?.userId]);

  useEffect(() => {
    setAccountTickets([]);
    setExpandedTicketId(null);
    setHistoryError(false);
    setHistoryLoading(false);
    if (!session?.userId || !accountMenuOpen) return;
    const request = new AbortController();
    setHistoryLoading(true);
    Promise.all([
      marketplaceApi.getPaymentHistory(historyPage, historyPageSize, request.signal),
      marketplaceApi.getAccountNotifications(true, 0, 1, request.signal).catch(() => null),
    ])
      .then(([tickets, notifFeed]) => {
        if (!request.signal.aborted) {
          setAccountTickets(tickets);
          if (notifFeed) setUnreadNotifications(notifFeed.unreadCount);
        }
      })
      .catch(() => {
        if (!request.signal.aborted) setHistoryError(true);
      })
      .finally(() => {
        if (!request.signal.aborted) setHistoryLoading(false);
      });
    return () => request.abort();
  }, [session?.userId, accountMenuOpen, historyPage, historyRequest, currentLang]);

  const nativeRole: RoleCode = session?.roles?.[0]?.roleCode ?? 'USER';
  const isInternalWorkspaceMode = Boolean(session && activeRole !== 'USER');
  const canSwitchToInternal = Boolean(session && nativeRole !== 'USER');

  const internalNavOptions: InternalNavOption[] =
    activeRole === 'MANAGER'
      ? [
          {
            key: 'lessor-overview',
            label: t('header.internalNav.overview'),
            targetPage: 'governance',
            lessorTab: 'OVERVIEW',
          },
          {
            key: 'lessor-qr-checkin',
            label: t('header.internalNav.qrCheckin'),
            targetPage: 'governance',
            lessorTab: 'QR_CHECKIN',
          },
          {
            key: 'lessor-orders',
            label: t('header.internalNav.bookings'),
            targetPage: 'governance',
            lessorTab: 'ORDERS_CHECKIN',
          },
          {
            key: 'lessor-live-courts',
            label: t('header.internalNav.todaySlots'),
            targetPage: 'governance',
            lessorTab: 'LIVE_COURTS',
          },
          {
            key: 'lessor-weekly',
            label: t('header.internalNav.weeklySchedule'),
            targetPage: 'governance',
            lessorTab: 'WEEKLY_SCHEDULE',
          },
          {
            key: 'lessor-courts',
            label: t('header.internalNav.courtGroups'),
            targetPage: 'governance',
            lessorTab: 'COURTS_INVENTORY',
          },
          {
            key: 'lessor-addons',
            label: t('header.internalNav.services'),
            targetPage: 'governance',
            lessorTab: 'ADDON_PRODUCTS',
          },
          {
            key: 'lessor-pricing',
            label: t('header.internalNav.pricing'),
            targetPage: 'pricing',
          },
          {
            key: 'lessor-shop',
            label: t('header.internalNav.storefront'),
            targetPage: 'governance',
            lessorTab: 'SHOP_AND_STAFF',
          },
          {
            key: 'lessor-wallet',
            label: t('header.internalNav.settlementWallet'),
            targetPage: 'governance',
            lessorTab: 'ESCROW_WALLET',
          },
          {
            key: 'lessor-community',
            label: t('header.internalNav.community'),
            targetPage: 'community',
          },
        ]
      : activeRole === 'STAFF'
        ? [
            {
              key: 'staff-overview',
              label: t('header.internalNav.overview'),
              targetPage: 'governance',
              lessorTab: 'OVERVIEW',
            },
            {
              key: 'staff-qr-checkin',
              label: t('header.internalNav.qrCheckin'),
              targetPage: 'governance',
              lessorTab: 'QR_CHECKIN',
            },
            {
              key: 'staff-qr',
              label: t('header.internalNav.bookings'),
              targetPage: 'governance',
              lessorTab: 'ORDERS_CHECKIN',
            },
            {
              key: 'staff-live-courts',
              label: t('header.internalNav.todaySlots'),
              targetPage: 'governance',
              lessorTab: 'LIVE_COURTS',
            },
            {
              key: 'staff-weekly',
              label: t('header.internalNav.weeklySchedule'),
              targetPage: 'governance',
              lessorTab: 'WEEKLY_SCHEDULE',
            },
            {
              key: 'staff-courts',
              label: t('header.internalNav.courtGroups'),
              targetPage: 'governance',
              lessorTab: 'COURTS_INVENTORY',
            },
            {
              key: 'staff-community',
              label: t('header.internalNav.community'),
              targetPage: 'community',
            },
          ]
        : activeRole === 'ADMIN'
          ? [
              {
                key: 'admin-ops',
                label: t('header.internalNav.overview'),
                targetPage: 'governance',
                adminTab: 'OPERATIONS',
              },
              {
                key: 'admin-accounts',
                label: t('header.internalNav.accounts'),
                targetPage: 'governance',
                adminTab: 'USER_ACCOUNTS',
              },
              {
                key: 'admin-lessors',
                label: t('header.internalNav.partners'),
                targetPage: 'governance',
                adminTab: 'LESSOR_INSPECTOR',
              },
              {
                key: 'admin-kyc',
                label: t('header.internalNav.kycReview'),
                targetPage: 'governance',
                adminTab: 'ADMIN_KYC',
              },
              {
                key: 'admin-ledger',
                label: t('header.internalNav.ledger'),
                targetPage: 'governance',
                adminTab: 'FINANCE_LEDGER',
              },
              {
                key: 'admin-pricing',
                label: t('header.internalNav.adminPricing'),
                targetPage: 'pricing',
              },
              {
                key: 'admin-moderation',
                label: t('header.internalNav.moderationKyc'),
                targetPage: 'governance',
                adminTab: 'COMMUNITY_MODERATION',
              },
              {
                key: 'admin-community',
                label: t('header.internalNav.community'),
                targetPage: 'community',
              },
            ]
          : activeRole === 'MODERATOR'
            ? [
                {
                  key: 'mod-queue',
                  label: t('header.internalNav.modFull'),
                  targetPage: 'governance',
                },
                {
                  key: 'mod-community',
                  label: t('header.internalNav.community'),
                  targetPage: 'community',
                },
              ]
            : [
                {
                  key: 'acc-ops',
                  label: t('header.internalNav.platformRevenue'),
                  targetPage: 'governance',
                  adminTab: 'OPERATIONS',
                },
                {
                  key: 'acc-settlement',
                  label: t('header.internalNav.partnerSettlement'),
                  targetPage: 'governance',
                  adminTab: 'PARTNER_SETTLEMENT',
                },
                {
                  key: 'acc-orders-vat',
                  label: t('header.internalNav.ordersVat'),
                  targetPage: 'governance',
                  adminTab: 'ORDER_REVENUE_SHEET',
                },
                {
                  key: 'acc-commission',
                  label: t('header.internalNav.commissionRules'),
                  targetPage: 'governance',
                  adminTab: 'COMMISSION_RULES',
                },
                {
                  key: 'acc-ledger',
                  label: t('header.internalNav.ledger'),
                  targetPage: 'governance',
                  adminTab: 'FINANCE_LEDGER',
                },
                {
                  key: 'acc-gateway',
                  label: t('header.internalNav.gatewayKyc'),
                  targetPage: 'governance',
                  adminTab: 'GATEWAY_RECON',
                },
                {
                  key: 'acc-community',
                  label: t('header.internalNav.community'),
                  targetPage: 'community',
                },
              ];

  const handleInternalNavClick = (opt: InternalNavOption) => {
    if (opt.lessorTab) onSelectLessorTab(opt.lessorTab);
    if (opt.adminTab) onSelectAdminTab(opt.adminTab);
    onNavigate(opt.targetPage);
    setMobileOpen(false);
  };

  const isInternalOptionActive = (opt: InternalNavOption): boolean => {
    if (opt.targetPage !== currentPage) return false;
    if (opt.targetPage !== 'governance') return true;
    if (opt.lessorTab) return lessorTab === opt.lessorTab;
    if (opt.adminTab) return adminTab === opt.adminTab;
    return false;
  };

  const customerNavItems = PAGE_NAV_ITEMS.filter(
    (item) =>
      item.id !== 'pricing' &&
      item.id !== 'announcements' &&
      (item.id !== 'checkout' || Boolean(session)) &&
      (item.id !== 'governance' || !session || nativeRole === 'USER')
  ).map((item) => ({
    ...item,
    label: t(`nav.${item.id}`),
  }));

  const handleSwitchToCustomerMode = () => {
    setAccountMenuOpen(false);
    onSelectRole('USER');
    onNavigate('home');
  };

  const handleSwitchBackToInternalMode = () => {
    setAccountMenuOpen(false);
    if (nativeRole !== 'USER') {
      onSelectRole(nativeRole);
      onNavigate('governance');
    }
  };

  return (
    <>
      {isRetracted && (
        <div
          onMouseEnter={() => setIsRetracted(false)}
          className="fixed inset-x-0 top-0 z-50 h-5"
          aria-hidden="true"
        />
      )}

      <motion.header
        initial={false}
        animate={{
          y: isRetracted ? -104 : 0,
          opacity: isRetracted ? 0 : 1,
        }}
        transition={{ duration: 0.36, ease: EXPO_EASE }}
        className={`mobile-site-header fixed inset-x-0 z-50 px-3 sm:px-6 transition-[top] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          isCompact ? 'top-2' : 'top-3'
        } ${isRetracted ? 'pointer-events-none' : 'pointer-events-auto'}`}
      >
        <div
          className={`relative mx-auto overflow-visible rounded-[20px] md:rounded-full border transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            isCompact
              ? 'max-w-[1320px] border-[#16422C]/14 bg-white/92 px-3 py-1.5 sm:px-4 shadow-[0_14px_36px_rgba(15,23,42,0.12)] backdrop-blur-xl'
              : 'max-w-[1440px] border-neutral-200/90 bg-white/96 px-3 py-1.5 sm:px-6 sm:py-2.5 shadow-[0_10px_28px_rgba(15,23,42,0.07)] backdrop-blur-lg'
          }`}
        >
          <div className="flex items-center justify-between gap-1.5 sm:gap-3">
            <button
              type="button"
              onClick={() => onNavigate(isInternalWorkspaceMode ? 'governance' : 'home')}
              className={`flex min-h-11 items-center gap-2 text-left text-[#0F172A] shrink-0 rounded-lg focus:outline-none transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isCompact ? 'scale-[0.94] origin-left' : 'scale-100 origin-left'
              }`}
            >
              <ArenaPulseLogo
                variant="dark"
                size="sm"
                showDomain={!isCompact && !isInternalWorkspaceMode}
              />
              {isInternalWorkspaceMode && (
                <span
                  className={`rounded-full bg-[#16422C]/10 border border-[#16422C]/20 px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[#16422C] ${
                    isCompact ? 'hidden 2xl:inline-flex' : 'hidden lg:inline-flex'
                  }`}
                >
                  {activeRole === 'ADMIN'
                    ? t('header.portalBadgeAdmin')
                    : activeRole === 'ACCOUNTANT'
                      ? t('header.portalBadgeAccountant')
                      : t('header.portalBadgeInternal')}
                </span>
              )}
            </button>

            <nav
              aria-label={
                isInternalWorkspaceMode
                  ? t('header.navAriaInternal')
                  : t('header.navAriaCustomer')
              }
              className={`hidden xl:flex min-w-0 max-w-full items-center gap-0.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden rounded-full border transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                isCompact
                  ? 'bg-[#F3F4F6]/80 border-neutral-200/60 p-0.5'
                  : 'bg-[#F3F4F6] border-neutral-200/70 p-1'
              }`}
            >
              {isInternalWorkspaceMode
                ? internalNavOptions.map((opt) => {
                    const isActive = isInternalOptionActive(opt);
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => handleInternalNavClick(opt)}
                        className={`relative shrink-0 whitespace-nowrap rounded-full text-center font-medium transition-all duration-300 ${
                          isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'
                        } ${
                          isActive
                            ? 'text-white font-semibold'
                            : 'text-neutral-600 hover:text-[#0F172A]'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="internal-header-pill"
                            transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                            className="absolute inset-0 rounded-full bg-[#16422C]"
                          />
                        )}
                        <span className="relative z-10">{opt.label}</span>
                      </button>
                    );
                  })
                : customerNavItems.map((item) => {
                    const isActive =
                      (!isViewingProfile && currentPage === item.id) ||
                      (currentPage === 'lessors' && item.id === 'courts');
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => onNavigate(item.id)}
                        className={`relative shrink-0 whitespace-nowrap rounded-full text-center font-medium transition-all duration-300 ${
                          isCompact ? 'px-2.5 py-1 text-[11.5px]' : 'px-3 py-1.5 text-[12px]'
                        } ${
                          isActive
                            ? 'text-white font-semibold'
                            : 'text-neutral-600 hover:text-[#0F172A]'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="customer-header-pill"
                            transition={{ type: 'spring', stiffness: 400, damping: 34 }}
                            className="absolute inset-0 rounded-full bg-[#16422C]"
                          />
                        )}
                        <span className="relative z-10">{item.label}</span>
                      </button>
                    );
                  })}
            </nav>

            <div className="flex items-center gap-1 sm:gap-2 shrink-0" ref={accountMenuRef}>
              <LanguageSwitcher className="hidden sm:inline-flex" />
              {session && (
                <div
                  className="relative"
                  onMouseEnter={openNotifPreview}
                  onMouseLeave={scheduleCloseNotifPreview}
                >
                  <button
                    type="button"
                    aria-label={t('header.notifAria')}
                    aria-expanded={notifHoverOpen}
                    aria-current={currentPage === 'announcements' ? 'page' : undefined}
                    onFocus={openNotifPreview}
                    onClick={() => {
                      setAccountMenuOpen(false);
                      setMobileOpen(false);
                      setNotifHoverOpen(false);
                      onNavigate('announcements');
                    }}
                    className={`group relative inline-flex h-11 w-11 md:h-9 md:w-9 items-center justify-center rounded-full border transition-all duration-300 cursor-pointer ${
                      currentPage === 'announcements'
                        ? 'border-[#16422C] bg-[#16422C] text-[#E7F7D4] shadow-sm'
                        : isInternalWorkspaceMode
                          ? 'border-[#16422C]/25 bg-[#F4F8F4] text-[#16422C] hover:border-[#16422C] hover:bg-[#E7F7D4]/60'
                          : 'border-neutral-200/95 bg-white text-[#0F172A] hover:border-[#16422C]/50 hover:bg-[#F4F8F4] hover:text-[#16422C]'
                    }`}
                  >
                    <Bell
                      className={`h-4 w-4 transition-transform duration-300 ${
                        currentPage === 'announcements' ? '' : 'group-hover:rotate-12'
                      }`}
                    />
                    {roleAlertCount > 0 && (
                      <span
                        className={`pointer-events-none absolute -right-1 -top-1 flex min-w-[18px] h-[18px] items-center justify-center rounded-full px-1 text-[10px] font-bold tabular-nums ring-2 ring-white ${
                          currentPage === 'announcements'
                            ? 'bg-[#E7F7D4] text-[#16422C]'
                            : 'bg-rose-600 text-white'
                        }`}
                      >
                        {roleAlertCount > 99 ? '99+' : roleAlertCount}
                      </span>
                    )}
                  </button>

                  <AnimatePresence>
                    {notifHoverOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.97 }}
                        transition={{ duration: 0.18, ease: EXPO_EASE }}
                        className="mobile-header-popover absolute right-0 top-full pt-2.5 z-50 w-[340px] sm:w-[396px] max-w-[calc(100vw-1.5rem)]"
                      >
                        <div className="overflow-hidden rounded-[24px] border border-neutral-200/95 bg-white text-xs text-[#0F172A] shadow-[0_24px_60px_rgba(15,23,42,0.18)]">
                          <div className="border-b border-neutral-100 bg-[#F8FBF9] px-4 py-3.5">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <div className="text-[10.5px] font-bold uppercase tracking-wider text-[#16422C]">
                                  {session ? t(`header.roles.${activeRole}`) : t('header.guest')}
                                </div>
                                <div className="mt-0.5 text-sm font-bold text-[#0F172A]">
                                  {t('header.notifCardTitle')}
                                </div>
                              </div>
                              {roleAlertCount > 0 && (
                                <span className="rounded-full bg-rose-600 px-2.5 py-0.5 text-[10.5px] font-bold tabular-nums text-white">
                                  {t('header.newBadge', { count: roleAlertCount })}
                                </span>
                              )}
                            </div>

                            <div className="mt-2.5 grid grid-cols-3 gap-1 rounded-xl bg-white p-1 border border-neutral-200/75">
                              {(
                                [
                                  {
                                    id: 'ALL' as const,
                                    label: t('header.tabAll', { count: hoverPreviewItems.length }),
                                  },
                                  {
                                    id: 'CHAT' as const,
                                    label: t('header.tabChat', {
                                      count: hoverPreviewItems.filter((i) => i.stream === 'CHAT').length,
                                    }),
                                  },
                                  {
                                    id: 'PERSONAL' as const,
                                    label: t('header.tabPersonal', {
                                      count: hoverPreviewItems.filter((i) => i.stream === 'PERSONAL').length,
                                    }),
                                  },
                                ]
                              ).map((tab) => {
                                const active = notifPreviewTab === tab.id;
                                return (
                                  <button
                                    key={tab.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setNotifPreviewTab(tab.id);
                                    }}
                                    className={`rounded-lg px-2 py-1 text-[10.5px] font-semibold transition cursor-pointer ${
                                      active
                                        ? 'bg-[#16422C] text-white'
                                        : 'text-neutral-600 hover:text-[#0F172A]'
                                    }`}
                                  >
                                    {tab.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <div className="max-h-[300px] overflow-y-auto divide-y divide-neutral-100">
                            {(() => {
                              const visible = hoverPreviewItems
                                .filter(
                                  (item) =>
                                    notifPreviewTab === 'ALL' || item.stream === notifPreviewTab
                                )
                                .slice(0, 4);

                              if (visible.length === 0) {
                                return (
                                  <div className="px-4 py-7 text-center text-neutral-500 space-y-1">
                                    <div className="font-semibold text-[#0F172A]">
                                      {notifPreviewTab === 'CHAT'
                                        ? t('header.emptyChat')
                                        : t('header.emptyPersonal')}
                                    </div>
                                    <p className="text-[11px]">{t('header.emptyHint')}</p>
                                  </div>
                                );
                              }

                              return visible.map((item) => (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={item.onClick}
                                  className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-[#F4F8F4] cursor-pointer ${
                                    item.unread ? 'bg-[#F4F8F4]/45' : 'bg-white'
                                  }`}
                                >
                                  <span
                                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
                                      item.stream === 'CHAT'
                                        ? 'border-[#0E4F7E]/25 bg-[#E6F1F8] text-[#0E4F7E]'
                                        : 'border-[#16422C]/20 bg-[#F4F8F4] text-[#16422C]'
                                    }`}
                                  >
                                    {item.stream === 'CHAT' ? (
                                      <MessageSquare className="h-3.5 w-3.5" />
                                    ) : (
                                      <Bell className="h-3.5 w-3.5" />
                                    )}
                                  </span>

                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span
                                        className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                                          item.stream === 'CHAT'
                                            ? 'bg-[#E6F1F8] text-[#0E4F7E]'
                                            : 'bg-[#E7F7D4] text-[#16422C]'
                                        }`}
                                      >
                                        {item.tag}
                                      </span>
                                      <span className="truncate text-[10px] text-neutral-400 tabular-nums">
                                        {item.timeLabel}
                                      </span>
                                    </div>

                                    <div className="mt-1 flex items-center gap-1.5">
                                      {item.unread && (
                                        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-rose-600" />
                                      )}
                                      <span className="truncate font-bold text-[#0F172A]">
                                        {item.title}
                                      </span>
                                    </div>

                                    <p className="mt-0.5 line-clamp-1 text-[11px] text-neutral-600">
                                      {item.body}
                                    </p>
                                  </div>
                                </button>
                              ));
                            })()}
                          </div>

                          <div className="border-t border-neutral-100 bg-[#F8FAFC] p-3">
                            <button
                              type="button"
                              onClick={() => {
                                setNotifHoverOpen(false);
                                setAccountMenuOpen(false);
                                onNavigate('announcements');
                              }}
                              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#16422C] px-4 py-2.5 text-xs font-bold text-white shadow-2xs hover:bg-[#0F172A] transition cursor-pointer"
                            >
                              <span>{t('header.viewAllNotifs')}</span>
                              <span aria-hidden="true">→</span>
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )}

              {session ? (
                <div className="relative">
                  <button
                    type="button"
                    aria-expanded={accountMenuOpen}
                    aria-label={session.fullName}
                    onClick={() => setAccountMenuOpen((v) => !v)}
                    className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1 sm:gap-2 rounded-full border px-1.5 py-1 sm:px-3 sm:py-1.5 text-left transition ${
                      isInternalWorkspaceMode
                        ? 'border-[#16422C]/25 bg-[#F4F8F4] text-[#0F172A] hover:border-[#16422C]'
                        : 'border-neutral-200 bg-white text-[#0F172A] hover:border-[#16422C]'
                    }`}
                  >
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#16422C] text-[11px] font-bold text-[#E7F7D4]">
                      {session.fullName.charAt(0).toUpperCase()}
                    </span>
                    <span className="hidden sm:inline max-w-[130px] 2xl:max-w-[190px] truncate text-xs font-semibold text-[#0F172A]">
                      {session.fullName}
                    </span>
                    <span
                      className={`hidden sm:inline-flex rounded-full px-1.5 py-0.5 text-[9.5px] sm:px-2 sm:text-[10px] font-bold ${
                        activeRole === 'MANAGER'
                          ? 'bg-[#E7F7D4] text-[#16422C]'
                          : activeRole === 'ADMIN'
                            ? 'bg-amber-100 text-amber-900'
                            : activeRole === 'USER'
                              ? 'bg-neutral-100 text-neutral-700'
                              : 'bg-[#E6F1F8] text-[#0E4F7E]'
                      }`}
                    >
                      <span className="sm:hidden">
                        {activeRole === 'ACCOUNTANT'
                          ? 'KT'
                          : activeRole === 'MODERATOR'
                            ? 'MOD'
                            : activeRole === 'MANAGER'
                              ? 'MGR'
                              : activeRole === 'USER'
                                ? t('header.roleShortUser')
                                : activeRole}
                      </span>
                      <span className="hidden sm:inline max-w-[120px] truncate">{t(`common.roles.${activeRole}`)}</span>
                    </span>
                    <span className="text-[10px] text-neutral-400" aria-hidden="true">
                      ▾
                    </span>
                  </button>

                  <AnimatePresence>
                    {accountMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 8, scale: 0.97 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 6, scale: 0.97 }}
                        transition={{ duration: 0.2, ease: EXPO_EASE }}
                        className="mobile-header-popover absolute right-0 mt-2.5 w-[340px] sm:w-[400px] max-w-[calc(100vw-1.5rem)] max-h-[82vh] overflow-y-auto rounded-[24px] border border-neutral-200/95 bg-white p-4 text-xs text-[#0F172A] shadow-[0_24px_60px_rgba(15,23,42,0.18)] z-50"
                      >
                        <div className="border-b border-neutral-100 pb-3">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#16422C]">
                              {t(`common.roles.${activeRole}`)}
                            </span>
                            <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold text-neutral-600">
                              @{session.username}
                            </span>
                          </div>
                          <div className="mt-1 text-sm font-bold text-[#0F172A]">
                            {session.fullName}
                          </div>
                          <div className="text-[11px] text-neutral-500">{session.email}</div>
                        </div>

                        {canSwitchToInternal && (
                          <div className="my-3 rounded-2xl border border-[#16422C]/20 bg-[#F4F8F4] p-2.5 space-y-2">
                            <div className="text-[10.5px] font-semibold text-neutral-600">
                              {t('header.switchWorkspace')}
                            </div>
                            {isInternalWorkspaceMode ? (
                              <button
                                type="button"
                                onClick={handleSwitchToCustomerMode}
                                className="flex w-full items-center justify-between rounded-xl bg-white border border-neutral-200 px-3 py-2 font-semibold text-[#0F172A] hover:border-[#16422C] transition"
                              >
                                <span className="inline-flex items-center gap-2">
                                  <ArrowRightLeft className="h-3.5 w-3.5 text-neutral-500" />
                                  {t('header.switchToUser')}
                                </span>
                                <span className="text-[10px] text-neutral-400">
                                  {t('header.browseAndBook')}
                                </span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={handleSwitchBackToInternalMode}
                                className="flex w-full items-center justify-between rounded-xl bg-[#16422C] px-3 py-2 font-bold text-white hover:bg-[#0F172A] transition"
                              >
                                <span className="inline-flex items-center gap-2">
                                  <Zap className="h-3.5 w-3.5 text-[#E7F7D4]" />
                                  {t('header.openInternalPortal', { role: nativeRole })}
                                </span>
                                <span className="text-[10px] text-[#E7F7D4]">
                                  {t('header.manage')}
                                </span>
                              </button>
                            )}
                          </div>
                        )}

                        <div className="my-2.5 space-y-2">
                          <button type="button" onClick={() => {setAccountMenuOpen(false);onOpenUserProfile?.(session.userId);}} className="flex w-full items-center justify-between rounded-2xl border border-[#16422C]/25 bg-[#F4F8F4] px-3.5 py-2.5 text-left text-[#16422C] hover:bg-[#E7F7D4]/70">
                            <span className="inline-flex items-center gap-2 font-bold"><UserCheck className="h-4 w-4"/>{t('header.myProfileTitle')}</span><span className="text-[11px] font-semibold">{t('header.openArrow')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setAccountMenuOpen(false);
                              if (onOpenAccountCenter) {
                                onOpenAccountCenter('PAYMENTS');
                              } else {
                                onNavigate('account');
                              }
                            }}
                            className="flex w-full items-center justify-between rounded-2xl bg-[#0F172A] px-3.5 py-2.5 text-left text-white shadow-xs hover:bg-[#16422C] transition cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-2 font-bold">
                              <UserCheck className="h-4 w-4 text-[#E7F7D4]" />
                              {t('header.accountCenterTitle')}
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              {unreadNotifications > 0 && (
                                <span className="rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                  {unreadNotifications}
                                </span>
                              )}
                              <span className="text-[11px] text-[#E7F7D4]">
                                {t('header.openArrow')}
                              </span>
                            </span>
                          </button>

                          <div className="grid grid-cols-3 gap-1.5">
                            {(
                              [
                                ['BOOKINGS', t('header.quickBookingsQr'), Ticket],
                                ['NOTIFICATIONS', t('header.quickNotices'), Bell],
                                ['PROFILE', t('header.quickProfileOtp'), ShieldCheck],
                              ] as const
                            ).map(([tabId, label, Icon]) => (
                              <button
                                key={tabId}
                                type="button"
                                onClick={() => {
                                  setAccountMenuOpen(false);
                                  onOpenAccountCenter?.(tabId);
                                }}
                                className="inline-flex items-center justify-center gap-1 rounded-xl border border-neutral-200 bg-[#F8FAFC] px-2 py-1.5 text-[10.5px] font-semibold text-[#0F172A] hover:border-[#16422C]/50 hover:bg-[#F4F8F4] transition cursor-pointer"
                              >
                                <Icon className="h-3 w-3 text-[#16422C]" />
                                <span className="truncate">{label}</span>
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-1 py-1">
                          {isInternalWorkspaceMode ? (
                            <>
                              {activeRole === 'MANAGER' && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAccountMenuOpen(false);
                                      onSelectLessorTab('OVERVIEW');
                                      onNavigate('governance');
                                    }}
                                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-medium hover:bg-[#F8FAFC]"
                                  >
                                    <span className="inline-flex items-center gap-2.5">
                                      <BarChart3 className="h-4 w-4 text-[#16422C]" />
                                      {t('header.shortcutRevenueQr')}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAccountMenuOpen(false);
                                      onSelectLessorTab('COURTS_INVENTORY');
                                      onNavigate('governance');
                                    }}
                                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-medium hover:bg-[#F8FAFC]"
                                  >
                                    <span className="inline-flex items-center gap-2.5">
                                      <Building2 className="h-4 w-4 text-[#16422C]" />
                                      {t('header.shortcutCourtGroups')}
                                    </span>
                                  </button>
                                  {session.managedProviderId && onOpenPublicShop && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setAccountMenuOpen(false);
                                        onOpenPublicShop(session.managedProviderId!);
                                      }}
                                      className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-medium hover:bg-[#F8FAFC]"
                                    >
                                      <span className="inline-flex items-center gap-2.5">
                                        <Store className="h-4 w-4 text-[#0E4F7E]" />
                                        {t('header.shortcutPublicStorefront')}
                                      </span>
                                      <span className="text-neutral-400">↗</span>
                                    </button>
                                  )}
                                </>
                              )}
                              {(activeRole === 'ADMIN' || activeRole === 'ACCOUNTANT') && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAccountMenuOpen(false);
                                      onSelectAdminTab('OPERATIONS');
                                      onNavigate('governance');
                                    }}
                                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-medium hover:bg-[#F8FAFC]"
                                  >
                                    <span className="inline-flex items-center gap-2.5">
                                      <BarChart3 className="h-4 w-4 text-[#16422C]" />
                                      {t('header.shortcutPlatformOverview')}
                                    </span>
                                  </button>
                                  {activeRole === 'ADMIN' && (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setAccountMenuOpen(false);
                                          onSelectAdminTab('USER_ACCOUNTS');
                                          onNavigate('governance');
                                        }}
                                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-medium hover:bg-[#F8FAFC]"
                                      >
                                        <span className="inline-flex items-center gap-2.5">
                                          <Users className="h-4 w-4 text-[#0E4F7E]" />
                                          {t('header.shortcutSystemAccounts')}
                                        </span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setAccountMenuOpen(false);
                                          onSelectAdminTab('LESSOR_INSPECTOR');
                                          onNavigate('governance');
                                        }}
                                        className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-medium hover:bg-[#F8FAFC]"
                                      >
                                        <span className="inline-flex items-center gap-2.5">
                                          <ShieldCheck className="h-4 w-4 text-[#0E4F7E]" />
                                          {t('header.shortcutPartnerOversight')}
                                        </span>
                                      </button>
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAccountMenuOpen(false);
                                      onSelectAdminTab('ADMIN_KYC');
                                      onNavigate('governance');
                                    }}
                                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-medium hover:bg-[#F8FAFC]"
                                  >
                                    <span className="inline-flex items-center gap-2.5">
                                      <CheckCircle2 className="h-4 w-4 text-[#16422C]" />
                                      {t('header.shortcutKycQueue')}
                                    </span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAccountMenuOpen(false);
                                      onSelectAdminTab('FINANCE_LEDGER');
                                      onNavigate('governance');
                                    }}
                                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-medium hover:bg-[#F8FAFC]"
                                  >
                                    <span className="inline-flex items-center gap-2.5">
                                      <Scale className="h-4 w-4 text-[#0F172A]" />
                                      {t('header.shortcutDoubleEntryLedger')}
                                    </span>
                                  </button>
                                </>
                              )}
                              {onOpenChatDrawer && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAccountMenuOpen(false);
                                    onOpenChatDrawer();
                                  }}
                                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-medium hover:bg-[#F8FAFC]"
                                >
                                  <span className="inline-flex items-center gap-2.5">
                                    <MessageSquare className="h-4 w-4 text-neutral-600" />
                                    {t('header.shortcutSupportChat')}
                                  </span>
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setAccountMenuOpen(false);
                                  onNavigate('schedule');
                                }}
                                className="flex w-full items-center rounded-xl px-3 py-2 text-left font-medium hover:bg-[#F8FAFC]"
                              >
                                <span className="inline-flex items-center gap-2.5">
                                  <CalendarDays className="h-4 w-4 text-[#16422C]" />
                                  {t('header.shortcutMySchedule')}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setAccountMenuOpen(false);
                                  onNavigate('checkout');
                                }}
                                className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-medium hover:bg-[#F8FAFC]"
                              >
                                <span className="inline-flex items-center gap-2.5">
                                  <Ticket className="h-4 w-4 text-[#16422C]" />
                                  {t('header.shortcutMyQrPasses')}
                                </span>
                              </button>
                              {nativeRole === 'USER' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAccountMenuOpen(false);
                                    onNavigate('governance');
                                  }}
                                  className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-medium hover:bg-[#F8FAFC]"
                                >
                                  <span className="inline-flex items-center gap-2.5">
                                    <Building2 className="h-4 w-4 text-[#0E4F7E]" />
                                    {t('header.shortcutApplyPartner')}
                                  </span>
                                </button>
                              )}
                            </>
                          )}
                        </div>

                        <div className="mt-2 border-t border-neutral-100 pt-3 space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#0E4F7E]">
                              <Receipt className="h-3.5 w-3.5" />
                              {t('header.recentTx', { count: accountTickets.length })}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setAccountMenuOpen(false);
                                onOpenAccountCenter?.('PAYMENTS');
                              }}
                              className="text-[10.5px] font-semibold text-[#16422C] underline cursor-pointer"
                            >
                              {t('header.viewAllArrow')}
                            </button>
                          </div>

                          {historyLoading ? (
                            <p role="status" className="text-xs text-neutral-600">
                              {t('header.loadingTx')}
                            </p>
                          ) : historyError ? (
                            <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-rose-700">
                              {t('header.txLoadError')}
                              <button
                                type="button"
                                className="underline"
                                onClick={() => setHistoryRequest((request) => request + 1)}
                              >
                                {t('header.retry')}
                              </button>
                            </div>
                          ) : accountTickets.length === 0 ? (
                            <div className="rounded-xl bg-[#F8FAFC] border border-neutral-200/60 px-3 py-2.5 text-[11px] text-neutral-500">
                              {historyPage === 0 ? t('header.noTxYet') : t('header.noMoreTx')}
                            </div>
                          ) : (
                            <div className="max-h-56 overflow-y-auto space-y-2 pr-0.5">
                              {accountTickets.map((ticket) => {
                                const isExpanded = expandedTicketId === ticket.reservationId;
                                const isCancelled = ticket.status === 'CANCELLED';
                                const statusLabel = t(`header.ticketStatus.${ticket.status}`, {
                                  defaultValue: ticket.status,
                                });
                                return (
                                  <div
                                    key={ticket.reservationId}
                                    className="rounded-2xl border border-neutral-200/80 bg-[#F8FAFC] p-2.5 transition hover:border-[#0E4F7E]/30"
                                  >
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedTicketId(isExpanded ? null : ticket.reservationId)
                                      }
                                      className="flex w-full items-center justify-between gap-2.5 text-left cursor-pointer"
                                    >
                                      <div className="flex items-center gap-2.5 min-w-0">
                                        <PaymentMethodLogo code={ticket.paymentProvider} size={28} decorative={false} />
                                        <div className="min-w-0">
                                          <div className="font-bold text-[#0F172A] truncate">
                                            {ticket.groupName} • {ticket.unitNumber}
                                          </div>
                                          <div className="text-[10px] text-neutral-500 truncate">
                                            {formatSlotWindow(ticket.slotStart, ticket.slotEnd)}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="text-right shrink-0">
                                        <div className="font-bold tabular-nums text-[#0F172A]">
                                          {formatVnd(ticket.paidOnlineAmount)}
                                        </div>
                                        <span
                                          className={`inline-block rounded-full px-1.5 py-0.5 text-[9.5px] font-bold ${
                                            isCancelled
                                              ? 'bg-rose-100 text-rose-700'
                                              : 'bg-emerald-50 text-emerald-700'
                                          }`}
                                        >
                                          {statusLabel}
                                        </span>
                                      </div>
                                    </button>

                                    {isExpanded && !isCancelled && (ticket.qrToken || ticket.checkinPinCode) && (
                                      <div className="mt-2.5 flex items-center gap-3 border-t border-neutral-200/80 pt-2.5 bg-white rounded-xl p-2.5">
                                        {ticket.qrToken && (
                                          <QRCodeSVG
                                            value={ticket.qrToken}
                                            size={68}
                                            marginSize={1}
                                            className="shrink-0 rounded-lg border border-neutral-100"
                                          />
                                        )}
                                        <div className="min-w-0 space-y-1 text-[10.5px]">
                                          <div className="font-bold text-[#16422C]">
                                            {t('header.entryPassUnit', { unit: ticket.unitNumber })}
                                          </div>
                                          {ticket.providerReference && (
                                            <div className="text-neutral-500 font-mono truncate">
                                              {t('header.txnRefPrefix')} {ticket.providerReference}
                                            </div>
                                          )}
                                          {ticket.checkinPinCode && (
                                            <div className="font-mono font-bold text-[#0E4F7E]">
                                              PIN: {ticket.checkinPinCode}
                                            </div>
                                          )}
                                          <div className="text-neutral-500">
                                            {t('header.remainingLabel')}{' '}
                                            <strong>{formatVnd(ticket.remainingAtVenue)}</strong>
                                          </div>
                                        </div>
                                      </div>
                                    )}
                                    {isExpanded &&
                                      ticket.status === 'CONFIRMED' &&
                                      ticket.remainingAtVenue === 0 &&
                                      ticket.paidOnlineAmount > 0 && (
                                        <p
                                          className="mt-2 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800"
                                          role="status"
                                        >
                                          {t('header.paidInFull')}
                                        </p>
                                      )}
                                    {isExpanded && ticket.status === 'CONFIRMED' && ticket.remainingAtVenue > 0 && (
                                      <CustomerBalancePayment key={ticket.reservationId} reservationId={ticket.reservationId} />
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                          {(historyPage > 0 || accountTickets.length === historyPageSize) && (
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <button
                                type="button"
                                disabled={historyLoading || historyPage === 0}
                                className="underline disabled:opacity-40"
                                onClick={() => setHistoryPage((page) => page - 1)}
                              >
                                {t('header.prevPage')}
                              </button>
                              <span>{t('header.pageLabel', { page: historyPage + 1 })}</span>
                              <button
                                type="button"
                                disabled={historyLoading || accountTickets.length < historyPageSize}
                                className="underline disabled:opacity-40"
                                onClick={() => setHistoryPage((page) => page + 1)}
                              >
                                {t('header.nextPage')}
                              </button>
                            </div>
                          )}
                        </div>

                        <div className="mt-2 border-t border-neutral-100 pt-2">
                          <button
                            type="button"
                            onClick={() => {
                              setAccountMenuOpen(false);
                              onLogout();
                            }}
                            className="flex w-full items-center justify-center rounded-xl bg-rose-50 py-2 font-semibold text-rose-700 hover:bg-rose-100 transition"
                          >
                            {t('nav.logout')}
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                <ActionButton
                  variant="outline"
                  size="sm"
                  onClick={onOpenAuthModal}
                  className={`min-h-11 px-3 py-2 text-xs sm:px-4 sm:py-1.5 sm:text-xs transition-all duration-300 ${
                    isCompact ? 'sm:py-1.5 sm:text-[11.5px]' : ''
                  }`}
                >
                  {t('nav.login')}
                </ActionButton>
              )}

              {!isInternalWorkspaceMode && currentPage !== 'schedule' && (
                <ActionButton
                  variant="ink"
                  size="sm"
                  arrow="up-right"
                  arrowBadge={!isCompact}
                  onClick={() => {
                    if (currentPage === 'courts') {
                      if (!session) {
                        onOpenAuthModal();
                      } else {
                        onNavigate('checkout');
                      }
                    } else {
                      onNavigate('courts');
                    }
                  }}
                  className={`hidden sm:inline-flex transition-all duration-300 ${
                    isCompact ? 'py-1.5 text-[11.5px]' : ''
                  }`}
                >
                  {currentPage === 'courts'
                    ? session
                      ? t('nav.checkoutCta')
                      : t('nav.loginToBook')
                    : t('nav.courts')}
                </ActionButton>
              )}

              <button
                type="button"
                aria-label={mobileOpen ? t('nav.closeMenuAria') : t('nav.openMenuAria')}
                onClick={() => setMobileOpen((v) => !v)}
                aria-expanded={mobileOpen}
                aria-controls="mobile-header-navigation"
                className={`inline-flex h-10 w-10 items-center justify-center gap-1.5 xl:hidden rounded-full border text-xs font-semibold transition-colors sm:h-auto sm:w-auto sm:min-h-11 sm:px-3.5 sm:py-2 ${
                  mobileOpen
                    ? 'border-[#16422C] bg-[#16422C] text-white'
                    : 'border-neutral-200 bg-white text-neutral-800 hover:border-[#16422C]'
                }`}
              >
                {mobileOpen ? (
                  <X className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Menu className="h-4 w-4" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">
                  {mobileOpen ? t('nav.closeMenu') : t('nav.menu')}
                </span>
              </button>
            </div>
          </div>

          <motion.div
            style={{ scaleX: smoothProgress }}
            className={`pointer-events-none absolute bottom-0 left-6 right-6 h-[2px] origin-left rounded-full bg-gradient-to-r from-[#16422C] via-emerald-500 to-[#84CC16] transition-opacity duration-300 ${
              isCompact ? 'opacity-85' : 'opacity-0'
            }`}
            aria-hidden="true"
          />
        </div>

        <MobileHeaderDrawer
          open={mobileOpen}
          isInternalWorkspaceMode={isInternalWorkspaceMode}
          internalOptions={internalNavOptions.map((opt) => ({
            key: opt.key,
            label: opt.label,
            active: isInternalOptionActive(opt),
            onSelect: () => handleInternalNavClick(opt),
          }))}
          customerNavItems={customerNavItems}
          currentPage={currentPage}
          session={session}
          onNavigate={onNavigate}
          onOpenAuthModal={onOpenAuthModal}
        />
      </motion.header>
    </>
  );
};
