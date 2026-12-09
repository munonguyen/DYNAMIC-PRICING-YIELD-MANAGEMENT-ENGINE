import React, { Suspense } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AccountTabId,
  AppPageId,
  AuthSession,
  RoleCode,
  VenueAnnouncement,
} from '@shared/types/marketplace';
import type { LessorPortalTabId } from '@web/roles/lessor/components/LessorPartnerPortal';
import {
  SystemConnectivityBanner,
  SystemToast,
  type ConnectivityBannerState,
  type SystemNotice,
} from '@shared/components/ui/SystemToast';
import { FairwayHeader, type AdminHeaderTabId } from './FairwayHeader';
import { WebFooter } from './WebFooter';

interface WebAppShellProps {
  currentPage: AppPageId;
  session: AuthSession | null;
  activeRole: RoleCode;
  lessorTab: LessorPortalTabId;
  adminTab: AdminHeaderTabId;
  operationNotice: SystemNotice | null;
  onDismissNotice: () => void;
  connectivityBanner?: ConnectivityBannerState | null;
  onRetryConnectivity?: () => void;
  onDismissConnectivity?: () => void;
  onNavigate: (page: AppPageId) => void;
  onSelectRole: (role: RoleCode) => void;
  onOpenAuthModal: () => void;
  onLogout: () => void;
  onSelectLessorTab: (tab: LessorPortalTabId) => void;
  onSelectAdminTab: (tab: AdminHeaderTabId) => void;
  onOpenPublicShop?: (providerId: string) => void;
  onOpenChatDrawer?: () => void;
  onOpenAccountCenter?: (tab?: AccountTabId) => void;
  onOpenUserProfile?: (userId: string) => void;
  isViewingProfile?: boolean;
  unreadPublicCount?: number;
  publicAnnouncements?: VenueAnnouncement[];
  children: React.ReactNode;
}

export const WebAppShell: React.FC<WebAppShellProps> = ({
  currentPage,
  session,
  activeRole,
  lessorTab,
  adminTab,
  operationNotice,
  onDismissNotice,
  connectivityBanner,
  onRetryConnectivity,
  onDismissConnectivity,
  onNavigate,
  onSelectRole,
  onOpenAuthModal,
  onLogout,
  onSelectLessorTab,
  onSelectAdminTab,
  onOpenPublicShop,
  onOpenChatDrawer,
  onOpenAccountCenter,
  onOpenUserProfile,
  isViewingProfile,
  unreadPublicCount,
  publicAnnouncements,
  children,
}) => {
  const { t } = useTranslation();
  return (
    <>
      {currentPage !== 'login' && (
        <FairwayHeader
          currentPage={currentPage}
          onNavigate={onNavigate}
          activeRole={activeRole}
          onSelectRole={onSelectRole}
          session={session}
          onOpenAuthModal={onOpenAuthModal}
          onLogout={onLogout}
          lessorTab={lessorTab}
          onSelectLessorTab={onSelectLessorTab}
          adminTab={adminTab}
          onSelectAdminTab={onSelectAdminTab}
          onOpenPublicShop={onOpenPublicShop}
          onOpenChatDrawer={onOpenChatDrawer}
          onOpenAccountCenter={onOpenAccountCenter}
          onOpenUserProfile={onOpenUserProfile}
          isViewingProfile={isViewingProfile}
          unreadPublicCount={unreadPublicCount}
          publicAnnouncements={publicAnnouncements}
        />
      )}

      <main id="main-content" className="web-app-content min-w-0 flex-1">
        <Suspense
          fallback={
            <div className="mx-auto max-w-[1400px] px-8 py-32 text-center text-sm text-neutral-400">
              {t('common.loadingModule')}
            </div>
          }
        >
          {connectivityBanner && (
            <SystemConnectivityBanner
              state={connectivityBanner}
              onRetry={onRetryConnectivity}
              onDismiss={onDismissConnectivity}
            />
          )}
          {operationNotice && <SystemToast notice={operationNotice} onDismiss={onDismissNotice} />}
          {children}
        </Suspense>
      </main>

      <WebFooter
        currentPage={currentPage}
        session={session}
        activeRole={activeRole}
        onNavigate={onNavigate}
      />
    </>
  );
};

