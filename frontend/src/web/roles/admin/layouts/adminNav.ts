import type { InternalNavOption, TranslateFn } from '@web/layouts/roleNavigationTypes';

export function getAdminNavOptions(t: TranslateFn): InternalNavOption[] {
  return [
    { key: 'admin-ops', label: t('header.internalNav.overview'), targetPage: 'governance', adminTab: 'OPERATIONS' },
    { key: 'admin-accounts', label: t('header.internalNav.accounts'), targetPage: 'governance', adminTab: 'USER_ACCOUNTS' },
    { key: 'admin-lessors', label: t('header.internalNav.partners'), targetPage: 'governance', adminTab: 'LESSOR_INSPECTOR' },
    { key: 'admin-kyc', label: t('header.internalNav.kycReview'), targetPage: 'governance', adminTab: 'ADMIN_KYC' },
    { key: 'admin-ledger', label: t('header.internalNav.ledger'), targetPage: 'governance', adminTab: 'FINANCE_LEDGER' },
    { key: 'admin-pricing', label: t('header.internalNav.adminPricing'), targetPage: 'pricing' },
    { key: 'admin-moderation', label: t('header.internalNav.moderationKyc'), targetPage: 'governance', adminTab: 'COMMUNITY_MODERATION' },
    { key: 'admin-community', label: t('header.internalNav.community'), targetPage: 'community' },
  ];
}
