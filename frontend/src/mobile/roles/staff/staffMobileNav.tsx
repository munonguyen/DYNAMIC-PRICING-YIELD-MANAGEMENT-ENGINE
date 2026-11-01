import React from 'react';
import { BarChart3, Building2, CalendarCheck2, ClipboardList, QrCode } from 'lucide-react';
import type { AppPageId } from '@shared/types/marketplace';
import type { LessorPortalTabId } from '@web/roles/lessor/components/LessorPartnerPortal';
import type { MobileNavTabItem } from '@mobile/roles/user/userMobileNav';

export function buildStaffMobileTabs(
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
      key: 'stf-overview',
      label: 'Tổng quan',
      icon: <BarChart3 className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'OVERVIEW',
      onClick: () => go('OVERVIEW'),
    },
    {
      key: 'stf-qr',
      label: 'Soát QR',
      icon: <QrCode className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'QR_CHECKIN',
      onClick: () => go('QR_CHECKIN'),
    },
    {
      key: 'stf-live',
      label: 'Ca hôm nay',
      icon: <CalendarCheck2 className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'LIVE_COURTS',
      onClick: () => go('LIVE_COURTS'),
    },
    {
      key: 'stf-orders',
      label: 'Đơn đặt',
      icon: <ClipboardList className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'ORDERS_CHECKIN',
      onClick: () => go('ORDERS_CHECKIN'),
    },
    {
      key: 'stf-courts',
      label: 'Cụm sân',
      icon: <Building2 className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && lessorTab === 'COURTS_INVENTORY',
      onClick: () => go('COURTS_INVENTORY'),
    },
  ];
}

