import React, { Suspense, lazy, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AppPageId,
  AuthSession,
  CourtServiceOption,
  PublishedListing,
  RoleCode,
  SportTypeItem,
  VenueProviderInfo,
} from '@shared/types/marketplace';
import type { LessorPortalTabId } from '@web/roles/lessor/components/LessorPartnerPortal';
import { isInternalRole, type AdminHeaderTabId } from '@web/layouts/roleNavigationTypes';
import { RoleSystemFrame } from '@web/layouts/RoleSystemFrame';
import { InternalPortalAccessGate } from './InternalPortalAccessGate';
import { FallbackAuthModal } from './FallbackAuthModal';

const LessorOnboardingSection = lazy(() =>
  import('@web/roles/lessor/components/LessorOnboardingSection').then((m) => ({
    default: m.LessorOnboardingSection,
  }))
);
const LessorWorkspacePage = lazy(() =>
  import('@web/roles/lessor/pages/LessorWorkspacePage').then((m) => ({
    default: m.LessorWorkspacePage,
  }))
);
const StaffWorkspacePage = lazy(() =>
  import('@web/roles/staff/pages/StaffWorkspacePage').then((m) => ({
    default: m.StaffWorkspacePage,
  }))
);
const AccountantWorkspacePage = lazy(() =>
  import('@web/roles/accountant/pages/AccountantWorkspacePage').then((m) => ({
    default: m.AccountantWorkspacePage,
  }))
);
const ModeratorWorkspacePage = lazy(() =>
  import('@web/roles/moderator/pages/ModeratorWorkspacePage').then((m) => ({
    default: m.ModeratorWorkspacePage,
  }))
);
const AdminWorkspacePage = lazy(() =>
  import('@web/roles/admin/pages/AdminWorkspacePage').then((m) => ({
    default: m.AdminWorkspacePage,
  }))
);

export interface RolePortalRouterProps {
  activeRole: RoleCode;
  onSelectRole: (role: RoleCode) => void;
  sports: SportTypeItem[];
  onAddSportDemo: (code: string, name: string) => Promise<void>;
  staffChatEnabled: boolean;
  onToggleStaffChat: () => void;
  onOpenChatDrawer: () => void;
  session: AuthSession | null;
  authModalOpen: boolean;
  modalOnly?: boolean;
  onCloseAuthModal: () => void;
  onAuthenticated: (s: AuthSession) => void;
  onLogout?: () => void;
  onOpenInternalLogin?: () => void;
  onNavigate?: (page: AppPageId) => void;
  onOpenPublicShop?: (providerId: string) => void;
  lessorTab?: LessorPortalTabId;
  onSelectLessorTab?: (tab: LessorPortalTabId) => void;
  controlledAdminTab?: AdminHeaderTabId;
  onSelectAdminTab?: (tab: AdminHeaderTabId) => void;
  listings?: PublishedListing[];
  onUpdateListingServices?: (groupId: string, nextServices: CourtServiceOption[]) => void;
  onUpdateListingPricing?: (
    groupId: string,
    patch: { basePrice: number; minPrice: number; maxPrice: number; depositPercent: number }
  ) => void;
  onToggleListingPublished?: (groupId: string) => void;
  onCreateListingSlot?: (groupId: string, start: string, end: string) => Promise<void>;
  onCreateNewListing?: (newListing: PublishedListing) => Promise<string | void>;
  onUpdateProviderProfile?: (
    providerId: string,
    patch: Partial<Pick<VenueProviderInfo, 'shopSlogan' | 'voucherLabel' | 'responseTimeLabel'>>
  ) => void;
  onUploadCourtPhoto?: (
    groupId: string,
    file: File,
    caption: string,
    isCover: boolean
  ) => Promise<{ persistedToBackend: boolean }>;
  onPreviewCourt?: (listing: PublishedListing) => void;
}

/**
 * Clean lazy-loading router that dispatches exclusively into the active role's own system:
 * - Unauthenticated -> InternalPortalAccessGate
 * - USER -> LessorOnboardingSection (partner signup)
 * - MANAGER -> LessorWorkspacePage (LessorSystemLayout)
 * - STAFF -> StaffWorkspacePage (StaffSystemLayout)
 * - ACCOUNTANT -> AccountantWorkspacePage (AccountantSystemLayout)
 * - MODERATOR -> ModeratorWorkspacePage (ModeratorSystemLayout)
 * - ADMIN -> AdminWorkspacePage (AdminSystemLayout)
 */
