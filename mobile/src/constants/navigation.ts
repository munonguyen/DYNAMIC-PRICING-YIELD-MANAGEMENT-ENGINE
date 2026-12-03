import type { ComponentProps } from 'react';
import type { Ionicons } from '@expo/vector-icons';
import i18n from '@/i18n';
import type { MobileTabId, RoleCode } from '@/types/domain';

export type IoniconName = ComponentProps<typeof Ionicons>['name'];

export interface MobileTabConfig {
  id: MobileTabId;
  labelKey: string;
  readonly label: string;
  icon: IoniconName;
  activeIcon: IoniconName;
}

function makeTab(
  id: MobileTabId,
  labelKey: string,
  icon: IoniconName,
  activeIcon: IoniconName
): MobileTabConfig {
  return {
    id,
    labelKey,
    get label() {
      return i18n.t(labelKey);
    },
    icon,
    activeIcon,
  };
}

export const CUSTOMER_MOBILE_TABS: MobileTabConfig[] = [
  makeTab('home', 'tabs.home', 'compass-outline', 'compass'),
  makeTab('courts', 'tabs.courts', 'tennisball-outline', 'tennisball'),
  makeTab('schedule', 'tabs.schedule', 'qr-code-outline', 'qr-code'),
  makeTab('community', 'tabs.community', 'newspaper-outline', 'newspaper'),
  makeTab('account', 'tabs.account', 'person-circle-outline', 'person-circle'),
];

export const INTERNAL_PORTAL_LABEL_KEYS: Record<RoleCode, string> = {
  USER: 'tabs.portalRoles.USER',
  MANAGER: 'tabs.portalRoles.MANAGER',
  STAFF: 'tabs.portalRoles.STAFF',
  ACCOUNTANT: 'tabs.portalRoles.ACCOUNTANT',
  ADMIN: 'tabs.portalRoles.ADMIN',
  MODERATOR: 'tabs.portalRoles.MODERATOR',
};

export function getInternalPortalLabel(role: RoleCode): string {
  return i18n.t(INTERNAL_PORTAL_LABEL_KEYS[role]);
}

export function getMobileTabsForRole(role: RoleCode, isAuthenticated: boolean): MobileTabConfig[] {
  if (!isAuthenticated || role === 'USER') {
    return CUSTOMER_MOBILE_TABS;
  }
  return [
    makeTab('portal', INTERNAL_PORTAL_LABEL_KEYS[role], 'shield-checkmark-outline', 'shield-checkmark'),
    makeTab('home', 'tabs.marketplace', 'compass-outline', 'compass'),
    makeTab('courts', 'tabs.courts', 'tennisball-outline', 'tennisball'),
    makeTab('schedule', 'tabs.schedule', 'qr-code-outline', 'qr-code'),
    makeTab('account', 'tabs.account', 'person-circle-outline', 'person-circle'),
  ];
}

export const MOBILE_TABS = CUSTOMER_MOBILE_TABS;
