import React from 'react';
import { Flag, KeyRound, Landmark, ShieldAlert, UserCheck } from 'lucide-react';
import i18n from '@shared/i18n';
import type { AppPageId } from '@shared/types/marketplace';
import type { AdminHeaderTabId } from '@web/layouts/FairwayHeader';
import type { MobileNavTabItem } from '@mobile/roles/user/userMobileNav';

export function buildModeratorMobileTabs(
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
      key: 'mod-posts',
      label: i18n.t('mobileNav.moderator.posts'),
      icon: <ShieldAlert className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && (adminTab === 'OPERATIONS' || !adminTab),
      onClick: () => go('OPERATIONS'),
    },
    {
      key: 'mod-bank',
      label: i18n.t('mobileNav.moderator.bankKyc'),
      icon: <Landmark className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'ADMIN_KYC',
      onClick: () => go('ADMIN_KYC'),
    },
    {
      key: 'mod-id',
      label: i18n.t('mobileNav.moderator.idCheck'),
      icon: <UserCheck className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'USER_ACCOUNTS',
      onClick: () => go('USER_ACCOUNTS'),
    },
    {
      key: 'mod-reports',
      label: i18n.t('mobileNav.moderator.reports'),
      icon: <Flag className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'COMMUNITY_MODERATION',
      onClick: () => go('COMMUNITY_MODERATION'),
    },
    {
      key: 'mod-keywords',
      label: i18n.t('mobileNav.moderator.keywords'),
      icon: <KeyRound className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'AUDIT_TRAIL',
      onClick: () => go('AUDIT_TRAIL'),
    },
  ];
}

