import React from 'react';
import { BarChart3, Building2, FileCheck2, Scale, Users } from 'lucide-react';
import type { AppPageId } from '@shared/types/marketplace';
import type { AdminHeaderTabId } from '@web/layouts/FairwayHeader';
import type { MobileNavTabItem } from '@mobile/roles/user/userMobileNav';

export function buildAdminMobileTabs(
  currentPage: AppPageId,
  adminTab: AdminHeaderTabId,
  onSelectAdminTab: (tab: AdminHeaderTabId) => void,
  onNavigate: (page: AppPageId) => void
): MobileNavTabItem[] {
  const go = (tab: AdminHeaderTabId) => {
    onSelectAdminTab(tab);
    onNavigate('governance');
  };

  return [
    {
      key: 'adm-ops',
      label: 'Tổng quan',
      icon: <BarChart3 className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'OPERATIONS',
      onClick: () => go('OPERATIONS'),
    },
    {
      key: 'adm-users',
      label: 'Tài khoản',
      icon: <Users className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'USER_ACCOUNTS',
      onClick: () => go('USER_ACCOUNTS'),
    },
    {
      key: 'adm-lessors',
      label: 'Đối tác',
      icon: <Building2 className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'LESSOR_INSPECTOR',
      onClick: () => go('LESSOR_INSPECTOR'),
    },
    {
      key: 'adm-kyc',
      label: 'Duyệt KYC',
      icon: <FileCheck2 className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'ADMIN_KYC',
      onClick: () => go('ADMIN_KYC'),
    },
    {
      key: 'adm-ledger',
      label: 'Sổ cái Kép',
      icon: <Scale className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'FINANCE_LEDGER',
      onClick: () => go('FINANCE_LEDGER'),
    },
  ];
}

