import React, { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useAppState } from '@/hooks/useAppState';
import { SafeScreen } from '@/components/common/SafeScreen';
import { AppHeader } from '@/components/common/AppHeader';
import { PulseDot, ScreenTransition } from '@/components/common/MotionPrimitives';
import { SystemNoticeBanner } from '@/components/common/SystemNoticeBanner';
import { MobileTabBar } from '@/navigation/MobileTabBar';
import { HomeScreen } from '@/screens/HomeScreen';
import { CourtsScreen } from '@/screens/CourtsScreen';
import { ScheduleTicketsScreen } from '@/screens/ScheduleTicketsScreen';
import { LessorShopScreen } from '@/screens/LessorShopScreen';
import { CommunityScreen } from '@/screens/CommunityScreen';
import { AccountCenterScreen } from '@/screens/AccountCenterScreen';
import { UserSocialProfilePanel } from '@/components/profile/UserSocialProfilePanel';
import '@/i18n/socialProfile';
import { CourtDetailScreen } from '@/screens/CourtDetailScreen';
import { CheckoutScreen } from '@/screens/CheckoutScreen';
import { ChatScreen } from '@/screens/ChatScreen';
import { PricingStudioScreen } from '@/screens/PricingStudioScreen';
import { LoginScreen } from '@/screens/LoginScreen';
import { LessorPortalScreen } from '@/screens/LessorPortalScreen';
import { StaffPortalScreen } from '@/screens/StaffPortalScreen';
import { AccountantPortalScreen } from '@/screens/AccountantPortalScreen';
import { AdminPortalScreen } from '@/screens/AdminPortalScreen';
import { ModeratorPortalScreen } from '@/screens/ModeratorPortalScreen';
import { COLORS, RADII, SPACING } from '@/theme';