export const RolePortalRouter: React.FC<RolePortalRouterProps> = ({
  activeRole,
  sports,
  onAddSportDemo,
  staffChatEnabled,
  onToggleStaffChat,
  onOpenChatDrawer,
  session,
  authModalOpen,
  modalOnly = false,
  onCloseAuthModal,
  onAuthenticated,
  onLogout,
  onOpenInternalLogin,
  onNavigate,
  onOpenPublicShop,
  lessorTab,
  onSelectLessorTab,
  controlledAdminTab,
  onSelectAdminTab,
  listings = [],
  onUpdateListingServices,
  onUpdateListingPricing,
  onToggleListingPublished,
  onCreateListingSlot,
  onCreateNewListing,
  onUpdateProviderProfile,
  onUploadCourtPhoto,
  onPreviewCourt,
}) => {
  const { t } = useTranslation();
  const [internalAdminTab, setInternalAdminTab] = useState<AdminHeaderTabId>('OPERATIONS');
  const internalTab = controlledAdminTab ?? internalAdminTab;
  const handleSelectInternalTab = (tab: AdminHeaderTabId) => {
    setInternalAdminTab(tab);
    onSelectAdminTab?.(tab);
  };

  const renderRoleWorkspace = () => {
    if (!session) {
      return <InternalPortalAccessGate onOpenInternalLogin={onOpenInternalLogin} />;
    }

    if (!isInternalRole(activeRole)) {
      return (
        <RoleSystemFrame system="lessor" className="bg-[#F7F9F8] pt-14 sm:pt-16">
          <LessorOnboardingSection
            session={session}
            sports={sports}
            onNavigateInternalLogin={() => onOpenInternalLogin?.()}
          />
        </RoleSystemFrame>
      );
    }

    switch (activeRole) {
      case 'MANAGER':
        return (
          <LessorWorkspacePage
            session={session}
            sports={sports}
            listings={listings}
            staffChatEnabled={staffChatEnabled}
            onToggleStaffChat={onToggleStaffChat}
            onOpenChatDrawer={onOpenChatDrawer}
            onNavigate={onNavigate}
            onOpenPublicShop={onOpenPublicShop}
            onPreviewCourt={onPreviewCourt}
            controlledTab={lessorTab}
            onSelectTab={onSelectLessorTab}
            onUpdateListingServices={onUpdateListingServices}
            onUpdateListingPricing={onUpdateListingPricing}
            onToggleListingPublished={onToggleListingPublished}
            onCreateListingSlot={onCreateListingSlot}
            onCreateNewListing={onCreateNewListing}
            onUpdateProviderProfile={onUpdateProviderProfile}
            onUploadCourtPhoto={onUploadCourtPhoto}
            onLogout={onLogout}
          />
        );

      case 'STAFF':
        return (
          <StaffWorkspacePage
            session={session}
            sports={sports}
            listings={listings}
            staffChatEnabled={staffChatEnabled}
            onToggleStaffChat={onToggleStaffChat}
            onOpenChatDrawer={onOpenChatDrawer}
            onNavigate={onNavigate}
            onOpenPublicShop={onOpenPublicShop}
            onPreviewCourt={onPreviewCourt}
            controlledTab={lessorTab}
            onSelectTab={onSelectLessorTab}
            onCreateListingSlot={onCreateListingSlot}
            onLogout={onLogout}
          />
        );

      case 'ACCOUNTANT':
        return (
          <AccountantWorkspacePage
            session={session}
            sports={sports}
            controlledTab={internalTab}
            onSelectTab={handleSelectInternalTab}
            onNavigate={onNavigate}
            onOpenPublicShop={onOpenPublicShop}
            onLogout={onLogout}
          />
        );

      case 'MODERATOR':
        return (
          <ModeratorWorkspacePage
            session={session}
            controlledAdminTab={internalTab}
            onLogout={onLogout}
          />
        );

      case 'ADMIN':
      default:
        return (
          <AdminWorkspacePage
            session={session}
            activeRole={activeRole}
            sports={sports}
            onAddSportDemo={onAddSportDemo}
            listings={listings}
            staffChatEnabled={staffChatEnabled}
            onToggleStaffChat={onToggleStaffChat}
            onOpenChatDrawer={onOpenChatDrawer}
            onNavigate={onNavigate}
            onOpenPublicShop={onOpenPublicShop}
            onPreviewCourt={onPreviewCourt}
            controlledTab={internalTab}
            onSelectTab={handleSelectInternalTab}
            onUpdateListingServices={onUpdateListingServices}
            onUpdateListingPricing={onUpdateListingPricing}
            onToggleListingPublished={onToggleListingPublished}
            onCreateNewListing={onCreateNewListing}
            onUpdateProviderProfile={onUpdateProviderProfile}
            onUploadCourtPhoto={onUploadCourtPhoto}
            onLogout={onLogout}
          />
        );
    }
  };

  return (
    <div className={modalOnly ? '' : 'bg-[#F7F9F8]'}>
      {!modalOnly && (
        <Suspense
          fallback={
            <div className="mx-auto max-w-[1400px] px-8 py-32 text-center text-sm text-neutral-400">
              {t('common.loadingModule')}
            </div>
          }
        >
          {renderRoleWorkspace()}
        </Suspense>
      )}

      <FallbackAuthModal
        open={authModalOpen}
        onClose={onCloseAuthModal}
        onAuthenticated={onAuthenticated}
      />
    </div>
  );
};
