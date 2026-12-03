import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AuthSession,
  BookingCourtAvailability,
  CourtFloorUnit,
  HoldSlotResult,
  MobileModalScreenId,
  MobileTabId,
  MyTicketRecord,
  PriceQuote,
  PublishedListing,
  RoleCode,
  SportTypeItem,
  VenueAnnouncement,
} from '@/types/domain';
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
  const [activeTab, setActiveTabState] = useState<MobileTabId>('home');
  const [previousTab, setPreviousTab] = useState<MobileTabId>('home');
  const [activeModal, setActiveModal] = useState<MobileModalScreenId | null>(null);
  const [returnModal, setReturnModal] = useState<MobileModalScreenId | null>(null);
  const [accountInitialSubTab, setAccountInitialSubTab] = useState<
    'PROFILE' | 'NOTIFICATIONS' | 'SECURITY' | 'RBAC'
  >('PROFILE');

  const [session, setSession] = useState<AuthSession | null>(null);
  const [activeRole, setActiveRole] = useState<RoleCode>('USER');

  const [sports, setSports] = useState<SportTypeItem[]>([]);
  const [listings, setListings] = useState<PublishedListing[]>([]);
  const [catalogueLoading, setCatalogueLoading] = useState<boolean>(true);
  const [backendError, setBackendError] = useState<string | null>(null);

  const [announcements, setAnnouncements] = useState<VenueAnnouncement[]>([]);
  const [selectedSport, setSelectedSport] = useState<string>('ALL');

  const [activeListing, setActiveListing] = useState<PublishedListing | null>(null);
  const [activeSlotStart, setActiveSlotStart] = useState<string>('');
  const [activeDurationSlots, setActiveDurationSlots] = useState<number>(1);
  const [activeQuote, setActiveQuote] = useState<PriceQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoteLoading, setQuoteLoading] = useState<boolean>(false);
  const quoteRequest = useRef(0);

  const [courtAvailability, setCourtAvailability] = useState<BookingCourtAvailability | null>(null);
  const [availabilityLoading, setAvailabilityLoading] = useState<boolean>(false);
  const [selectedUnit, setSelectedUnit] = useState<CourtFloorUnit | null>(null);
  const [holdResult, setHoldResult] = useState<HoldSlotResult | null>(null);
  const [pendingCheckoutReturn, setPendingCheckoutReturn] = useState<boolean>(false);

  const [selectedProviderId, setSelectedProviderId] = useState<string>('');
  const [followedProviderIds, setFollowedProviderIds] = useState<string[]>([]);
  const [activeChatProviderId, setActiveChatProviderId] = useState<string>('');
  const [unreadChatCount, setUnreadChatCount] = useState<number>(0);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState<number>(0);
  const [systemNotice, setSystemNotice] = useState<SystemNotice | null>(null);

  const setActiveTab = useCallback((next: MobileTabId) => {
    setActiveTabState((cur) => {
      if (cur !== next && cur !== 'lessors') {
        setPreviousTab(cur);
      }
      return next;
    });
  }, []);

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
      const [loadedSports, loadedListings, pubAnnouncements] = await Promise.all([
        mobileApiClient.listSportTypes(),
        mobileApiClient.listPublishedListings(),
        mobileApiClient.listPublicAnnouncements().catch(() => ({ items: [], unreadCount: 0 })),
      ]);
      setSports(loadedSports);
      setListings(loadedListings);
      setAnnouncements(pubAnnouncements.items || []);
      setBackendError(null);
      if (loadedListings.length > 0) {
        setActiveListing((prev) =>
          prev
            ? loadedListings.find((l) => l.groupId === prev.groupId) ?? prev
            : loadedListings[0]
        );
        setSelectedProviderId((prev) => prev || loadedListings[0].tenantId);
        setActiveChatProviderId((prev) => prev || loadedListings[0].tenantId);
      }
    } catch (error) {
      setBackendError(
        error instanceof Error ? error.message : i18n.t('notices.loadCatalogueFailed')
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
        mobileApiClient
          .getAccountNotifications(true, 0, 1)
          .catch(() => ({ items: [], unreadCount: 0 })),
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
  }, [notify, setActiveTab]);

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
  }, [refreshCatalogue, refreshInboxBadges, notify, setActiveTab]);

  const activeTenantId = useMemo(() => {
    if (!session) return null;
    const matched = session.roles.find(
      (r) => r.roleCode === activeRole && r.scope === 'TENANT' && r.tenantId
    );
    return matched?.tenantId ?? session.managedProviderId ?? null;
  }, [session, activeRole]);

  const selectCourtSlot = useCallback(
    async (listing: PublishedListing, slotStart: string, durationSlots = 1) => {
      const safeDuration = Math.max(1, durationSlots);
      const request = ++quoteRequest.current;
      setActiveListing(listing);
      setActiveSlotStart(slotStart);
      setActiveDurationSlots(safeDuration);
      setActiveQuote(null);
      setCourtAvailability(null);
      setSelectedUnit(null);
      setHoldResult(null);
      setPendingCheckoutReturn(false);
      setQuoteError(null);
      setQuoteLoading(true);
      setAvailabilityLoading(true);
      try {
        const [quote, avail] = await Promise.all([
          mobileApiClient.getDynamicPriceQuote(listing.groupId, slotStart, safeDuration),
          mobileApiClient
            .getCourtAvailability(listing.groupId, slotStart, safeDuration)
            .catch(() => null),
        ]);
        if (request !== quoteRequest.current) return;
        setActiveQuote({ ...quote, durationSlots: quote.durationSlots ?? safeDuration });
        setCourtAvailability(avail);
        const ttlSec = Math.ceil((Date.parse(quote.expiresAt) - Date.now()) / 1000);
        resetQuoteCountdown(Number.isFinite(ttlSec) ? Math.max(0, ttlSec) : 0);
      } catch (error) {
        if (request === quoteRequest.current) {
          setQuoteError(
            error instanceof Error ? error.message : i18n.t('notices.quoteFailed')
          );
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
      setActiveDurationSlots(1);
      setReturnModal(null);
      if (targetSlot) {
        void selectCourtSlot(listing, targetSlot, 1);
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

  const openLoginModal = useCallback((returnTo?: MobileModalScreenId | null) => {
    setReturnModal(returnTo ?? null);
    setActiveModal('login');
  }, []);

  const closeCurrentModal = useCallback(() => {
    if ((activeModal === 'login' || activeModal === 'chat') && returnModal) {
      const target = returnModal;
      setReturnModal(null);
      setActiveModal(target);
      return;
    }
    setReturnModal(null);
    setActiveModal(null);
  }, [activeModal, returnModal]);

  const openLessorShop = useCallback(
    (providerId: string) => {
      setSelectedProviderId(providerId);
      setReturnModal(null);
      setActiveModal(null);
      setActiveTab('lessors');
    },
    [setActiveTab]
  );

  const openProfileForVerification = useCallback(() => {
    setAccountInitialSubTab('PROFILE');
    setPendingCheckoutReturn(true);
    setReturnModal(null);
    setActiveModal(null);
    setActiveTab('account');
  }, [setActiveTab]);

  const openAccountNotifications = useCallback(() => {
    setAccountInitialSubTab('NOTIFICATIONS');
    setActiveTab('account');
  }, [setActiveTab]);

  const resumeCheckoutFlow = useCallback(() => {
    if (!activeListing) return;
    setPendingCheckoutReturn(false);
    setActiveModal('checkout');
  }, [activeListing]);

  const resumeHeldTicket = useCallback(
    (ticket: MyTicketRecord) => {
      if (!session) return;
      const matchedListing =
        listings.find((l) => l.groupName === ticket.groupName && l.venueName === ticket.venueName) ??
        listings.find((l) => l.groupName === ticket.groupName) ??
        ({
          groupId: 'resumed-group',
          groupCode: 'RESUMED',
          groupName: ticket.groupName,
          tenantId: 'resumed-tenant',
          venueName: ticket.venueName,
          venueAddress: ticket.venueAddress || '',
          city: '',
          district: '',
          sportCode: 'PICKLEBALL',
          sportName: i18n.t('common.sportsCourt'),
          basePrice: ticket.lockedPrice,
          minPrice: ticket.lockedPrice,
          maxPrice: ticket.lockedPrice,
          depositPercent:
            ticket.lockedPrice > 0
              ? Math.round((ticket.depositAmount / ticket.lockedPrice) * 100)
              : 0,
          slotMinutes: 60,
          checkinMode: ticket.checkinMode || 'QR_STAFF',
          provider: {
            providerId: 'resumed-tenant',
            providerName: ticket.venueName,
            badge: i18n.t('common.kycPartner'),
            city: '',
            district: '',
            verified: true,
            yearsPartner: 1,
            responseRatePct: 98,
            responseTimeLabel: i18n.t('common.fastResponseFull'),
            totalManagedCourts: 4,
            commissionRatePct: 10,
            platformGuarantee: i18n.t('common.lockedPolicyNote'),
          },
          upcomingSlots: [],
        } satisfies PublishedListing);

      setActiveListing(matchedListing);
      setSelectedUnit({ id: ticket.unitNumber, unitNumber: ticket.unitNumber });
      setActiveQuote({
        groupId: matchedListing.groupId,
        slotStart: ticket.slotStart,
        slotEnd: ticket.slotEnd,
        currentPrice: ticket.lockedPrice,
        priceLockToken: '',
        tokenJti: ticket.reservationId,
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
      });
      setHoldResult({
        bookingId: ticket.reservationId,
        reservationId: ticket.reservationId,
        unitId: ticket.unitNumber,
        unitNumber: ticket.unitNumber,
        groupId: matchedListing.groupId,
        slotStart: ticket.slotStart,
        slotEnd: ticket.slotEnd,
        userId: session.userId,
        lockedPrice: ticket.lockedPrice,
        depositAmount: ticket.depositAmount,
        status: ticket.status,
        holdExpiresAt: new Date(Date.now() + 600_000).toISOString(),
        qrToken: ticket.qrToken ?? undefined,
      });
      setActiveModal('checkout');
    },
    [listings, session]
  );

  const toggleFollowProvider = useCallback((providerId: string) => {
    setFollowedProviderIds((prev) =>
      prev.includes(providerId) ? prev.filter((id) => id !== providerId) : [...prev, providerId]
    );
  }, []);

  const openChatWithProvider = useCallback(
    (
      providerId: string,
      contextCourt?: PublishedListing,
      returnTo?: MobileModalScreenId | null
    ) => {
      setActiveChatProviderId(providerId);
      if (contextCourt) {
        setActiveListing(contextCourt);
      }
      if (!session) {
        setReturnModal(returnTo ?? 'chat');
        setActiveModal('login');
        return;
      }
      setReturnModal(returnTo ?? null);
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

      const pendingModal = returnModal;
      setReturnModal(null);

      if (resolvedRole !== 'USER' && pendingModal !== 'pricingStudio') {
        setActiveModal(null);
        setActiveTab('portal');
      } else if (pendingModal) {
        setActiveModal(pendingModal);
      } else {
        setActiveModal(null);
      }

      notify(
        'success',
        i18n.t('notices.welcomeMessage', { name: auth.fullName || auth.username }),
        i18n.t('notices.welcomeTitle')
      );
      void refreshInboxBadges(auth);
    },
    [refreshInboxBadges, notify, returnModal, setActiveTab]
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
    [session, setActiveTab]
  );

  const signOut = useCallback(async () => {
    await mobileApiClient.logout();
    await saveStoredSession(null, 'USER');
    setSession(null);
    setActiveRole('USER');
    setHoldResult(null);
    setPendingCheckoutReturn(false);
    setUnreadChatCount(0);
    setUnreadNotificationCount(0);
    setActiveTab('home');
    notify('info', i18n.t('notices.logoutSuccess'));
  }, [notify, setActiveTab]);

  const publishAnnouncement = useCallback(
    (draft: Omit<VenueAnnouncement, 'id' | 'publishedAt'>) => {
      void mobileApiClient
        .publishPlatformAnnouncement(draft)
        .then((created) => {
          setAnnouncements((prev) => [created, ...prev]);
          notify('success', i18n.t('notices.announcementPublished'));
        })
        .catch((err) => {
          notify(
            'warning',
            err instanceof Error ? err.message : i18n.t('notices.announcementPublishFailed')
          );
        });
    },
    [notify]
  );

  const hasActiveCheckoutContext = useMemo(() => {
    if (!activeListing) return false;
    if (
      holdResult &&
      holdResult.status === 'HELD' &&
      Date.parse(holdResult.holdExpiresAt) > Date.now()
    ) {
      return true;
    }
    return Boolean(
      pendingCheckoutReturn && activeQuote && Date.parse(activeQuote.expiresAt) > Date.now()
    );
  }, [activeListing, holdResult, pendingCheckoutReturn, activeQuote]);

  return {
    activeTab,
    previousTab,
    setActiveTab,
    activeModal,
    setActiveModal,
    openLoginModal,
    closeCurrentModal,
    accountInitialSubTab,
    openProfileForVerification,
    openAccountNotifications,
    hasActiveCheckoutContext,
    resumeCheckoutFlow,
    resumeHeldTicket,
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
    activeDurationSlots,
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
