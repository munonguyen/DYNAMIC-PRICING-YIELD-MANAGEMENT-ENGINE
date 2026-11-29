import React from 'react';
import { ArrowLeftRight, BarChart3, Landmark, Percent, Receipt, Scale } from 'lucide-react';
import type { AppPageId } from '@shared/types/marketplace';
import type { AdminHeaderTabId } from '@web/layouts/FairwayHeader';
import type { MobileNavTabItem } from '@mobile/roles/user/userMobileNav';

export function buildAccountantMobileTabs(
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
      key: 'acc-ops',
      label: 'Doanh thu',
      icon: <BarChart3 className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'OPERATIONS',
      onClick: () => go('OPERATIONS'),
    },
    {
      key: 'acc-settlement',
      label: 'Quyết toán',
      icon: <Landmark className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'PARTNER_SETTLEMENT',
      onClick: () => go('PARTNER_SETTLEMENT'),
    },
    {
      key: 'acc-orders-vat',
      label: 'Đơn & VAT',
      icon: <Receipt className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'ORDER_REVENUE_SHEET',
      onClick: () => go('ORDER_REVENUE_SHEET'),
    },
    {
      key: 'acc-commission',
      label: 'Hoa hồng',
      icon: <Percent className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'COMMISSION_RULES',
      onClick: () => go('COMMISSION_RULES'),
    },
    {
      key: 'acc-ledger',
      label: 'Sổ cái',
      icon: <Scale className="h-3.5 w-3.5" />,
      active: currentPage === 'governance' && adminTab === 'FINANCE_LEDGER',
      onClick: () => go('FINANCE_LEDGER'),
    },
    {
      key: 'acc-gateway',
      label: 'Đối soát',
      icon: <ArrowLeftRight className="h-3.5 w-3.5" />,
      active:
        currentPage === 'governance' &&
        (adminTab === 'GATEWAY_RECON' || adminTab === 'ADMIN_KYC' || adminTab === 'AUDIT_TRAIL'),
      onClick: () => go('GATEWAY_RECON'),
    },
  ];
}
