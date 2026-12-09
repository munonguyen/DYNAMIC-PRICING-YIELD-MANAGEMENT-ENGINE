import React from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AppPageId,
  AuthSession,
  PublishedListing,
  SportTypeItem,
} from '@shared/types/marketplace';
import { StaffSystemLayout } from '../layouts/StaffSystemLayout';
import { LessorPartnerPortal, type LessorPortalTabId } from '@web/roles/lessor/components/LessorPartnerPortal';

export interface StaffWorkspacePageProps {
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
  onCreateListingSlot?: (groupId: string, start: string, end: string) => Promise<void>;
  onLogout?: () => void;
}

/**
 * Self-contained workspace page for the Venue Counter Operations system (STAFF role).
 * Keeps staff counter workflows (QR check-in, bookings, live floor, weekly schedule)
 * strictly separated from Lessor pricing/settlement/storefront management.
 */
export const StaffWorkspacePage: React.FC<StaffWorkspacePageProps> = ({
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
  onCreateListingSlot,
  onLogout,
}) => {
  const { t } = useTranslation();

  return (
    <StaffSystemLayout>
      <LessorPartnerPortal
        session={session}
        activeRole="STAFF"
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
        onUpdateListingPricing={() => {}}
        onUpdateListingServices={() => {}}
        onToggleListingPublished={() => {}}
        onCreateListingSlot={async (id, start, end) => {
          if (!onCreateListingSlot) throw new Error(t('userExtra.roleCenter.createSlotUnavailable'));
          await onCreateListingSlot(id, start, end);
        }}
        onCreateNewListing={async () => {
          throw new Error(t('userExtra.roleCenter.createListingUnavailable'));
        }}
        onUpdateProviderProfile={() => {}}
        onLogout={onLogout}
      />
    </StaffSystemLayout>
  );
};

export default StaffWorkspacePage;
