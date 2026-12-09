import React from 'react';
import type { AppPageId, AuthSession, SportTypeItem } from '@shared/types/marketplace';
import type { AdminHeaderTabId } from '@web/layouts/roleNavigationTypes';
import { AccountantSystemLayout } from '../layouts/AccountantSystemLayout';
import { AccountantAuditPortal } from '../components/AccountantAuditPortal';

export interface AccountantWorkspacePageProps {
  session: AuthSession;
  sports: SportTypeItem[];
  controlledTab?: AdminHeaderTabId;
  onSelectTab?: (tab: AdminHeaderTabId) => void;
  onNavigate?: (page: AppPageId) => void;
  onOpenPublicShop?: (providerId: string) => void;
  onLogout?: () => void;
}

/**
 * Self-contained workspace page for the Finance & Reconciliation system (ACCOUNTANT role).
 */
export const AccountantWorkspacePage: React.FC<AccountantWorkspacePageProps> = ({
  session,
  sports,
  controlledTab,
  onSelectTab,
  onNavigate,
  onOpenPublicShop,
  onLogout,
}) => (
  <AccountantSystemLayout>
    <AccountantAuditPortal
      session={session}
      sports={sports}
      controlledTab={controlledTab}
      onSelectTab={onSelectTab}
      onNavigate={onNavigate}
      onOpenPublicShop={onOpenPublicShop}
      onLogout={onLogout}
    />
  </AccountantSystemLayout>
);

export default AccountantWorkspacePage;
