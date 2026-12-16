import type { InternalNavOption, TranslateFn } from '@web/layouts/roleNavigationTypes';

export function getLessorNavOptions(t: TranslateFn): InternalNavOption[] {
  return [
    { key: 'lessor-overview', label: t('header.internalNav.overview'), targetPage: 'governance', lessorTab: 'OVERVIEW' },
    { key: 'lessor-qr-checkin', label: t('header.internalNav.qrCheckin'), targetPage: 'governance', lessorTab: 'QR_CHECKIN' },
    { key: 'lessor-orders', label: t('header.internalNav.bookings'), targetPage: 'governance', lessorTab: 'ORDERS_CHECKIN' },
    { key: 'lessor-live-courts', label: t('header.internalNav.todaySlots'), targetPage: 'governance', lessorTab: 'LIVE_COURTS' },
    { key: 'lessor-weekly', label: t('header.internalNav.weeklySchedule'), targetPage: 'governance', lessorTab: 'WEEKLY_SCHEDULE' },
    { key: 'lessor-courts', label: t('header.internalNav.courtGroups'), targetPage: 'governance', lessorTab: 'COURTS_INVENTORY' },
    { key: 'lessor-addons', label: t('header.internalNav.services'), targetPage: 'governance', lessorTab: 'ADDON_PRODUCTS' },
    { key: 'lessor-pricing', label: t('header.internalNav.pricing'), targetPage: 'pricing' },
    { key: 'lessor-shop', label: t('header.internalNav.storefront'), targetPage: 'governance', lessorTab: 'SHOP_AND_STAFF' },
    { key: 'lessor-wallet', label: t('header.internalNav.settlementWallet'), targetPage: 'governance', lessorTab: 'ESCROW_WALLET' },
    { key: 'lessor-community', label: t('header.internalNav.community'), targetPage: 'community' },
    { key: 'lessor-news', label: t('nav.news'), targetPage: 'governance', lessorTab: 'NEWS_EVENTS' },
  ];
}
