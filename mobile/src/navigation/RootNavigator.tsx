import React from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useAppState } from '@/hooks/useAppState';
import { SafeScreen } from '@/components/common/SafeScreen';
import { AppHeader } from '@/components/common/AppHeader';
import { SystemNoticeBanner } from '@/components/common/SystemNoticeBanner';
import { MobileTabBar } from '@/navigation/MobileTabBar';
import { HomeScreen } from '@/screens/HomeScreen';
import { CourtsScreen } from '@/screens/CourtsScreen';
import { ScheduleTicketsScreen } from '@/screens/ScheduleTicketsScreen';
import { LessorShopScreen } from '@/screens/LessorShopScreen';
import { CommunityScreen } from '@/screens/CommunityScreen';
import { AccountCenterScreen } from '@/screens/AccountCenterScreen';
import { CourtDetailScreen } from '@/screens/CourtDetailScreen';
import { CheckoutScreen } from '@/screens/CheckoutScreen';
import { ChatScreen } from '@/screens/ChatScreen';
import { PricingStudioScreen } from '@/screens/PricingStudioScreen';
import { LoginScreen } from '@/screens/LoginScreen';
import { LessorPortalScreen } from '@/screens/LessorPortalScreen';
import { StaffPortalScreen } from '@/screens/StaffPortalScreen';
import { AccountantPortalScreen } from '@/screens/AccountantPortalScreen';
import { AdminPortalScreen } from '@/screens/AdminPortalScreen';

export const RootNavigator: React.FC = () => {
  const { t } = useTranslation();
  const app = useAppState();
  const isAuthenticated = Boolean(app.session);

  return (
    <SafeScreen>
      <AppHeader
        title="ArenaPulse.vn"
        subtitle={t('header.subtitle')}
        activeRole={app.activeRole}
        isAuthenticated={isAuthenticated}
        unreadChatCount={app.unreadChatCount}
        onOpenChat={() => app.setActiveModal('chat')}
        onOpenAuth={() =>
          isAuthenticated ? app.setActiveTab('account') : app.setActiveModal('login')
        }
      />

      <SystemNoticeBanner notice={app.systemNotice} onDismiss={app.dismissNotice} />

      <View style={styles.body}>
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
            onOpenCourt={(listing) => app.openCourtDetail(listing)}
            onOpenLessorShop={app.openLessorShop}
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
            onOpenCourt={(listing) => app.openCourtDetail(listing)}
            onOpenLessorShop={app.openLessorShop}
            onOpenChatForListing={(listing) =>
              app.openChatWithProvider(listing.provider.providerId, listing)
            }
          />
        ) : null}

        {app.activeTab === 'schedule' ? (
          <ScheduleTicketsScreen
            session={app.session}
            onOpenLogin={() => app.setActiveModal('login')}
            onBrowseCourts={() => app.setActiveTab('courts')}
          />
        ) : null}

        {app.activeTab === 'lessors' ? (
          <LessorShopScreen
            listings={app.listings}
            selectedProviderId={app.selectedProviderId}
            followedProviderIds={app.followedProviderIds}
            onSelectProviderId={app.setSelectedProviderId}
            onToggleFollow={app.toggleFollowProvider}
            onOpenChat={app.openChatWithProvider}
            onOpenCourt={(listing) => app.openCourtDetail(listing)}
          />
        ) : null}

        {app.activeTab === 'community' ? (
          <CommunityScreen
            announcements={app.announcements}
            activeRole={app.activeRole}
            isAuthenticated={isAuthenticated}
            onPublishAnnouncement={app.publishAnnouncement}
            onOpenLessorShop={app.openLessorShop}
          />
        ) : null}

        {app.activeTab === 'account' ? (
          <AccountCenterScreen
            session={app.session}
            activeRole={app.activeRole}
            onSwitchRole={app.switchRole}
            onOpenPortal={() => app.setActiveTab('portal')}
            onOpenLogin={() => app.setActiveModal('login')}
            onSignOut={app.signOut}
            onNotificationsUpdated={() => void app.refreshInboxBadges(app.session)}
          />
        ) : null}
      </View>

      <MobileTabBar
        activeTab={app.activeTab}
        activeRole={app.activeRole}
        isAuthenticated={isAuthenticated}
        onSelectTab={app.setActiveTab}
      />

      <Modal
        visible={app.activeModal !== null}
        animationType="slide"
        onRequestClose={() => app.setActiveModal(null)}
      >
        {app.activeModal === 'courtDetail' && app.activeListing ? (
          <CourtDetailScreen
            listing={app.activeListing}
            activeSlotStart={app.activeSlotStart}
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
              app.openChatWithProvider(listing.provider.providerId, listing)
            }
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
            onOpenLogin={() => app.setActiveModal('login')}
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
            onOpenLogin={() => app.setActiveModal('login')}
            onClose={() => app.setActiveModal(null)}
          />
        ) : null}

        {app.activeModal === 'pricingStudio' ? (
          <PricingStudioScreen
            listings={app.listings}
            activeRole={app.activeRole}
            isAuthenticated={isAuthenticated}
            onPricingSaved={app.refreshCatalogue}
            onOpenLogin={() => app.setActiveModal('login')}
            onBack={() => app.setActiveModal(null)}
          />
        ) : null}

        {app.activeModal === 'login' ? (
          <LoginScreen
            onAuthenticated={app.authenticate}
            onBack={() => app.setActiveModal(null)}
          />
        ) : null}
      </Modal>
    </SafeScreen>
  );
};

const styles = StyleSheet.create({
  body: { flex: 1 },
});
