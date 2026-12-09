import type { InternalNavOption, TranslateFn } from '@web/layouts/roleNavigationTypes';

export function getAccountantNavOptions(t: TranslateFn): InternalNavOption[] {
  return [
    { key: 'acc-ops', label: t('header.internalNav.platformRevenue'), targetPage: 'governance', adminTab: 'OPERATIONS' },
    { key: 'acc-settlement', label: t('header.internalNav.partnerSettlement'), targetPage: 'governance', adminTab: 'PARTNER_SETTLEMENT' },
    { key: 'acc-orders-vat', label: t('header.internalNav.ordersVat'), targetPage: 'governance', adminTab: 'ORDER_REVENUE_SHEET' },
    { key: 'acc-commission', label: t('header.internalNav.commissionRules'), targetPage: 'governance', adminTab: 'COMMISSION_RULES' },
    { key: 'acc-ledger', label: t('header.internalNav.ledger'), targetPage: 'governance', adminTab: 'FINANCE_LEDGER' },
    { key: 'acc-gateway', label: t('header.internalNav.gatewayKyc'), targetPage: 'governance', adminTab: 'GATEWAY_RECON' },
    { key: 'acc-community', label: t('header.internalNav.community'), targetPage: 'community' },
  ];
}
