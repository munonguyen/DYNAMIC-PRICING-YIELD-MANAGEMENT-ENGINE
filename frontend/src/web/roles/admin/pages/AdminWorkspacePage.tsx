import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type {
  AppPageId,
  AuthSession,
  CourtServiceOption,
  LessorApplicationRecord,
  PublishedListing,
  ReconciliationSummary,
  RoleCode,
  SportTypeItem,
  VenueProviderInfo,
} from '@shared/types/marketplace';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type { AdminHeaderTabId } from '@web/layouts/roleNavigationTypes';
import { AdminSystemLayout } from '../layouts/AdminSystemLayout';
import { AdminExecutivePortal } from '../components/AdminExecutivePortal';

export interface AdminWorkspacePageProps {
  session: AuthSession;
  activeRole: RoleCode;
  sports: SportTypeItem[];
  onAddSportDemo: (code: string, name: string) => Promise<void>;
  listings: PublishedListing[];
  staffChatEnabled: boolean;
  onToggleStaffChat: () => void;
  onOpenChatDrawer: () => void;
  onNavigate?: (page: AppPageId) => void;
  onOpenPublicShop?: (providerId: string) => void;
  onPreviewCourt?: (listing: PublishedListing) => void;
  controlledTab?: AdminHeaderTabId;
  onSelectTab?: (tab: AdminHeaderTabId) => void;
  onUpdateListingServices?: (groupId: string, nextServices: CourtServiceOption[]) => void;
  onUpdateListingPricing?: (
    groupId: string,
    patch: { basePrice: number; minPrice: number; maxPrice: number; depositPercent: number }
  ) => void;
  onToggleListingPublished?: (groupId: string) => void;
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
 * Self-contained workspace page for the Executive Governance system (ADMIN role).
 * Owns its own ledger reconciliation polling and KYC application queue state.
 */
export const AdminWorkspacePage: React.FC<AdminWorkspacePageProps> = ({
  session,
  activeRole,
  sports,
  onAddSportDemo,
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
  onCreateNewListing,
  onUpdateProviderProfile,
  onUploadCourtPhoto,
  onLogout,
}) => {
  const { t } = useTranslation();
  const [reconciliation, setReconciliation] = useState<ReconciliationSummary | null>(null);
  const [kycQueue, setKycQueue] = useState<LessorApplicationRecord[]>([]);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  useEffect(() => {
    const request = new AbortController();
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        const data = await marketplaceApi.getReconciliation(request.signal);
        if (!request.signal.aborted) setReconciliation(data);
      } catch {
        if (!request.signal.aborted) setReconciliation(null);
      } finally {
        loading = false;
      }
    };
    setReconciliation(null);
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 15_000);
    return () => {
      request.abort();
      window.clearInterval(timer);
    };
  }, [session.userId]);

  useEffect(() => {
    let active = true;
    marketplaceApi
      .listLessorApplicationsInternal()
      .then((rows) => {
        if (active) setKycQueue(rows);
      })
      .catch(() => {
        if (active) setKycQueue([]);
      });
    return () => {
      active = false;
    };
  }, [session.userId]);

  const handleReviewApplication = async (
    applicationId: string,
    decision: 'APPROVED' | 'REJECTED',
    customNote?: string
  ) => {
    setReviewingId(applicationId);
    try {
      const note =
        customNote?.trim() ||
        (decision === 'APPROVED'
          ? t('userExtra.roleCenter.kycApproveNote')
          : t('userExtra.roleCenter.kycRejectNote'));
      const updated = await marketplaceApi.reviewLessorApplicationInternal(applicationId, decision, note);
      setKycQueue((prev) => prev.map((item) => (item.id === applicationId ? updated : item)));
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <AdminSystemLayout>
      <AdminExecutivePortal
        session={session}
        activeRole={activeRole}
        sports={sports}
        onAddSportDemo={onAddSportDemo}
        listings={listings}
        reconciliation={reconciliation}
        kycQueue={kycQueue}
        reviewingId={reviewingId}
        onReviewApplication={handleReviewApplication}
        staffChatEnabled={staffChatEnabled}
        onToggleStaffChat={onToggleStaffChat}
        onOpenChatDrawer={onOpenChatDrawer}
        onNavigate={onNavigate}
        onOpenPublicShop={onOpenPublicShop}
        onPreviewCourt={onPreviewCourt}
        controlledTab={controlledTab}
        onSelectTab={onSelectTab}
        onUpdateListingServices={onUpdateListingServices}
        onUpdateListingPricing={onUpdateListingPricing}
        onToggleListingPublished={onToggleListingPublished}
        onCreateNewListing={onCreateNewListing}
        onUpdateProviderProfile={onUpdateProviderProfile}
        onUploadCourtPhoto={onUploadCourtPhoto}
        onLogout={onLogout}
      />
    </AdminSystemLayout>
  );
};

export default AdminWorkspacePage;
