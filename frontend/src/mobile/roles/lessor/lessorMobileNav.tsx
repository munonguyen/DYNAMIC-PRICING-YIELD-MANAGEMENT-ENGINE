import React from 'react';
import { BarChart3, Building2, Coffee, Wallet, Zap } from 'lucide-react';
import type { AppPageId } from '@shared/types/marketplace';
import type { LessorPortalTabId } from '@web/roles/lessor/components/LessorPartnerPortal';
import type { MobileNavTabItem } from '@mobile/roles/user/userMobileNav';

export function buildLessorMobileTabs(
  currentPage: AppPageId,
  lessorTab: LessorPortalTabId,
  onSelectLessorTab: (tab: LessorPortalTabId) => void,
  onNavigate: (page: AppPageId) => void
): MobileNavTabItem[] {
  const go = (tab: LessorPortalTabId) => {
    onSelectLessorTab(tab);
    onNavigate('governance');
  };

  return [
    {
      key: 'mgr-overview',
      label: 'Biểu đồ',
      icon: <BarChart3 className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'OVERVIEW',
      onClick: () => go('OVERVIEW'),
    },
    {
      key: 'mgr-courts',
      label: 'Cụm sân',
      icon: <Building2 className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'COURTS_INVENTORY',
      onClick: () => go('COURTS_INVENTORY'),
    },
    {
      key: 'mgr-addons',
      label: 'Dịch vụ',
      icon: <Coffee className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'ADDON_PRODUCTS',
      onClick: () => go('ADDON_PRODUCTS'),
    },
    {
      key: 'mgr-pricing',
      label: 'Định giá',
      icon: <Zap className="h-3.5 w-3.5" />,
      active: currentPage === 'pricing',
      onClick: () => onNavigate('pricing'),
    },
    {
      key: 'mgr-wallet',
      label: 'Ví ký quỹ',
      icon: <Wallet className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'ESCROW_WALLET',
      onClick: () => go('ESCROW_WALLET'),
    },
  ];
}

