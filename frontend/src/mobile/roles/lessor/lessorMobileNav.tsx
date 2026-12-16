import React from 'react';
import { BarChart3, Building2, Coffee, Newspaper, Wallet, Zap } from 'lucide-react';
import i18n from '@shared/i18n';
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
      label: i18n.t('mobileNav.lessor.charts'),
      icon: <BarChart3 className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'OVERVIEW',
      onClick: () => go('OVERVIEW'),
    },
    {
      key: 'mgr-courts',
      label: i18n.t('mobileNav.lessor.courts'),
      icon: <Building2 className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'COURTS_INVENTORY',
      onClick: () => go('COURTS_INVENTORY'),
    },
    {
      key: 'mgr-addons',
      label: i18n.t('mobileNav.lessor.addons'),
      icon: <Coffee className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'ADDON_PRODUCTS',
      onClick: () => go('ADDON_PRODUCTS'),
    },
    {
      key: 'mgr-pricing',
      label: i18n.t('mobileNav.lessor.pricing'),
      icon: <Zap className="h-3.5 w-3.5" />,
      active: currentPage === 'pricing',
      onClick: () => onNavigate('pricing'),
    },
    {
      key: 'mgr-wallet',
      label: i18n.t('mobileNav.lessor.escrow'),
      icon: <Wallet className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'ESCROW_WALLET',
      onClick: () => go('ESCROW_WALLET'),
    },
    {
      key: 'mgr-news',
      label: i18n.t('nav.news'),
      icon: <Newspaper className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'NEWS_EVENTS',
      onClick: () => go('NEWS_EVENTS'),
    },
  ];
}

