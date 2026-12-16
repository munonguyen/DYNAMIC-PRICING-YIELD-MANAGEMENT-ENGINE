import type { InternalNavOption, TranslateFn } from '@web/layouts/roleNavigationTypes';

export function getStaffNavOptions(t: TranslateFn): InternalNavOption[] {
  return [
    { key: 'staff-overview', label: t('header.internalNav.overview'), targetPage: 'governance', lessorTab: 'OVERVIEW' },
    { key: 'staff-qr-checkin', label: t('header.internalNav.qrCheckin'), targetPage: 'governance', lessorTab: 'QR_CHECKIN' },
    { key: 'staff-qr', label: t('header.internalNav.bookings'), targetPage: 'governance', lessorTab: 'ORDERS_CHECKIN' },
    { key: 'staff-live-courts', label: t('header.internalNav.todaySlots'), targetPage: 'governance', lessorTab: 'LIVE_COURTS' },
    { key: 'staff-weekly', label: t('header.internalNav.weeklySchedule'), targetPage: 'governance', lessorTab: 'WEEKLY_SCHEDULE' },
    { key: 'staff-courts', label: t('header.internalNav.courtGroups'), targetPage: 'governance', lessorTab: 'COURTS_INVENTORY' },
    { key: 'staff-community', label: t('header.internalNav.community'), targetPage: 'community' },
    { key: 'staff-news', label: t('nav.news'), targetPage: 'governance', lessorTab: 'NEWS_EVENTS' },
  ];
}
