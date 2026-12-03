import React from 'react';
import { useTranslation } from 'react-i18next';
import type { AppPageId, AuthSession, RoleCode } from '@shared/types/marketplace';
import type { AdminHeaderTabId } from '@web/layouts/FairwayHeader';
import type { LessorPortalTabId } from '@web/roles/lessor/components/LessorPartnerPortal';
import { buildAccountantMobileTabs } from '@mobile/roles/accountant/accountantMobileNav';
import { buildAdminMobileTabs } from '@mobile/roles/admin/adminMobileNav';
import { buildLessorMobileTabs } from '@mobile/roles/lessor/lessorMobileNav';
import { buildModeratorMobileTabs } from '@mobile/roles/moderator/moderatorMobileNav';
import { buildStaffMobileTabs } from '@mobile/roles/staff/staffMobileNav';
import { buildUserMobileTabs } from '@mobile/roles/user/userMobileNav';

export interface MobileBottomTabBarProps {
  currentPage: AppPageId;
  session: AuthSession | null;
  activeRole: RoleCode;
  lessorTab: LessorPortalTabId;
  adminTab: AdminHeaderTabId;
  onSelectLessorTab: (tab: LessorPortalTabId) => void;
  onSelectAdminTab: (tab: AdminHeaderTabId) => void;
  onNavigate: (page: AppPageId) => void;
}

export const MobileBottomTabBar: React.FC<MobileBottomTabBarProps> = ({
  currentPage,
  session,
  activeRole,
  lessorTab,
  adminTab,
  onSelectLessorTab,
  onSelectAdminTab,
  onNavigate,
}) => {
  const { t } = useTranslation();
  if (currentPage === 'login') return null;

  const isInternal = Boolean(session && activeRole !== 'USER');
  const tabs = !isInternal
    ? buildUserMobileTabs(currentPage, onNavigate)
    : activeRole === 'MANAGER'
      ? buildLessorMobileTabs(currentPage, lessorTab, onSelectLessorTab, onNavigate)
      : activeRole === 'STAFF'
        ? buildStaffMobileTabs(currentPage, lessorTab, onSelectLessorTab, onNavigate)
        : activeRole === 'ACCOUNTANT'
          ? buildAccountantMobileTabs(currentPage, adminTab, onSelectAdminTab, onNavigate)
          : activeRole === 'MODERATOR'
            ? buildModeratorMobileTabs(currentPage, adminTab, onSelectAdminTab, onNavigate)
            : buildAdminMobileTabs(currentPage, adminTab, onSelectAdminTab, onNavigate);

  return (
    <nav
      aria-label={t('common.mobileNavAria')}
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-40 grid border-t border-neutral-200/90 bg-white/96 px-1.5 pt-1.5 shadow-[0_-6px_24px_rgba(15,23,42,0.06)] backdrop-blur-lg md:hidden"
    >
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={tab.onClick}
          aria-current={tab.active ? 'page' : undefined}
          className="flex min-h-[3.5rem] min-w-0 flex-col items-center justify-start gap-1 rounded-xl px-0.5 pt-1 text-center transition-colors active:scale-95 active:bg-neutral-100"
        >
          <span
            className={`flex h-7 w-11 shrink-0 items-center justify-center rounded-full text-xs transition-colors [&>svg]:h-[17px] [&>svg]:w-[17px] ${
              tab.active ? 'bg-[#16422C] text-[#E7F7D4] shadow-xs' : 'text-neutral-500'
            }`}
          >
            {tab.icon}
          </span>
          <span
            className={`w-full truncate px-0.5 text-[10.5px] leading-[1.2] ${
              tab.active ? 'font-bold text-[#16422C]' : 'font-medium text-neutral-500'
            }`}
          >
            {tab.label}
          </span>
        </button>
      ))}
    </nav>
  );
};

