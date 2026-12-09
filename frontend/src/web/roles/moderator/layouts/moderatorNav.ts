import type { InternalNavOption, TranslateFn } from '@web/layouts/roleNavigationTypes';

export function getModeratorNavOptions(t: TranslateFn): InternalNavOption[] {
  return [
    { key: 'mod-queue', label: t('header.internalNav.modFull'), targetPage: 'governance' },
    { key: 'mod-community', label: t('header.internalNav.community'), targetPage: 'community' },
  ];
}
