import type { AuthSession, RoleCode } from '@shared/types/marketplace';
import type { PageNavItem } from '@web/layouts/roleNavigationTypes';

export const USER_PAGE_NAV_ITEMS: PageNavItem[] = [
  { id: 'home', path: '/', sectionId: 'hero', label: 'Home', labelEn: 'Home' },
  { id: 'courts', path: '/courts', sectionId: 'marketplace', label: 'Book Courts', labelEn: 'Book Courts' },
  { id: 'community', path: '/community', sectionId: 'community', label: 'Community', labelEn: 'Community' },
  { id: 'news', path: '/news', sectionId: 'news', label: 'News', labelEn: 'News' },
  { id: 'announcements', path: '/announcements', sectionId: 'announcements', label: 'Notices', labelEn: 'Notices' },
  { id: 'rankings', path: '/rankings', sectionId: 'rankings', label: 'Rankings', labelEn: 'Rankings' },
  { id: 'schedule', path: '/my-schedule', sectionId: 'my-schedule', label: 'My Schedule', labelEn: 'My Schedule' },
  { id: 'checkout', path: '/checkout', sectionId: 'booking-flow', label: 'Checkout & Passes', labelEn: 'Checkout & Pass' },
  { id: 'pricing', path: '/pricing', sectionId: 'yield-matrix', label: 'Dynamic Pricing', labelEn: 'Dynamic Pricing' },
  { id: 'governance', path: '/governance', sectionId: 'command-center', label: 'Partner With Us', labelEn: 'Partner Portal' },
];

export function getVisibleUserNavItems(session: AuthSession | null, nativeRole: RoleCode): PageNavItem[] {
  return USER_PAGE_NAV_ITEMS.filter(
    (item) =>
      item.id !== 'pricing' &&
      item.id !== 'announcements' &&
      (item.id !== 'checkout' || Boolean(session)) &&
      (item.id !== 'governance' || !session || nativeRole === 'USER')
  );
}
