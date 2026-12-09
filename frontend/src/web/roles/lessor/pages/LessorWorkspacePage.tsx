import React from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AppPageId,
  AuthSession,
  CourtServiceOption,
  PublishedListing,
  SportTypeItem,
  VenueProviderInfo,
} from '@shared/types/marketplace';
import { LessorSystemLayout } from '../layouts/LessorSystemLayout';
import { LessorPartnerPortal, type LessorPortalTabId } from '../components/LessorPartnerPortal';

export interface LessorWorkspacePageProps {
  session: AuthSession;
  sports: SportTypeItem[];
  listings: PublishedListing[];
  staffChatEnabled: boolean;
  onToggleStaffChat: () => void;
  onOpenChatDrawer: () => void;
  onNavigate?: (page: AppPageId) => void;
  onOpenPublicShop?: (providerId: string) => void;
  onPreviewCourt?: (listing: PublishedListing) => void;
  controlledTab?: LessorPortalTabId;
  onSelectTab?: (tab: LessorPortalTabId) => void;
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
  onLogout?: () => void;
}

/**
 * Self-contained workspace page for the Lessor / Partner Management system (MANAGER role).
 */
export const LessorWorkspacePage: React.FC<LessorWorkspacePageProps> = ({
  session,
  sports,
  listings,
  staffChatEnabled,
  onToggleStaffChat,
  onOpenChatDrawer,
  onNavigate,
  onOpenPublicShop,
  onPreviewCourt,
  controlledTab,
  onSelectTab,
  onUpdateListingServices,
  onUpdateListingPricing,
  onToggleListingPublished,
  onCreateListingSlot,
  onCreateNewListing,
  onUpdateProviderProfile,
  onUploadCourtPhoto,
  onLogout,
}) => {
  const { t } = useTranslation();

  return (
    <LessorSystemLayout>
      <LessorPartnerPortal
        session={session}
        activeRole="MANAGER"
        sports={sports}
        listings={listings}
        staffChatEnabled={staffChatEnabled}
        onToggleStaffChat={onToggleStaffChat}
        onOpenChatDrawer={onOpenChatDrawer}
        onNavigate={onNavigate}
        onOpenPublicShop={onOpenPublicShop}
        onPreviewCourt={onPreviewCourt}
        controlledTab={controlledTab}
        onSelectTab={onSelectTab}
        onUpdateListingPricing={(gid, patch) => onUpdateListingPricing?.(gid, patch)}
        onUpdateListingServices={(gid, srv) => onUpdateListingServices?.(gid, srv)}
        onToggleListingPublished={(gid) => onToggleListingPublished?.(gid)}
        onCreateListingSlot={async (id, start, end) => {
          if (!onCreateListingSlot) throw new Error(t('userExtra.roleCenter.createSlotUnavailable'));
          await onCreateListingSlot(id, start, end);
        }}
        onCreateNewListing={async (item) => {
          if (!onCreateNewListing) throw new Error(t('userExtra.roleCenter.createListingUnavailable'));
          await onCreateNewListing(item);
        }}
        onUpdateProviderProfile={(pid, patch) => onUpdateProviderProfile?.(pid, patch)}
        onUploadCourtPhoto={onUploadCourtPhoto}
        onLogout={onLogout}
      />
    </LessorSystemLayout>
  );
};

export default LessorWorkspacePage;
