import { newsEventsApi } from '@shared/api/newsEventsApi';
import React, { lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import type {
  AccountTabId,
  AppPageId,
  AuthSession,
  CancelBookingResult,
  CourtServiceOption,
  CourtUnitChoice,
  HoldSlotResult,
  PriceQuote,
  PublishedListing,
  RoleCode,
  SlotListingQuote,
  SportTypeItem,
  VenueAnnouncement,
  VenueProviderInfo,
} from '@shared/types/marketplace';
import {
  applyGalleryMediaToListing,
  marketplaceApi,
  readSavedAuthSession,
  saveAuthSessionToStorage,
} from '@shared/api/marketplaceApi';
import { VENUE_LOCATIONS } from '@shared/data/announcementsData';
import {
  emitNotificationsUpdated,
  NOTIFICATIONS_UPDATED_EVENT,
  useNotificationSocket,
} from '@shared/hooks/useNotificationSocket';
import {
  hydrateListingsWithLessorServices,
  savePersistedLessorServicesForGroup,
} from '@shared/data/courtServicesData';
import { PAGE_NAV_ITEMS, type AdminHeaderTabId } from '@web/layouts/roleNavigationRegistry';
import { WebAppShell } from '@web/layouts/WebAppShell';
import { MobileAppShell } from '@mobile/layouts/MobileAppShell';
import type { LessorPortalTabId } from '@web/roles/lessor/components/LessorPartnerPortal';
import { FloatingChatWidget } from '@shared/components/chat/FloatingChatWidget';
import { HomePage } from '@web/roles/user/pages/HomePage';
import { UserSystemLayout } from '@web/roles/user/layouts/UserSystemLayout';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import type {
  ConnectivityBannerState,
  SystemNotice,
  SystemNoticeKind,
} from '@shared/components/ui/SystemToast';
import { HttpStatusPage } from '@shared/components/ui/HttpStatusPage';
import {
  ApiRequestError,
  describeSystemError,
  emitSystemHttpRecovery,
  subscribeSystemHttpEvents,
} from '@shared/utils/systemMessages';
import i18n from '@shared/i18n';

const CourtsPage = lazy(() =>
  import('@web/roles/user/pages/CourtsPage').then((m) => ({ default: m.CourtsPage }))
);
const UserProfilePage = lazy(() =>
  import('@web/roles/user/pages/UserProfilePage').then((m) => ({ default: m.UserProfilePage }))
);
const CommunityHubPage = lazy(() =>
  import('@web/roles/user/pages/CommunityHubPage').then((m) => ({ default: m.CommunityHubPage }))
);
const LessorShopPage = lazy(() =>
  import('@web/roles/user/pages/LessorShopPage').then((m) => ({ default: m.LessorShopPage }))
);
const AnnouncementsRoutePage = lazy(() =>
  import('@web/roles/user/pages/AnnouncementsRoutePage').then((m) => ({ default: m.AnnouncementsRoutePage }))
);
const NewsPage = lazy(() =>
  import('@web/roles/user/pages/NewsPage').then((m) => ({ default: m.NewsPage }))
);
const RankingsPage = lazy(() =>
  import('@web/roles/user/pages/RankingsPage').then((m) => ({ default: m.RankingsPage }))
);
const CustomerSchedulePage = lazy(() =>
  import('@web/roles/user/pages/CustomerSchedulePage').then((m) => ({ default: m.CustomerSchedulePage }))
);
const CheckoutPage = lazy(() =>
  import('@web/roles/user/pages/CheckoutPage').then((m) => ({ default: m.CheckoutPage }))
);
const PricingPage = lazy(() =>
  import('@web/roles/lessor/pages/PricingPage').then((m) => ({ default: m.PricingPage }))
);
const RolePortalRouter = lazy(() =>
  import('@web/roles/auth/RolePortalRouter').then((m) => ({ default: m.RolePortalRouter }))
);
const LoginPage = lazy(() =>
  import('@web/roles/auth/LoginPage').then((m) => ({ default: m.LoginPage }))
);
const AccountCenterPage = lazy(() =>
  import('@web/roles/user/pages/AccountCenterPage').then((m) => ({ default: m.AccountCenterPage }))
);
const LegalPolicyPage = lazy(() =>
  import('@web/roles/auth/LegalPolicyPage').then((m) => ({ default: m.LegalPolicyPage }))
);

const ROLE_PORTAL_PATH: Partial<Record<RoleCode, string>> = {
  MANAGER: '/portal/lessor',
  STAFF: '/portal/staff',
  ACCOUNTANT: '/portal/accountant',
  ADMIN: '/portal/admin',
  MODERATOR: '/portal/moderator',
};

function resolveProfileIdFromPath(pathname: string): string | null {
  return /^\/profile\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\/?$/i.exec(pathname)?.[1] ?? null;
}

function resolvePageFromPath(pathname: string): AppPageId {
  if (resolveProfileIdFromPath(pathname)) return 'community';
  if (pathname === '/profile' || pathname === '/profile/') return 'community';
  if (pathname === '/login') return 'login';
  if (pathname === '/account') return 'account';
  if (pathname === '/schedule') return 'schedule';
  if (pathname === '/privacy' || pathname === '/privacy/') return 'privacy';
  if (pathname === '/terms' || pathname === '/terms/') return 'terms';
  if (Object.values(ROLE_PORTAL_PATH).includes(pathname)) return 'governance';
  if (pathname === '/lessors' || pathname.startsWith('/lessor/')) return 'lessors';
  const found = PAGE_NAV_ITEMS.find((p) => p.path === pathname);
  return found ? found.id : 'not-found';
}

function resolveProviderIdFromPath(pathname: string): string | null {
  if (pathname.startsWith('/lessor/')) {
    const id = decodeURIComponent(pathname.slice('/lessor/'.length)).trim();
    return id || null;
  }
  return null;
}

export function App() {
  const [currentPage, setCurrentPage] = useState<AppPageId>(() =>
    resolvePageFromPath(window.location.pathname)
  );

  const [viewingProfileId, setViewingProfileId] = useState<string | null>(() =>
    resolveProfileIdFromPath(window.location.pathname)
  );
  const [returnPageFromProfile, setReturnPageFromProfile] = useState<AppPageId>('community');

  const [sports, setSports] = useState<SportTypeItem[]>([]);
  const [listings, setListings] = useState<PublishedListing[]>([]);
  const [catalogueLoadFailed, setCatalogueLoadFailed] = useState(false);
  const [operationNotice, setOperationNotice] = useState<SystemNotice | null>(null);
  const [connectivityBanner, setConnectivityBanner] = useState<ConnectivityBannerState | null>(null);

  const notify = useCallback(
    (
      kind: SystemNoticeKind,
      message: string,
      title?: string,
      extra?: Partial<Omit<SystemNotice, 'id' | 'kind' | 'message' | 'title'>>
    ) => {
      setOperationNotice({
        id: `${Date.now()}-${Math.random()}`,
        kind,
        title,
        message,
        ...extra,
      });
    },
    []
  );

  const publicListings = useMemo(
    () => listings.filter((l) => l.published !== false),
    [listings]
  );

  const [selectedLocationId, setSelectedLocationId] = useState<string>('ALL');
  const [announcements, setAnnouncements] = useState<VenueAnnouncement[]>([]);
  const [readAnnouncementIds, setReadAnnouncementIds] = useState<string[]>([]);

  const [selectedSport, setSelectedSport] = useState<string>('ALL');
  const [checkinFilter, setCheckinFilter] = useState<'ALL' | 'QR_STAFF' | 'PIN_COUNTER' | 'QR_AND_PIN' | 'MANUAL'>('ALL');
  const [activeRole, setActiveRole] = useState<RoleCode>(
    () => readSavedAuthSession()?.activeRole ?? 'USER'
  );

  const [activeListing, setActiveListing] = useState<PublishedListing | null>(null);
  const [activeSlotStart, setActiveSlotStart] = useState<string | null>(null);
  const [activeQuote, setActiveQuote] = useState<PriceQuote | null>(null);
  const [quoteLoading, setQuoteLoading] = useState<boolean>(false);
  const [pickedCourt, setPickedCourt] = useState<{ groupId: string; slotStart: string; court: CourtUnitChoice } | null>(null);
  const [courtAvailabilityRevision, setCourtAvailabilityRevision] = useState(0);
  const selectedCourt = pickedCourt?.groupId === activeListing?.groupId && pickedCourt?.slotStart === activeSlotStart
    ? pickedCourt.court : null;
  const courtPicker = {
    selection: selectedCourt,
    revision: courtAvailabilityRevision,
    onSelect: (court: CourtUnitChoice | null) => {
      setPickedCourt(court && activeListing && activeSlotStart ? { groupId: activeListing.groupId, slotStart: activeSlotStart, court } : null);
    },
  };

  const [holdResult, setHoldResult] = useState<HoldSlotResult | null>(null);
  const [cancelResult, setCancelResult] = useState<CancelBookingResult | null>(null);
  const [busyStep, setBusyStep] = useState<string | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number>(600);

  const [session, setSession] = useState<AuthSession | null>(() => {
    const saved = readSavedAuthSession();
    if (saved?.session?.accessToken) {
      marketplaceApi.setAccessToken(saved.session.accessToken);
      return saved.session;
    }
    return null;
  });
  const [returnPageAfterLogin, setReturnPageAfterLogin] = useState<AppPageId>('home');
  const [chatOpen, setChatOpen] = useState<boolean>(false);

  const [selectedProviderId, setSelectedProviderId] = useState<string | null>(() =>
    resolveProviderIdFromPath(window.location.pathname)
  );
  const [followedProviderIds, setFollowedProviderIds] = useState<string[]>([]);
  const followRequest = useRef(0);
  useEffect(() => {
    const controller = new AbortController();
    const seq = ++followRequest.current;
    setFollowedProviderIds([]);
    if (session?.accessToken && currentPage === 'lessors') {
      newsEventsApi.following(controller.signal).then(ids => {
        if (seq === followRequest.current) setFollowedProviderIds(ids);
      }).catch(() => { if (!controller.signal.aborted) notify('error', i18n.t('news.cup.followError')); });
    }
    return () => { controller.abort(); followRequest.current++; };
  }, [session?.accessToken, currentPage, notify]);
  const [activeChatProviderId, setActiveChatProviderId] = useState<string | null>(null);
  const [chatContextListing, setChatContextListing] = useState<PublishedListing | null>(null);
  const [requestedCourtDetailId, setRequestedCourtDetailId] = useState<string | null>(null);
  const [selectedServiceQuantities, setSelectedServiceQuantities] = useState<
    Record<string, number>
  >({});
  const [lessorTab, setLessorTab] = useState<LessorPortalTabId>('OVERVIEW');
  const [adminTab, setAdminTab] = useState<AdminHeaderTabId>('OPERATIONS');
  const [accountTab, setAccountTab] = useState<AccountTabId>('PAYMENTS');

  const navigateTo = useCallback(
    (page: AppPageId, portalRole: RoleCode = activeRole) => {
      setViewingProfileId(null);
      if (page === 'login' && currentPage !== 'login') {
        setReturnPageAfterLogin(currentPage);
      }
      const targetPath =
        page === 'login'
          ? '/login'
          : page === 'account'
            ? '/account'
            : page === 'privacy'
              ? '/privacy'
              : page === 'terms'
                ? '/terms'
                : page === 'lessors'
                  ? selectedProviderId
                    ? `/lessor/${encodeURIComponent(selectedProviderId)}`
                    : '/lessors'
                  : page === 'governance' && ROLE_PORTAL_PATH[portalRole]
                    ? ROLE_PORTAL_PATH[portalRole]!
                    : (PAGE_NAV_ITEMS.find((p) => p.id === page) ?? PAGE_NAV_ITEMS[0]).path;
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, '', targetPath);
      }
      if (page === 'privacy' || page === 'terms') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      setCurrentPage(page);
    },
    [activeRole, currentPage, selectedProviderId]
  );

  useEffect(() => {
    const onPopState = () => {
      setCurrentPage(resolvePageFromPath(window.location.pathname));
      setViewingProfileId(resolveProfileIdFromPath(window.location.pathname));
      const pid = resolveProviderIdFromPath(window.location.pathname);
      if (pid) setSelectedProviderId(pid);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openUserProfile = useCallback(
    (userId: string, fromPage?: AppPageId) => {
      if (fromPage && fromPage !== 'login') {
        setReturnPageFromProfile(fromPage);
      } else if (!viewingProfileId && currentPage !== 'login') {
        setReturnPageFromProfile(currentPage);
      }
      const path = `/profile/${encodeURIComponent(userId)}`;
      if (window.location.pathname !== path) window.history.pushState({}, '', path);
      setViewingProfileId(userId);
      setCurrentPage('community');
      window.scrollTo({ top: 0, behavior: 'auto' });
    },
    [currentPage, viewingProfileId]
  );

  useEffect(() => {
    const path = window.location.pathname;
    if (path === '/profile' || path === '/profile/') {
      if (session?.userId) {
        openUserProfile(session.userId, 'courts');
      } else {
        navigateTo('login');
      }
      return;
    }
    if (path === '/account' && !session) {
      navigateTo('login');
      return;
    }
    if (!path.startsWith('/portal/')) return;
    if (!session || !session.roles.some((grant) => grant.roleCode === activeRole)) {
      navigateTo('login');
    } else if (ROLE_PORTAL_PATH[activeRole] !== path) {
      navigateTo(activeRole === 'USER' ? 'courts' : 'governance');
    }
  }, [activeRole, currentPage, navigateTo, openUserProfile, session]);

  const tenantId = session?.roles.find(grant => grant.roleCode === activeRole && grant.scope === 'TENANT')?.tenantId;
  const currentQuoteRequest = useRef(0);
  const quoteOwner = useRef<string | undefined>(undefined);

  const selectSlotAndQuote = useCallback(async (listing: PublishedListing, slotStart: string, durationSlots = 1) => {
    const requestId = ++currentQuoteRequest.current;
    setActiveListing(listing);
    setSelectedServiceQuantities({});
    setActiveSlotStart(slotStart);
    setPickedCourt(choice => choice?.groupId === listing.groupId && choice.slotStart === slotStart ? choice : null);
    setActiveQuote(null);
    setQuoteLoading(true);
    setHoldResult(null);
    setCancelResult(null);
    try {
      const { quote } = await marketplaceApi.getPriceQuote(listing, slotStart, durationSlots);
      if (currentQuoteRequest.current !== requestId) return;
      quoteOwner.current = session?.userId;
      setActiveQuote(quote);
      setRemainingSeconds(Math.max(0, Math.ceil((Date.parse(quote.expiresAt) - Date.now()) / 1000)));
      setOperationNotice(null);
      emitSystemHttpRecovery();
    } catch (error) {
      if (currentQuoteRequest.current === requestId) {
        const described = describeSystemError(
          error,
          i18n.t('notices.quoteFailed'),
          i18n.t('notices.quoteFailedTitle')
        );
        notify(described.kind, described.message, described.title, {
          hint: described.hint,
          httpStatus: described.httpStatus,
          errorCode: described.errorCode,
          actionLabel: i18n.t('notices.alertActions.retry'),
          onAction: () => void selectSlotAndQuote(listing, slotStart, durationSlots),
        });
      }
    } finally {
      if (currentQuoteRequest.current === requestId) setQuoteLoading(false);
    }
  }, [session?.userId]);

  const refreshListings = useCallback(async () => {
    const [catalogue, ratingSummaries] = await Promise.all([
      marketplaceApi.checkBackendAndLoadCatalogue(),
      marketplaceApi.getAllRatingSummaries().catch(() => ({} as Record<string, { avgRating: number; totalCount: number }>)),
    ]);
    if (!catalogue.live) throw new Error(i18n.t('notices.catalogueLoadError'));
    const managed = tenantId ? await marketplaceApi.getManagedListings(tenantId) : [];
    const byId = new Map<string, PublishedListing>();
    const withRating = (item: PublishedListing): PublishedListing => {
      const s = ratingSummaries[item.groupId];
      if (!s) {
        return {
          ...item,
          rating: item.avgRating ?? item.rating ?? 0,
          reviewCount: item.reviewCount ?? 0,
        };
      }
      return { ...item, rating: s.avgRating ?? 0, reviewCount: s.totalCount ?? 0 };
    };
    for (const item of catalogue.listings) byId.set(item.groupId, withRating(item));
    for (const item of managed) byId.set(item.groupId, withRating(item));
    const current = [...byId.values()];
    setSports(catalogue.sports);
    setListings(current);
    setCatalogueLoadFailed(false);
    emitSystemHttpRecovery();
    setActiveListing(listing => listing ? (byId.get(listing.groupId) ?? null) : null);
    return current;
  }, [tenantId]);

  useEffect(() => {
    let active = true;
    refreshListings().then(current => {
      const suggested = current.find(item => item.published !== false && item.upcomingSlots.length > 0);
      if (active && suggested && !activeListing) void selectSlotAndQuote(suggested, suggested.upcomingSlots[0].slotStart);
    }).catch(error => {
      if (active) {
        setCatalogueLoadFailed(true);
        const described = describeSystemError(
          error,
          i18n.t('notices.catalogueFailed'),
          i18n.t('notices.catalogueFailedTitle')
        );
        notify(described.kind, described.message, described.title, {
          hint: described.hint,
          httpStatus: described.httpStatus ?? 503,
          errorCode: described.errorCode,
          actionLabel: i18n.t('notices.alertActions.retry'),
          onAction: () => void refreshListings().catch(() => {}),
        });
      }
    });
    return () => { active = false; };
  }, [refreshListings, selectSlotAndQuote, notify]);

  useEffect(() => {
    const onLanguageChanged = () => {
      void refreshListings().catch(() => {});
    };
    i18n.on('languageChanged', onLanguageChanged);
    return () => {
      i18n.off('languageChanged', onLanguageChanged);
    };
  }, [refreshListings]);

  useEffect(() => {
    marketplaceApi.setUnauthorizedHandler(() => {
      marketplaceApi.setAccessToken(null);
      saveAuthSessionToStorage(null, 'USER');
      setSession(null);
      setActiveRole('USER');
      notify(
        'warning',
        i18n.t('notices.sessionExpiredMessage'),
        i18n.t('notices.sessionExpiredTitle'),
        {
          httpStatus: 401,
          errorCode: 'AUTH_SESSION_REQUIRED',
          actionLabel: i18n.t('notices.alertActions.relogin'),
          onAction: () => navigateTo('login'),
        }
      );
    });
    return () => marketplaceApi.setUnauthorizedHandler(null);
  }, [notify, navigateTo]);

  useEffect(() => {
    let restoreTimer: number | null = null;
    const onOffline = () => {
      setConnectivityBanner({
        kind: 'offline',
        httpStatus: 0,
        title: i18n.t('notices.connectivity.offlineTitle'),
        message: i18n.t('notices.connectivity.offlineMessage'),
      });
    };
    const onOnline = () => {
      setConnectivityBanner({
        kind: 'restored',
        httpStatus: 200,
        title: i18n.t('notices.connectivity.onlineTitle'),
        message: i18n.t('notices.connectivity.onlineMessage'),
      });
      if (restoreTimer !== null) window.clearTimeout(restoreTimer);
      restoreTimer = window.setTimeout(() => {
        setConnectivityBanner((prev) => (prev?.kind === 'restored' ? null : prev));
      }, 3200);
      void refreshListings().catch(() => {});
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      onOffline();
    }

    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);

    const unsubscribe = subscribeSystemHttpEvents((event) => {
      if (event.type === 'recovery') {
        setConnectivityBanner((prev) => (prev?.kind === 'degraded' ? null : prev));
        return;
      }
      if (event.status === 502 || event.status === 503 || event.status === 504) {
        setConnectivityBanner({
          kind: 'degraded',
          httpStatus: event.status,
          title: i18n.t('notices.connectivity.degradedTitle'),
          message: event.message || i18n.t('notices.connectivity.degradedMessage'),
        });
        return;
      }
      if (event.status === 429) {
        setConnectivityBanner({
          kind: 'rate_limit',
          httpStatus: 429,
          title: i18n.t('notices.connectivity.rateLimitTitle'),
          message:
            event.retryAfterSeconds != null
              ? i18n.t('notices.connectivity.rateLimitMessage', { seconds: event.retryAfterSeconds })
              : i18n.t('notices.connectivity.rateLimitWait'),
          retryAfterSeconds: event.retryAfterSeconds,
        });
        return;
      }
      if (window.location.pathname !== '/login' && (event.status === 403 || event.status === 408 || event.status >= 500)) {
        const isForbidden = event.status === 403;
        const isTimeout = event.status === 408;
        notify(
          isForbidden ? 'warning' : 'error',
          event.message ||
            i18n.t(
              isForbidden ? 'notices.http403' : isTimeout ? 'notices.http408' : 'notices.http500'
            ),
          i18n.t(
            isForbidden
              ? 'notices.alertTitles.forbidden'
              : isTimeout
                ? 'notices.httpLabels.408'
                : 'notices.alertTitles.network'
          ),
          {
            httpStatus: event.status,
            errorCode: event.code,
            actionLabel: isForbidden
              ? i18n.t('notices.alertActions.backHome')
              : i18n.t('notices.alertActions.retry'),
            onAction: isForbidden
              ? () => navigateTo('home')
              : () => void refreshListings().catch(() => {}),
          }
        );
      }
    });

    return () => {
      if (restoreTimer !== null) window.clearTimeout(restoreTimer);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
      unsubscribe();
    };
  }, [navigateTo, notify, refreshListings]);

  useEffect(() => {
    if (!session?.accessToken) return;
    let active = true;
    marketplaceApi.getCurrentProfile().then(profile => {
      if (!active) return;
      setSession(current => current?.userId === profile.id ? { ...current, roles: profile.roles } : null);
      setActiveRole(current => current === 'USER' || profile.roles.some(grant => grant.roleCode === current)
        ? current : profile.roles[0]?.roleCode ?? 'USER');
    }).catch((err) => {
      if (!active) return;
      if (err instanceof ApiRequestError && (err.status === 401 || err.status === 403)) {
        marketplaceApi.setAccessToken(null);
        saveAuthSessionToStorage(null, 'USER');
        setSession(null);
        setActiveRole('USER');
        notify(
          'warning',
          i18n.t('notices.bootExpiredMessage'),
          i18n.t('notices.sessionExpiredTitle'),
          {
            httpStatus: err.status,
            errorCode: err.code,
            actionLabel: i18n.t('notices.alertActions.relogin'),
            onAction: () => navigateTo('login'),
          }
        );
      } else {
        const described = describeSystemError(
          err,
          i18n.t('notices.authCheckFailedMessage'),
          i18n.t('notices.authCheckFailedTitle')
        );
        notify('warning', described.message, described.title, {
          hint: described.hint,
          httpStatus: described.httpStatus,
          errorCode: described.errorCode,
        });
      }
    });
    return () => { active = false; };
  }, [session?.accessToken, notify]);

  const shouldTickCountdown =
    (currentPage === 'checkout' || Boolean(holdResult)) &&
    !cancelResult &&
    remainingSeconds > 0;

  useEffect(() => {
    if (!shouldTickCountdown) return;
    const timer = window.setInterval(() => {
      setRemainingSeconds((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [shouldTickCountdown]);

  const mm = String(Math.floor(remainingSeconds / 60)).padStart(2, '0');
  const ss = String(remainingSeconds % 60).padStart(2, '0');
  const countdownLabel = remainingSeconds === 0 ? i18n.t('notices.expired') : `${mm}:${ss}`;
  const isHoldExpired = remainingSeconds === 0 && !cancelResult;

  const handleProceedToBooking = () => {
    if (!session) {
      setReturnPageAfterLogin('checkout');
      if (window.location.pathname !== '/login') {
        window.history.pushState({}, '', '/login');
      }
      setCurrentPage('login');
      return;
    }
    navigateTo('checkout');
  };

  const handleHoldSlot = async () => {
    if (!session) {
      handleProceedToBooking();
      return;
    }
    if (!activeListing || !activeQuote || remainingSeconds === 0) return;
    if (quoteOwner.current !== session.userId && activeSlotStart) {
      await selectSlotAndQuote(activeListing, activeSlotStart, activeQuote.durationSlots ?? 1);
      throw new Error(i18n.t('notices.quoteUpdatedHold'));
    }
    setBusyStep('HOLD');
    try {
      const { hold } = await marketplaceApi.holdCourtSlot(activeListing, activeQuote, session.userId, selectedCourt?.id);
      setHoldResult(hold);
      if (hold.holdExpiresAt) {
        setRemainingSeconds(Math.max(0, Math.ceil((Date.parse(hold.holdExpiresAt) - Date.now()) / 1000)));
      }
    } catch (error) {
      setCourtAvailabilityRevision(current => current + 1);
      throw error;
    } finally {
      setBusyStep(null);
    }
  };

  const handleCancelBooking = async (venueInitiated: boolean) => {
    if (!holdResult) return;
    const res = await marketplaceApi.cancelReservation(holdResult, venueInitiated);
    setCancelResult(res);
  };

  const handleResetFlow = () => {
    if (activeListing && activeSlotStart) {
      selectSlotAndQuote(activeListing, activeSlotStart);
    }
  };

  const handleCreateSportType = async (code: string, name: string) => {
    const created = await marketplaceApi.createSportTypeStrict(code, name);
    setSports((prev) =>
      prev.some((s) => s.code === created.code) ? prev : [...prev, created]
    );
  };

  const handleOpenVenueChat = (listing: PublishedListing) => {
    setActiveListing(listing);
    setActiveChatProviderId(listing.provider?.providerId ?? null);
    setChatContextListing(listing);
    setChatOpen(true);
  };

  const handleOpenLessorChat = (providerId: string, contextListing?: PublishedListing) => {
    if (contextListing) {
      setActiveListing(contextListing);
      setChatContextListing(contextListing);
    } else {
      setChatContextListing(null);
    }
    setActiveChatProviderId(providerId);
    setChatOpen(true);
  };

  const handleOpenLessorShop = (providerId: string) => {
    setSelectedProviderId(providerId);
    const targetPath = `/lessor/${encodeURIComponent(providerId)}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    setCurrentPage('lessors');
  };

  const handleToggleFollowProvider = async (providerId: string) => {
    if (!session) { navigateTo('login'); return; }
    const seq = ++followRequest.current;
    const enabled = !followedProviderIds.includes(providerId);
    try {
      const ids = await newsEventsApi.follow(providerId, enabled);
      if (seq !== followRequest.current) return;
      setFollowedProviderIds(ids);
      notify('success', i18n.t(enabled ? 'news.cup.followed' : 'news.cup.unfollowed'));
    } catch {
      if (seq === followRequest.current) notify('error', i18n.t('news.cup.followError'));
    }
  };

  const runVenueWrite = async (write: () => Promise<unknown>, success: string) => {
    try {
      await write();
      emitSystemHttpRecovery();
      notify('success', success);
    } catch (error) {
      const described = describeSystemError(
        error,
        i18n.t('notices.venueWriteFailed'),
        i18n.t('notices.venueWriteFailedTitle')
      );
      notify(described.kind, described.message, described.title, {
        hint: described.hint,
        httpStatus: described.httpStatus,
        errorCode: described.errorCode,
      });
      throw error;
    }
  };

  const handleUpdateListingServices = (groupId: string, services: CourtServiceOption[]) => {
    void runVenueWrite(async () => {
      await marketplaceApi.updateGroupSettings(groupId, { addOnServices: services });
      await refreshListings();
    }, i18n.t('notices.servicesSaved')).catch(() => {});
  };

  const handleClearServices = () => {
    setSelectedServiceQuantities({});
  };

  const handleChangeServiceQuantity = (serviceId: string, nextQty: number) => {
    const safeQty = Math.max(0, nextQty);
    setSelectedServiceQuantities((prev) => {
      const next = { ...prev };
      if (safeQty === 0) {
        delete next[serviceId];
      } else {
        next[serviceId] = safeQty;
      }
      return next;
    });
  };

  const handleSelectCourtFromExternal = (
    listing: PublishedListing,
    preferredSlotStart?: string
  ) => {
    const slot =
      preferredSlotStart ||
      listing.upcomingSlots.find((s) => s.availableCourts > 0)?.slotStart ||
      listing.upcomingSlots[0]?.slotStart;
    if (slot) {
      selectSlotAndQuote(listing, slot);
    } else {
      setActiveListing(listing);
    }
    setRequestedCourtDetailId(listing.groupId);
    navigateTo('courts');
  };

  useNotificationSocket(session?.accessToken);

  const refreshAnnouncements = useCallback(async (signal?: AbortSignal) => {
    try {
      const feed = await marketplaceApi.getAnnouncements(activeRole, undefined, undefined, signal);
      if (signal?.aborted) return;
      setAnnouncements(feed.items);
      setReadAnnouncementIds(feed.items.filter((a) => a.read).map((a) => a.id));
    } catch {
      if (!signal?.aborted) {
        setAnnouncements([]);
      }
    }
  }, [activeRole]);

  useEffect(() => {
    const controller = new AbortController();
    void refreshAnnouncements(controller.signal);
    const handleUpdate = () => void refreshAnnouncements();
    const handleLang = () => void refreshAnnouncements();
    window.addEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdate);
    i18n.on('languageChanged', handleLang);
    return () => {
      controller.abort();
      window.removeEventListener(NOTIFICATIONS_UPDATED_EVENT, handleUpdate);
      i18n.off('languageChanged', handleLang);
    };
  }, [refreshAnnouncements, session?.userId]);

  const handlePublishAnnouncement = async (
    draft: Omit<VenueAnnouncement, 'id' | 'publishedAt'>
  ) => {
    await marketplaceApi.publishAnnouncement({
      tenantId: draft.tenantId ?? null,
      locationId: draft.locationId,
      venueName: draft.venueName,
      city: draft.city,
      targetRoles: draft.targetRoles ?? ['ALL'],
      category: draft.category,
      severity: draft.severity,
      pinned: draft.pinned,
      titleVi: draft.title,
      summaryVi: draft.summary,
      effectiveWindow: draft.effectiveWindow,
      relatedSportCode: draft.relatedSportCode,
      actionLabel: draft.actionLabel,
      actionTargetPage: draft.actionTargetPage,
      expiresAt: draft.expiresAt ?? null,
    });
    await refreshAnnouncements();
    emitNotificationsUpdated();
  };

  const handleBrowseVenueCourts = (venueName: string, sportCode?: string) => {
    const loc = VENUE_LOCATIONS.find((l) => l.venueName === venueName);
    setSelectedLocationId(loc ? loc.locationId : 'ALL');
    setSelectedSport(sportCode ?? 'ALL');
    navigateTo('courts');
  };

  const handleUpdateListingPricing = (groupId: string, patch: {
    basePrice: number; minPrice: number; maxPrice: number; depositPercent: number;
    checkinMode?: import('@shared/types/marketplace').CheckinVerificationMode;
    balancePaymentMode?: import('@shared/types/marketplace').BalancePaymentMode;
    maxAdvanceDays?: number;
    allowNextMonthBooking?: boolean;
    maxDurationHours?: number;
    description?: string;
    specs?: import('@shared/types/marketplace').CourtSpecsInfo;
  }) => {
    void runVenueWrite(async () => {
      await marketplaceApi.updateGroupSettings(groupId, patch);
      const fresh = await refreshListings();
      const listing = fresh.find(item => item.groupId === groupId);
      if (listing && activeListing?.groupId === groupId && activeSlotStart) {
        void selectSlotAndQuote(listing, activeSlotStart, activeQuote?.durationSlots ?? 1);
      }
    }, i18n.t('notices.courtConfigSaved')).catch(() => {});
  };

  const handleToggleListingPublished = (groupId: string) => {
    const listing = listings.find(item => item.groupId === groupId);
    if (!listing) return;
    void runVenueWrite(async () => {
      await marketplaceApi.publishGroup(groupId, listing.published === false);
      await refreshListings();
    }, i18n.t('notices.publishStatusUpdated')).catch(() => {});
  };

  const handleCreateListingSlot = (groupId: string, start: string, end: string) =>
    runVenueWrite(async () => {
      await marketplaceApi.createBusinessSlot(groupId, start, end);
      await refreshListings();
    }, i18n.t('notices.slotCreated'));

  const handleCreateNewListing = async (listing: PublishedListing) => {
    if (!listing.tenantId) throw new Error(i18n.t('notices.tenantPermissionRequired'));
    let createdId: string | undefined;
    await runVenueWrite(async () => {
      createdId = await marketplaceApi.createManagedCourt(listing, listing.tenantId);
      await refreshListings();
    }, i18n.t('notices.draftClusterCreated'));
    return createdId;
  };

  const handleUpdateProviderProfile = (
    _providerId: string, _patch: Partial<Pick<VenueProviderInfo, 'shopSlogan' | 'voucherLabel' | 'responseTimeLabel'>>
  ) => {
    notify('info', i18n.t('notices.promoSaveUnsupported'));
  };

  const handleLogoutSession = () => {
    void marketplaceApi.logout().catch(() => {});
    marketplaceApi.setAccessToken(null);
    saveAuthSessionToStorage(null, 'USER');
    setSession(null);
    setActiveRole('USER');
    notify('info', i18n.t('notices.logoutSuccess'));
  };

  const handleUploadCourtPhoto = async (
    groupId: string,
    file: File,
    caption: string,
    isCover: boolean
  ) => {
    const { item, persistedToBackend } = await marketplaceApi.uploadCourtPhoto(
      groupId,
      file,
      caption,
      isCover
    );

    const updateOne = (listing: PublishedListing): PublishedListing => {
      if (listing.groupId !== groupId) return listing;
      const existingMedia = listing.galleryMedia ?? [];
      const nextMedia = item.isCover
        ? [item, ...existingMedia.map((m) => ({ ...m, isCover: false }))]
        : [...existingMedia, item];
      return applyGalleryMediaToListing(listing, nextMedia);
    };

    setListings((prev) => prev.map(updateOne));
    setActiveListing((prev) => (prev ? updateOne(prev) : prev));
    return { persistedToBackend };
  };

  const handleSetCoverCourtPhoto = async (groupId: string, mediaId: string) => {
    await marketplaceApi.setCoverCourtPhoto(groupId, mediaId);
    const updateOne = (listing: PublishedListing): PublishedListing => {
      if (listing.groupId !== groupId) return listing;
      const existingMedia = listing.galleryMedia ?? [];
      const nextMedia = existingMedia.map((m) => ({
        ...m,
        isCover: m.mediaId === mediaId,
      }));
      return applyGalleryMediaToListing(listing, nextMedia);
    };
    setListings((prev) => prev.map(updateOne));
    setActiveListing((prev) => (prev ? updateOne(prev) : prev));
  };

  const handleDeleteCourtPhoto = async (groupId: string, mediaId: string) => {
    await marketplaceApi.deleteCourtPhoto(groupId, mediaId);
    const updateOne = (listing: PublishedListing): PublishedListing => {
      if (listing.groupId !== groupId) return listing;
      const remaining = (listing.galleryMedia ?? []).filter((m) => m.mediaId !== mediaId);
      if (remaining.length > 0 && !remaining.some((m) => m.isCover)) {
        remaining[0] = { ...remaining[0], isCover: true };
      }
      return applyGalleryMediaToListing(listing, remaining);
    };
    setListings((prev) => prev.map(updateOne));
    setActiveListing((prev) => (prev ? updateOne(prev) : prev));
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen flex flex-col bg-white text-[#0F172A]">
        <WebAppShell
          currentPage={currentPage}
          session={session}
          activeRole={activeRole}
          lessorTab={lessorTab}
          adminTab={adminTab}
          operationNotice={operationNotice}
          onDismissNotice={() => setOperationNotice(null)}
          connectivityBanner={connectivityBanner}
          onRetryConnectivity={() => {
            void refreshListings().catch(() => {});
          }}
          onDismissConnectivity={() => setConnectivityBanner(null)}
          onNavigate={navigateTo}
          onSelectRole={(role) => {
            setActiveRole(role);
            saveAuthSessionToStorage(session, role);
          }}
          onOpenAuthModal={() => navigateTo('login')}
          onLogout={handleLogoutSession}
          onSelectLessorTab={setLessorTab}
          onSelectAdminTab={setAdminTab}
          onOpenPublicShop={handleOpenLessorShop}
          onOpenChatDrawer={() => setChatOpen(true)}
          onOpenAccountCenter={(tab) => {
            if (tab) setAccountTab(tab);
            navigateTo('account');
          }}
          onOpenUserProfile={(userId) =>
            openUserProfile(userId, viewingProfileId ? returnPageFromProfile : currentPage)
          }
          isViewingProfile={Boolean(viewingProfileId && currentPage === 'community')}
          unreadPublicCount={
            session
              ? announcements.filter((a) => !a.read && !readAnnouncementIds.includes(a.id)).length
              : 0
          }
          publicAnnouncements={announcements}
        >
          <AnimatePresence
            mode="wait"
            onExitComplete={() => {
              window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
            }}
          >
            {currentPage === 'home' && (
              <motion.div
                key="page-home"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.34, ease: EXPO_EASE }}
              >
                <UserSystemLayout pageId="home">
                  <HomePage
                    sports={sports}
                    listings={publicListings}
                    locations={VENUE_LOCATIONS}
                    activeQuote={activeQuote}
                    onNavigate={navigateTo}
                    onBrowseSportPage={(sp) => {
                      setSelectedSport(sp);
                      navigateTo('courts');
                    }}
                    onQuickSearch={(sportCode, city) => {
                      setSelectedSport(sportCode);
                      if (city === 'ALL') {
                        setSelectedLocationId('ALL');
                      } else {
                        const loc = VENUE_LOCATIONS.find((l) => l.city === city);
                        setSelectedLocationId(loc ? loc.locationId : 'ALL');
                      }
                      navigateTo('courts');
                    }}
                    onBrowseVenueCourts={(venueName) => handleBrowseVenueCourts(venueName)}
                    onSelectCourt={handleSelectCourtFromExternal}
                    onOpenLessorShop={handleOpenLessorShop}
                  />
                </UserSystemLayout>
              </motion.div>
            )}

            {currentPage === 'courts' && (
              <motion.div
                key="page-courts"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.34, ease: EXPO_EASE }}
              >
                {catalogueLoadFailed && publicListings.length === 0 ? (
                  <HttpStatusPage
                    status={503}
                    onBackHome={() => navigateTo('home')}
                    onRetry={() => void refreshListings().catch(() => {})}
                  />
                ) : (
                <CourtsPage
                  sports={sports}
                  listings={publicListings}
                  locations={VENUE_LOCATIONS}
                  announcements={announcements}
                  activeRole={activeRole}
                  isAuthenticated={Boolean(session)}
                  selectedLocationId={selectedLocationId}
                  onSelectLocationId={setSelectedLocationId}
                  onOpenAnnouncementsPage={() => navigateTo('announcements')}
                  selectedSport={selectedSport}
                  onSelectSport={setSelectedSport}
                  checkinFilter={checkinFilter}
                  onChangeCheckinFilter={setCheckinFilter}
                  activeListing={activeListing}
                  activeSlotStart={activeSlotStart}
                  activeQuote={activeQuote}
                  quoteLoading={quoteLoading}
                  countdownLabel={countdownLabel}
                  onSelectSlot={selectSlotAndQuote}
                  courtPicker={courtPicker}
                  onProceedToHold={handleProceedToBooking}
                  onOpenVenueChat={handleOpenVenueChat}
                  onOpenLessorShop={handleOpenLessorShop}
                  requestedDetailGroupId={requestedCourtDetailId}
                  onClearRequestedDetail={() => setRequestedCourtDetailId(null)}
                  selectedServiceQuantities={selectedServiceQuantities}
                  onChangeServiceQuantity={handleChangeServiceQuantity}
                  onClearServices={handleClearServices}
                  onOpenManageServicesInternal={() => navigateTo('governance')}
                  onUploadCourtPhoto={handleUploadCourtPhoto}
                  onSetCoverCourtPhoto={handleSetCoverCourtPhoto}
                  onDeleteCourtPhoto={handleDeleteCourtPhoto}
                />
                )}
              </motion.div>
            )}

            {currentPage === 'community' && (
              <motion.div
                key="page-community"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.34, ease: EXPO_EASE }}
              >
                {viewingProfileId ? (
                  <UserProfilePage
                    key={viewingProfileId}
                    userId={viewingProfileId}
                    currentUserId={session?.userId ?? null}
                    session={session}
                    onSessionUpdated={(patch) => {
                      setSession((current) => {
                        if (!current) return current;
                        const next = { ...current, ...patch };
                        if (patch.accessToken) {
                          marketplaceApi.setAccessToken(patch.accessToken);
                        }
                        saveAuthSessionToStorage(next, activeRole);
                        return next;
                      });
                    }}
                    onOpenCommunity={() => navigateTo('community')}
                    onBack={() => navigateTo(returnPageFromProfile)}
                    backLabel={
                      returnPageFromProfile === 'community'
                        ? undefined
                        : i18n.t('socialProfile:backPrevious')
                    }
                    onChanged={(value) => {
                      setSession((current) => {
                        if (!current || current.userId !== value.id) return current;
                        const next = { ...current, fullName: value.fullName };
                        saveAuthSessionToStorage(next, activeRole);
                        return next;
                      });
                    }}
                  />
                ) : (
                  <CommunityHubPage
                    session={session}
                    sports={sports}
                    listings={publicListings}
                    onNavigate={navigateTo}
                    onInspectCourt={handleSelectCourtFromExternal}
                    onOpenUserProfile={(uid) => openUserProfile(uid, 'community')}
                  />
                )}
              </motion.div>
            )}

            {currentPage === 'lessors' && (
              <motion.div
                key="page-lessors"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.34, ease: EXPO_EASE }}
              >
                <LessorShopPage
                  listings={publicListings}
                  selectedProviderId={selectedProviderId}
                  followedProviderIds={followedProviderIds}
                  onSelectProviderId={setSelectedProviderId}
                  onToggleFollowProvider={handleToggleFollowProvider}
                  onOpenLessorChat={handleOpenLessorChat}
                  onSelectCourtFromShop={handleSelectCourtFromExternal}
                  onBackToCourts={() => navigateTo('courts')}
                />
              </motion.div>
            )}

            {currentPage === 'announcements' && (
              <motion.div
                key="page-announcements"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.34, ease: EXPO_EASE }}
              >
                <AnnouncementsRoutePage
                  locations={VENUE_LOCATIONS}
                  announcements={announcements}
                  selectedLocationId={selectedLocationId}
                  onSelectLocationId={setSelectedLocationId}
                  readIds={readAnnouncementIds}
                  onMarkRead={(id) => {
                    setReadAnnouncementIds((prev) => (prev.includes(id) ? prev : [...prev, id]));
                    if (session) {
                      void marketplaceApi.markAnnouncementRead(id).then(() => emitNotificationsUpdated()).catch(() => {});
                    }
                  }}
                  onMarkAllRead={() => {
                    setReadAnnouncementIds(announcements.map((a) => a.id));
                    if (session) {
                      void marketplaceApi.markAllAnnouncementsRead().then(() => emitNotificationsUpdated()).catch(() => {});
                    }
                  }}
                  activeRole={activeRole}
                  session={session}
                  onNavigate={navigateTo}
                  onSelectLessorTab={setLessorTab}
                  onSelectAdminTab={setAdminTab}
                  onOpenAccountCenter={(tab) => {
                    if (tab) setAccountTab(tab);
                    navigateTo('account');
                  }}
                  onOpenChatDrawer={() => setChatOpen(true)}
                  onPublishAnnouncement={handlePublishAnnouncement}
                  onBrowseVenueCourts={handleBrowseVenueCourts}
                />
              </motion.div>
            )}

            {currentPage === 'news' && (
              <motion.div
                key="page-news"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.34, ease: EXPO_EASE }}
              >
                <NewsPage key={session?.userId ?? 'guest'}
                  activeRole={activeRole}
                  session={session}
                  onNavigate={navigateTo}
                />
              </motion.div>
            )}

            {currentPage === 'rankings' && (
              <motion.div
                key="page-rankings"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.34, ease: EXPO_EASE }}
              >
                <RankingsPage
                  session={session}
                  onOpenLogin={() => navigateTo('login')}
                  onBrowseCourts={() => navigateTo('courts')}
                  onBrowseVenueCourts={(venueName) => {
                    const matched = listings.find((l) => l.venueName === venueName);
                    if (matched?.provider) {
                      handleOpenLessorShop(matched.provider.providerId);
                    } else {
                      handleBrowseVenueCourts(venueName);
                    }
                  }}
                />
              </motion.div>
            )}

            {currentPage === 'schedule' && (
              <motion.div key="page-schedule" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }} transition={{ duration: 0.26, ease: EXPO_EASE }}>
                <CustomerSchedulePage userId={session?.userId} onLogin={() => navigateTo('login')}
                  onBrowse={() => navigateTo('courts')} onCheckout={() => navigateTo('checkout')} />
              </motion.div>
            )}

            {currentPage === 'checkout' && (
              <motion.div
                key="page-checkout"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.34, ease: EXPO_EASE }}
              >
                <CheckoutPage
                  activeListing={activeListing}
                  activeQuote={activeQuote}
                  activeRole={activeRole}
                  session={session}
                  isHoldExpired={isHoldExpired}
                  venueAnnouncements={announcements}
                  onBackToCourts={() => navigateTo('courts')}
                  onRequireLogin={handleProceedToBooking}
                  onOpenAnnouncementsPage={() => navigateTo('announcements')}
                  holdResult={holdResult}
                  cancelResult={cancelResult}
                  busyStep={busyStep}
                  countdownLabel={countdownLabel}
                  onHoldSlot={handleHoldSlot}
                  courtPicker={courtPicker}
                  onCancelBooking={handleCancelBooking}
                  onResetFlow={handleResetFlow}
                  selectedServiceQuantities={selectedServiceQuantities}
                  onChangeServiceQuantity={handleChangeServiceQuantity}
                />
              </motion.div>
            )}

            {currentPage === 'pricing' && (
              <motion.div
                key="page-pricing"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.34, ease: EXPO_EASE }}
              >
                <PricingPage
                  activeListing={activeListing}
                  activeQuote={activeQuote}
                  listings={listings}
                  session={session}
                  activeRole={activeRole}
                  onSelectListing={(listing) => {
                    const slot = listing.upcomingSlots[0]?.slotStart ?? activeSlotStart;
                    if (slot) selectSlotAndQuote(listing, slot);
                  }}
                  onUpdateListingPricing={handleUpdateListingPricing}
                  onNavigate={navigateTo}
                />
              </motion.div>
            )}

            {currentPage === 'governance' && (
              <motion.div
                key="page-governance"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.34, ease: EXPO_EASE }}
              >
                <RolePortalRouter
                  activeRole={activeRole}
                  onSelectRole={(r) => {
                    setActiveRole(r);
                    saveAuthSessionToStorage(session, r);
                  }}
                  sports={sports}
                  onAddSportDemo={handleCreateSportType}
                  staffChatEnabled={listings.find((listing) => listing.tenantId === tenantId)?.staffChatEnabled ?? false}
                  onToggleStaffChat={() => {
                    if (!tenantId) return;
                    const enabled = listings.find((listing) => listing.tenantId === tenantId)?.staffChatEnabled ?? false;
                    void runVenueWrite(async () => {
                      await marketplaceApi.updateVenue(tenantId, { isStaffChatEnabled: !enabled });
                      await refreshListings();
                    }, i18n.t('notices.chatSettingsSaved')).catch(() => {});
                  }}
                  onOpenChatDrawer={() => setChatOpen(true)}
                  session={session}
                  authModalOpen={false}
                  onCloseAuthModal={() => {}}
                  onAuthenticated={(auth) => {
                    const role = auth.roles?.[0]?.roleCode ?? 'USER';
                    setSession(auth);
                    setActiveRole(role);
                    saveAuthSessionToStorage(auth, role);
                    notify('success', i18n.t('notices.welcomeMessage', { name: auth.fullName || auth.username }), i18n.t('notices.welcomeTitle'));
                  }}
                  onLogout={handleLogoutSession}
                  onOpenInternalLogin={() => navigateTo('login')}
                  onNavigate={navigateTo}
                  onOpenPublicShop={handleOpenLessorShop}
                  lessorTab={lessorTab}
                  onSelectLessorTab={setLessorTab}
                  controlledAdminTab={adminTab}
                  onSelectAdminTab={setAdminTab}
                  listings={listings}
                  onUpdateListingServices={handleUpdateListingServices}
                  onUpdateListingPricing={handleUpdateListingPricing}
                  onToggleListingPublished={handleToggleListingPublished}
                  onCreateListingSlot={handleCreateListingSlot}
                  onCreateNewListing={handleCreateNewListing}
                  onUpdateProviderProfile={handleUpdateProviderProfile}
                  onUploadCourtPhoto={handleUploadCourtPhoto}
                  onPreviewCourt={(listing) => handleSelectCourtFromExternal(listing)}
                />
              </motion.div>
            )}

            {currentPage === 'account' && session && (
              <motion.div
                key="page-account"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.34, ease: EXPO_EASE }}
              >
                <AccountCenterPage
                  session={session}
                  initialTab={accountTab}
                  onSelectTab={setAccountTab}
                  onSessionUpdated={(patch) => {
                    const next = { ...session, ...patch };
                    setSession(next);
                    if (patch.accessToken) {
                      marketplaceApi.setAccessToken(patch.accessToken);
                    }
                    saveAuthSessionToStorage(next, activeRole);
                  }}
                  onLogout={handleLogoutSession}
                  onBackToCourts={() => navigateTo('courts')}
                />
              </motion.div>
            )}

            {(currentPage === 'privacy' || currentPage === 'terms') && (
              <motion.div
                key={`page-${currentPage}`}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.28, ease: EXPO_EASE }}
              >
                <LegalPolicyPage
                  activeDoc={currentPage}
                  onSelectDoc={(doc) => navigateTo(doc)}
                  onBackHome={() => navigateTo('home')}
                />
              </motion.div>
            )}

            {currentPage === 'not-found' && (
              <motion.div
                key="page-not-found"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25, ease: EXPO_EASE }}
              >
                <HttpStatusPage
                  status={404}
                  onBackHome={() => navigateTo('home')}
                  onBrowseCourts={() => navigateTo('courts')}
                />
              </motion.div>
            )}

            {currentPage === 'login' && (
              <motion.div
                key="page-login"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.22, ease: EXPO_EASE }}
              >
                <LoginPage
                  session={session}
                  bookingPendingCourtName={
                    returnPageAfterLogin === 'checkout' && activeListing
                      ? activeListing.groupName
                      : null
                  }
                  onAuthenticated={(auth, preferredRole) => {
                    const resolvedRole = preferredRole ?? auth.roles?.[0]?.roleCode ?? 'USER';
                    setSession(auth);
                    setActiveRole(resolvedRole);
                    saveAuthSessionToStorage(auth, resolvedRole);
                    notify('success', i18n.t('notices.welcomeMessage', { name: auth.fullName || auth.username }), i18n.t('notices.welcomeTitle'));
                    // Automatically direct Lessor / Staff / Accountant / Admin into their Main Command Portal
                    if (resolvedRole !== 'USER' && returnPageAfterLogin !== 'checkout') {
                      navigateTo('governance', resolvedRole);
                    } else {
                      navigateTo(returnPageAfterLogin, resolvedRole);
                    }
                  }}
                  onLogout={handleLogoutSession}
                  onBack={() => navigateTo(returnPageAfterLogin)}
                  onOpenPartnerPortal={() => navigateTo('governance')}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </WebAppShell>

        <MobileAppShell
          currentPage={currentPage}
          session={session}
          activeRole={activeRole}
          lessorTab={lessorTab}
          adminTab={adminTab}
          onSelectLessorTab={setLessorTab}
          onSelectAdminTab={setAdminTab}
          onNavigate={navigateTo}
        />

      {currentPage !== 'login' && (
        <FloatingChatWidget
          open={chatOpen}
          aboveMobileNavigation
          hideTrigger={currentPage === 'governance' && (activeRole === 'STAFF' || activeRole === 'MANAGER')}
          onToggleOpen={setChatOpen}
          activeProviderId={activeChatProviderId}
          onSelectProviderId={setActiveChatProviderId}
          contextListing={chatContextListing ?? activeListing}
          listings={listings}
          activeRole={activeRole}
          session={session}
        />
      )}
    </div>
    </MotionConfig>
  );
}
export default App;