export const RootNavigator: React.FC = () => {
  const { t } = useTranslation();
  const app = useAppState();
  const [visitingProfileId, setVisitingProfileId] = useState<string | null>(null);
  const isAuthenticated = Boolean(app.session);

  return (
    <SafeScreen>
      <AppHeader
        title="ArenaPulse"
        activeRole={app.activeRole}
        userName={app.session?.fullName || app.session?.username || null}
        isAuthenticated={isAuthenticated}
        unreadChatCount={app.unreadChatCount}
        unreadNotificationCount={app.unreadNotificationCount}
        onPressBrand={() => app.setActiveTab('home')}
        onOpenNotifications={() => {
          if (isAuthenticated) {
            app.openAccountNotifications();
          } else {
            app.setActiveTab('community');
          }
        }}
        onOpenChat={() => {
          if (!isAuthenticated) {
            app.openLoginModal('chat');
          } else {
            app.setActiveModal('chat');
          }
        }}
        onOpenAuth={() =>
          isAuthenticated ? app.setActiveTab('account') : app.openLoginModal(null)
        }
      />

      <SystemNoticeBanner notice={app.systemNotice} onDismiss={app.dismissNotice} />

      {/* Persistent Active Hold / Pending Checkout Return Bar */}
      {app.activeModal === null && app.hasActiveCheckoutContext && app.activeListing ? (
        <Pressable onPress={app.resumeCheckoutFlow} style={styles.resumeHoldBanner}>
          <PulseDot color={COLORS.mint} size={6} />
          <View style={{ flex: 1 }}>
            <Text style={styles.resumeHoldTitle} numberOfLines={1}>
              {app.holdResult
                ? t('root.resumingHold', {
                    unit: app.holdResult.unitNumber,
                    group: app.activeListing.groupName,
                  })
                : t('root.resumingBooking', { group: app.activeListing.groupName })}
            </Text>
            <Text style={styles.resumeHoldSub}>{t('root.resumingHint')}</Text>
          </View>
          <Ionicons name="arrow-forward-circle" size={22} color={COLORS.mint} />
        </Pressable>
      ) : null}

      <ScreenTransition transitionKey={`${app.activeTab}-${app.activeRole}`} style={styles.body}>
        {app.activeTab === 'portal' && app.session ? (
          app.activeRole === 'MANAGER' ? (
            <LessorPortalScreen
              session={app.session}
              tenantId={app.activeTenantId}
              sports={app.sports}
              onOpenPricingStudio={() => app.setActiveModal('pricingStudio')}
              onOpenChat={() => app.setActiveModal('chat')}
              onCatalogueChanged={app.refreshCatalogue}
            />
          ) : app.activeRole === 'STAFF' ? (
            <StaffPortalScreen
              session={app.session}
              tenantId={app.activeTenantId}
              onOpenChat={() => app.setActiveModal('chat')}
            />
          ) : app.activeRole === 'ACCOUNTANT' ? (
            <AccountantPortalScreen session={app.session} />
          ) : app.activeRole === 'MODERATOR' ? (
            <ModeratorPortalScreen session={app.session} />
          ) : (
            <AdminPortalScreen
              session={app.session}
              sports={app.sports}
              onOpenPricingStudio={() => app.setActiveModal('pricingStudio')}
              onCatalogueChanged={app.refreshCatalogue}
            />
          )
        ) : null}

        {app.activeTab === 'home' ? (
          <HomeScreen
            sports={app.sports}
            listings={app.listings}
            loading={app.catalogueLoading}
            backendError={app.backendError}
            activeRole={app.activeRole}
            isAuthenticated={isAuthenticated}
            onRefresh={() => void app.refreshCatalogue()}
            onBrowseSport={(sport) => {
              app.setSelectedSport(sport);
              app.setActiveTab('courts');
            }}
            onOpenCourt={(listing, preferredSlot) => app.openCourtDetail(listing, preferredSlot)}
            onOpenLessorShop={app.openLessorShop}
            onOpenCommunity={() => app.setActiveTab('community')}
            onOpenPricingStudio={() => app.setActiveModal('pricingStudio')}
            onOpenPortal={() => app.setActiveTab('portal')}
          />
        ) : null}

        {app.activeTab === 'courts' ? (
          <CourtsScreen
            sports={app.sports}
            listings={app.listings}
            loading={app.catalogueLoading}
            selectedSport={app.selectedSport}
            onRefresh={() => void app.refreshCatalogue()}
            onSelectSport={app.setSelectedSport}
            onOpenCourt={(listing, preferredSlot) => app.openCourtDetail(listing, preferredSlot)}
            onOpenLessorShop={app.openLessorShop}
            onOpenChatForListing={(listing) =>
              app.openChatWithProvider(listing.provider.providerId, listing, null)
            }
          />
        ) : null}

        {app.activeTab === 'schedule' ? (
          <ScheduleTicketsScreen
            session={app.session}
            onOpenLogin={() => app.openLoginModal(null)}
            onBrowseCourts={() => app.setActiveTab('courts')}
            onResumeHeldTicket={app.resumeHeldTicket}
          />
        ) : null}

        {app.activeTab === 'lessors' ? (
          <LessorShopScreen
            listings={app.listings}
            selectedProviderId={app.selectedProviderId}
            followedProviderIds={app.followedProviderIds}
            onSelectProviderId={app.setSelectedProviderId}
            onToggleFollow={app.toggleFollowProvider}
            onOpenChat={(providerId, court) => app.openChatWithProvider(providerId, court, null)}
            onOpenCourt={(listing, preferredSlot) => app.openCourtDetail(listing, preferredSlot)}
            onBack={() => app.setActiveTab(app.previousTab)}
          />
        ) : null}

        {app.activeTab === 'community' ? (
          <CommunityScreen
            announcements={app.announcements}
            activeRole={app.activeRole}
            isAuthenticated={isAuthenticated}
            currentUser={
              app.session
                ? {
                    userId: app.session.userId,
                    username: app.session.username,
                    fullName: app.session.fullName,
                  }
                : null
            }
            onPublishAnnouncement={app.publishAnnouncement}
            onOpenLessorShop={app.openLessorShop}
            onOpenLogin={() => app.openLoginModal(null)}
            onBrowseCourts={() => app.setActiveTab('courts')}
            onOpenUserProfile={setVisitingProfileId}
          />
        ) : null}

        {app.activeTab === 'account' ? (
          <AccountCenterScreen
            session={app.session}
            activeRole={app.activeRole}
            initialSubTab={app.accountInitialSubTab}
            onSwitchRole={app.switchRole}
            onOpenPortal={() => app.setActiveTab('portal')}
            onOpenLogin={() => app.openLoginModal(null)}
            onSignOut={app.signOut}
            onNotificationsUpdated={() => void app.refreshInboxBadges(app.session)}
            onOpenCommunity={() => app.setActiveTab('community')}
          />
        ) : null}
      </ScreenTransition>

      <MobileTabBar
        activeTab={app.activeTab}
        activeRole={app.activeRole}
        isAuthenticated={isAuthenticated}
        unreadNotificationCount={app.unreadNotificationCount}
        onSelectTab={app.setActiveTab}
      />

      <Modal visible={visitingProfileId !== null} animationType="slide" onRequestClose={() => setVisitingProfileId(null)}>
        <SafeScreen>
          <View style={styles.profileHeader}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('socialProfile:back')} onPress={() => setVisitingProfileId(null)} style={styles.profileBack}>
              <Ionicons name="arrow-back" size={22} color={COLORS.forest} />
              <Text style={styles.profileBackText}>{t('socialProfile:back')}</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={styles.profileContent} showsVerticalScrollIndicator={false}>
            {visitingProfileId ? <UserSocialProfilePanel
              userId={visitingProfileId} currentUserId={app.session?.userId ?? null}
              onOpenCommunity={() => { setVisitingProfileId(null); app.setActiveTab('community'); }}
            /> : null}
          </ScrollView>
        </SafeScreen>
      </Modal>

      <Modal
        visible={app.activeModal !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={app.closeCurrentModal}
      >
        {app.activeModal === 'courtDetail' && app.activeListing ? (
          <CourtDetailScreen
            listing={app.activeListing}
            session={app.session}
            activeSlotStart={app.activeSlotStart}
            activeDurationSlots={app.activeDurationSlots}
            activeQuote={app.activeQuote}
            quoteLoading={app.quoteLoading}
            quoteError={app.quoteError}
            courtAvailability={app.courtAvailability}
            availabilityLoading={app.availabilityLoading}
            selectedUnit={app.selectedUnit}
            countdownLabel={app.countdown.formatted}
            onSelectUnit={app.setSelectedUnit}
            onSelectSlot={app.selectCourtSlot}
            onProceedToCheckout={() => app.setActiveModal('checkout')}
            onOpenLessorShop={app.openLessorShop}
            onOpenChat={(listing) =>
              app.openChatWithProvider(listing.provider.providerId, listing, 'courtDetail')
            }
            onOpenLogin={() => app.openLoginModal('courtDetail')}
            onBack={() => app.setActiveModal(null)}
          />
        ) : null}

        {app.activeModal === 'checkout' && app.activeListing ? (
          <CheckoutScreen
            listing={app.activeListing}
            quote={app.activeQuote}
            selectedUnit={app.selectedUnit}
            session={app.session}
            holdResult={app.holdResult}
            onHoldCreated={app.setHoldResult}
            onOpenLogin={() => app.openLoginModal('checkout')}
            onOpenProfileVerification={app.openProfileForVerification}
            onBookingStateChanged={() => {
              void app.refreshCatalogue();
              void app.refreshInboxBadges(app.session);
            }}
            onOpenScheduleTickets={() => {
              app.setActiveModal(null);
              app.setActiveTab('schedule');
            }}
            onBack={() => app.setActiveModal('courtDetail')}
          />
        ) : null}

        {app.activeModal === 'chat' ? (
          <ChatScreen
            session={app.session}
            activeRole={app.activeRole}
            activeTenantId={app.activeTenantId}
            listings={app.listings}
            activeProviderId={app.activeChatProviderId}
            onSelectProviderId={app.setActiveChatProviderId}
            onOpenLessorShop={app.openLessorShop}
            onSelectCourtFromChat={(listing) => app.openCourtDetail(listing)}
            onOpenLogin={() => app.openLoginModal('chat')}
            onClose={app.closeCurrentModal}
          />
        ) : null}

        {app.activeModal === 'pricingStudio' ? (
          <PricingStudioScreen
            listings={app.listings}
            activeRole={app.activeRole}
            isAuthenticated={isAuthenticated}
            onPricingSaved={app.refreshCatalogue}
            onOpenLogin={() => app.openLoginModal('pricingStudio')}
            onBack={app.closeCurrentModal}
          />
        ) : null}

        {app.activeModal === 'login' ? (
          <LoginScreen
            onAuthenticated={app.authenticate}
            onBack={app.closeCurrentModal}
          />
        ) : null}
      </Modal>
    </SafeScreen>
  );
};

const styles = StyleSheet.create({
  profileHeader: { paddingHorizontal: SPACING.lg, paddingVertical: SPACING.sm, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  profileBack: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm, paddingVertical: SPACING.sm },
  profileBackText: { fontSize: 15, fontWeight: '600', color: COLORS.forest },
  profileContent: { padding: SPACING.md, paddingBottom: SPACING.xl, gap: SPACING.md },
  body: { flex: 1 },
  resumeHoldBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
    marginHorizontal: SPACING.lg,
    marginTop: SPACING.xs + 2,
    marginBottom: SPACING.xs,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADII.lg,
    backgroundColor: COLORS.forestDark,
  },
  resumeHoldTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: COLORS.mint,
  },
  resumeHoldSub: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.8)',
  },
});
