import type { MobileTabId, RoleCode } from '@/types/domain';

export interface MobileTabConfig {
  id: MobileTabId;
  label: string;
  icon: string;
}

export const CUSTOMER_MOBILE_TABS: MobileTabConfig[] = [
  { id: 'home', label: 'Trang chủ', icon: '⌂' },
  { id: 'courts', label: 'Thuê sân', icon: '◫' },
  { id: 'schedule', label: 'Lịch & Vé', icon: '☷' },
  { id: 'community', label: 'Bảng tin', icon: '★' },
  { id: 'account', label: 'Tài khoản', icon: '⚙' },
];

export const INTERNAL_PORTAL_LABELS: Record<RoleCode, string> = {
  USER: 'Đặt sân',
  MANAGER: 'Chủ sân',
  STAFF: 'Soát vé',
  ACCOUNTANT: 'Kế toán',
  ADMIN: 'Quản trị',
  MODERATOR: 'Kiểm duyệt',
};

export function getMobileTabsForRole(role: RoleCode, isAuthenticated: boolean): MobileTabConfig[] {
  if (!isAuthenticated || role === 'USER') {
    return CUSTOMER_MOBILE_TABS;
  }
  return [
    { id: 'portal', label: INTERNAL_PORTAL_LABELS[role], icon: '◈' },
    { id: 'home', label: 'Sàn', icon: '⌂' },
    { id: 'courts', label: 'Thuê sân', icon: '◫' },
    { id: 'schedule', label: 'Lịch & Vé', icon: '☷' },
    { id: 'account', label: 'Tài khoản', icon: '⚙' },
  ];
}

export const MOBILE_TABS = CUSTOMER_MOBILE_TABS;
