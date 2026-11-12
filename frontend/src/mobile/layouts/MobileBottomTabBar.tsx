import React from 'react';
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
      aria-label="Thanh điều hướng nhanh trên di động"
      style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}
      className="fixed inset-x-0 bottom-0 z-40 grid border-t border-neutral-200/90 bg-white/95 px-1 py-1.5 backdrop-blur-lg md:hidden"
    >
      {tabs.map((tab) => (
        <button
          key={tab.key}
          type="button"
          onClick={tab.onClick}
          aria-current={tab.active ? 'page' : undefined}
          className="flex flex-col items-center justify-center gap-0.5 py-1 text-center"
        >
          <span
            className={`flex h-6 w-10 items-center justify-center rounded-full text-xs transition-colors ${
              tab.active ? 'bg-[#16422C] text-[#E7F7D4]' : 'text-neutral-500'
            }`}
          >
            {tab.icon}
          </span>
          <span
            className={`text-[10px] font-semibold leading-none ${
              tab.active ? 'text-[#16422C]' : 'text-neutral-500'
            }`}
          >
            {tab.label}
          </span>
        </button>
      ))}
    </nav>
  );
};

