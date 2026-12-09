import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AuthSession, LessorApplicationRecord } from '@shared/types/marketplace';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type { AdminHeaderTabId } from '@web/layouts/roleNavigationTypes';
import { ModeratorSystemLayout } from '../layouts/ModeratorSystemLayout';
import { ModeratorTrustCenter } from '../ModeratorTrustCenter';

export interface ModeratorWorkspacePageProps {
  session: AuthSession;
  controlledAdminTab?: AdminHeaderTabId;
  onLogout?: () => void;
}

/**
 * Self-contained workspace page for the Trust & Safety Moderation system (MODERATOR role).
 * Owns its own KYC partner application queue state instead of coupling into auth/GovernancePage.
 */
export const ModeratorWorkspacePage: React.FC<ModeratorWorkspacePageProps> = ({
  session,
  controlledAdminTab,
  onLogout,
}) => {
  const { t } = useTranslation();
  const [kycQueue, setKycQueue] = useState<LessorApplicationRecord[]>([]);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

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
    <ModeratorSystemLayout>
      <ModeratorTrustCenter
        session={session}
        controlledAdminTab={controlledAdminTab}
        kycQueue={kycQueue}
        reviewingId={reviewingId}
        onReviewPartnerApplication={handleReviewApplication}
        onLogout={onLogout}
      />
    </ModeratorSystemLayout>
  );
};

export default ModeratorWorkspacePage;
