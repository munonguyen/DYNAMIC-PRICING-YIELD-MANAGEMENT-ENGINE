import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AuthSession,
  BookingCourtAvailability,
  CourtFloorUnit,
  HoldSlotResult,
  MobileModalScreenId,
  MobileTabId,
  PriceQuote,
  PublishedListing,
  RoleCode,
  SportTypeItem,
  VenueAnnouncement,
} from '@/types/domain';
import { SEED_ANNOUNCEMENTS } from '@/data/seedData';
import {
  API_BASE_URL,
  loadStoredSession,
  mobileApiClient,
  saveStoredSession,
} from '@/services/apiClient';
import i18n, { getCurrentMobileLanguage, loadDynamicMobileBundle } from '@/i18n';
import type { SystemNotice, SystemNoticeKind } from '@/components/common/SystemNoticeBanner';
import { MobileApiError } from '@/utils/errorMessages';
import { useCountdown } from './useCountdown';

export function useAppState() {
  const [activeTab, setActiveTab] = useState<MobileTabId>('home');
  const [activeModal, setActiveModal] = useState<MobileModalScreenId | null>(null);

  const [session, setSession] = useState<AuthSession | null>(null);
  const [activeRole, setActiveRole] = useState<RoleCode>('USER');

  const [sports, setSports] = useState<SportTypeItem[]>([]);
  const [listings, setListings] = useState<PublishedListing[]>([]);
  const [catalogueLoading, setCatalogueLoading] = useState<boolean>(true);
  const [backendError, setBackendError] = useState<string | null>(null);

  const [announcements, setAnnouncements] = useState<VenueAnnouncement[]>(SEED_ANNOUNCEMENTS);
  const [selectedSport, setSelectedSport] = useState<string>('ALL');

  const [activeListing, setActiveListing] = useState<PublishedListing | null>(null);
  const [activeSlotStart, setActiveSlotStart] = useState<string>('');
  const [activeQuote, setActiveQuote] = useState<PriceQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteLoading, setQuoteLoading] = useState<boolean>(false);
  const quoteRequest = useRef(0);

  const [courtAvailability, setCourtAvailability] = useState<BookingCourtAvailability | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState<boolean>(false);
  const [selectedUnit, setSelectedUnit] = useState<CourtFloorUnit | null>(null);
  const [holdResult, setHoldResult] = useState<HoldSlotResult | null>(null);

  const [selectedProviderId, setSelectedProviderId] = useState<string>('');
  const [followedProviderIds, setFollowedProviderIds] = useState<string[]>([]);
  const [activeChatProviderId, setActiveChatProviderId] = useState<string>('');
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState<number>(0);
  const [systemNotice, setSystemNotice] = useState<SystemNotice | null>(null);

  const notify = useCallback((kind: SystemNoticeKind, message: string, title?: string) => {
    setSystemNotice({ id: `${Date.now()}-${Math.random()}`, kind, title, message });
  }, []);

  const dismissNotice = useCallback(() => {
    setSystemNotice(null);
  }, []);

  useEffect(() => {
    if (!systemNotice) return;
    const timer = setTimeout(() => setSystemNotice(null), 6500);
    return () => clearTimeout(timer);
  }, [systemNotice]);

  const countdown = useCountdown(600);
  const resetQuoteCountdown = countdown.reset;

  const refreshCatalogue = useCallback(async () => {
    setCatalogueLoading(true);
    try {
      const [loadedSports, loadedListings] = await Promise.all([
        mobileApiClient.listSportTypes(),
        mobileApiClient.listPublishedListings(),
      ]);
      setSports(loadedSports);
      setListings(loadedListings);
      setBackendError(null);
      if (loadedListings.length > 0) {
        setActiveListing((prev) =>
          prev ? loadedListings.find((l) => l.groupId === prev.groupId) ?? loadedListings[0] : loadedListings[0]
        );
        setSelectedProviderId((prev) => prev || loadedListings[0].tenantId);
        setActiveChatProviderId((prev) => prev || loadedListings[0].tenantId);
      }
    } catch (error) {
      setBackendError(
        error instanceof Error ? error.message : 'Không tải được dữ liệu sân từ backend.'
      );
    } finally {
      setCatalogueLoading(false);
    }
  }, []);

  const refreshInboxBadges = useCallback(async (auth: AuthSession | null) => {
    if (!auth) {
      setUnreadChatCount(0);
      setUnreadNotificationCount(0);
      return;
    }
    try {
      const [summaries, notifFeed] = await Promise.all([
        mobileApiClient.listConversationSummaries().catch(() => []),
        mobileApiClient.getAccountNotifications(true, 0, 1).catch(() => ({ items: [], unreadCount: 0 })),
      ]);
      setUnreadChatCount(summaries.reduce((acc, s) => acc + (s.unreadCount || 0), 0));
      setUnreadNotificationCount(notifFeed.unreadCount || 0);
    } catch {
      // keep existing badges
    }
  }, []);

  useEffect(() => {
    mobileApiClient.setUnauthorizedHandler(() => {
      mobileApiClient.setAccessToken(null);
      void saveStoredSession(null, 'USER');
      setSession(null);
      setActiveRole('USER');
      setUnreadChatCount(0);
      setUnreadNotificationCount(0);
      setActiveTab('home');
      notify(
        'warning',
        i18n.t('notices.sessionExpiredMessage'),
        i18n.t('notices.sessionExpiredTitle')
      );
    });
    return () => mobileApiClient.setUnauthorizedHandler(null);
  }, [notify]);

  useEffect(() => {
    void loadDynamicMobileBundle(getCurrentMobileLanguage(), API_BASE_URL);
    const onLanguageChanged = (lng: string) => {
      const normalized = lng?.toLowerCase().startsWith('en') ? 'en' : 'vi';
      void loadDynamicMobileBundle(normalized, API_BASE_URL);
      void refreshCatalogue();
    };
    i18n.on('languageChanged', onLanguageChanged);
    return () => {
      i18n.off('languageChanged', onLanguageChanged);
    };
  }, [refreshCatalogue]);

  useEffect(() => {
    void refreshCatalogue();
    void (async () => {
      const saved = await loadStoredSession();
      if (!saved) return;
      mobileApiClient.setAccessToken(saved.session.accessToken);
      try {
        await mobileApiClient.getCurrentProfile();
        setSession(saved.session);
        setActiveRole(saved.activeRole);
        if (saved.activeRole !== 'USER') {
          setActiveTab('portal');
        }
        void refreshInboxBadges(saved.session);
      } catch (err) {
        if (err instanceof MobileApiError && (err.status === 401 || err.status === 403)) {
          mobileApiClient.setAccessToken(null);
          await saveStoredSession(null, 'USER');
          notify(
            'warning',
            i18n.t('notices.bootExpiredMessage'),
            i18n.t('notices.sessionExpiredTitle')
          );
        } else {
          notify(
            'warning',
            err instanceof Error ? err.message : i18n.t('notices.authCheckFailedMessage'),
            i18n.t('notices.authCheckFailedTitle')
          );
        }
      }
    })();
  }, [refreshCatalogue, refreshInboxBadges, notify]);

  const activeTenantId = useMemo(() => {
    if (!session) return null;
    const matched = session.roles.find(
      (r) => r.roleCode === activeRole && r.scope === 'TENANT' && r.tenantId
    );
    return matched?.tenantId ?? session.managedProviderId ?? null;
  }, [session, activeRole]);

  const selectCourtSlot = useCallback(
    async (listing: PublishedListing, slotStart: string) => {
      const request = ++quoteRequest.current;
      setActiveListing(listing);
      setActiveSlotStart(slotStart);
      setActiveQuote(null);
      setCourtAvailability(null);
      setSelectedUnit(null);
      setHoldResult(null);
      setQuoteError(null);
      setQuoteLoading(true);
      setAvailabilityLoading(true);
      try {
        const [quote, avail] = await Promise.all([
          mobileApiClient.getDynamicPriceQuote(listing.groupId, slotStart),
          mobileApiClient.getCourtAvailability(listing.groupId, slotStart).catch(() => null),
        ]);
        if (request !== quoteRequest.current) return;
        setActiveQuote(quote);
        setCourtAvailability(avail);
        const ttlSec = Math.ceil((Date.parse(quote.expiresAt) - Date.now()) / 1000);
        resetQuoteCountdown(Number.isFinite(ttlSec) ? Math.max(0, ttlSec) : 0);
      } catch (error) {
        if (request === quoteRequest.current) {
          setQuoteError(error instanceof Error ? error.message : 'Chưa lấy được báo giá từ máy chủ.');
        }
      } finally {
        if (request === quoteRequest.current) {
          setQuoteLoading(false);
          setAvailabilityLoading(false);
        }
      }
    },
    [resetQuoteCountdown]
  );

  const openCourtDetail = useCallback(
    (listing: PublishedListing, preferredSlot?: string) => {
      const targetSlot =
        preferredSlot ||
        listing.upcomingSlots.find((s) => s.availableCourts > 0)?.slotStart ||
        listing.upcomingSlots[0]?.slotStart ||
        '';
      setActiveListing(listing);
      if (targetSlot) {
        void selectCourtSlot(listing, targetSlot);
      } else {
        quoteRequest.current += 1;
        setActiveSlotStart('');
        setActiveQuote(null);
        setCourtAvailability(null);
        setSelectedUnit(null);
        setHoldResult(null);
        setQuoteLoading(false);
        setAvailabilityLoading(false);
        setQuoteError(null);
      }
      setActiveModal('courtDetail');
    },
    [selectCourtSlot]
  );

  const openLessorShop = useCallback((providerId: string) => {
    setSelectedProviderId(providerId);
    setActiveModal(null);
    setActiveTab('lessors');
  }, []);

  const toggleFollowProvider = useCallback((providerId: string) => {
    setFollowedProviderIds((prev) =>
      prev.includes(providerId) ? prev.filter((id) => id !== providerId) : [...prev, providerId]
    );
  }, []);

  const openChatWithProvider = useCallback(
    (providerId: string, contextCourt?: PublishedListing) => {
      setActiveChatProviderId(providerId);
      if (contextCourt) {
        setActiveListing(contextCourt);
      }
      if (!session) {
        setActiveModal('login');
        return;
      }
      setActiveModal('chat');
    },
    [session]
  );

  const authenticate = useCallback(
    async (auth: AuthSession, preferredRole?: RoleCode) => {
      const resolvedRole = preferredRole ?? auth.roles?.[0]?.roleCode ?? 'USER';
      setSession(auth);
      setActiveRole(resolvedRole);
      await saveStoredSession(auth, resolvedRole);
      setActiveModal(null);
      if (resolvedRole !== 'USER') {
        setActiveTab('portal');
      }
      notify('success', i18n.t('notices.welcomeMessage', { name: auth.fullName || auth.username }), i18n.t('notices.welcomeTitle'));
      void refreshInboxBadges(auth);
    },
    [refreshInboxBadges, notify]
  );

  const switchRole = useCallback(
    async (nextRole: RoleCode) => {
      if (!session || !session.roles.some((r) => r.roleCode === nextRole)) {
        return;
      }
      setActiveRole(nextRole);
      await saveStoredSession(session, nextRole);
      setActiveTab(nextRole === 'USER' ? 'home' : 'portal');
    },
    [session]
  );

  const signOut = useCallback(async () => {
    await mobileApiClient.logout();
    await saveStoredSession(null, 'USER');
    setSession(null);
    setActiveRole('USER');
    setUnreadChatCount(0);
    setUnreadNotificationCount(0);
    setActiveTab('home');
    notify('info', i18n.t('notices.logoutSuccess'));
  }, [notify]);

  const publishAnnouncement = useCallback(
    (draft: Omit<VenueAnnouncement, 'id' | 'publishedAt'>) => {
      setAnnouncements((prev) => [
        { ...draft, id: `ann-${Date.now()}`, publishedAt: 'Vừa xong' },
        ...prev,
      ]);
    },
    []
  );

  return {
    activeTab,
    setActiveTab,
    activeModal,
    setActiveModal,
    session,
    activeRole,
    activeTenantId,
    sports,
    listings,
    catalogueLoading,
    backendError,
    refreshCatalogue,
    refreshInboxBadges,
    announcements,
    publishAnnouncement,
    selectedSport,
    setSelectedSport,
    activeListing,
    activeSlotStart,
    activeQuote,
    quoteLoading,
    quoteError,
    courtAvailability,
    availabilityLoading,
    selectedUnit,
    setSelectedUnit,
    holdResult,
    setHoldResult,
    selectedProviderId,
    setSelectedProviderId,
    followedProviderIds,
    activeChatProviderId,
    setActiveChatProviderId,
    unreadChatCount,
    unreadNotificationCount,
    systemNotice,
    notify,
    dismissNotice,
    countdown,
    selectCourtSlot,
    openCourtDetail,
    openLessorShop,
    toggleFollowProvider,
    openChatWithProvider,
    authenticate,
    switchRole,
    signOut,
  };
}
