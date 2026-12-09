import type { AppPageId, RoleCode } from '@shared/types/marketplace';
import type { LessorPortalTabId } from '@web/roles/lessor/components/LessorPartnerPortal';

export type TranslateFn = (key: string) => string;

export type RoleSystemId = 'user' | 'lessor' | 'staff' | 'accountant' | 'moderator' | 'admin' | 'auth';

export interface PageNavItem {
  id: AppPageId;
  path: string;
  sectionId: string;
  label: string;
  labelEn: string;
}

export type AdminHeaderTabId =
  | 'OPERATIONS'
  | 'PARTNER_SETTLEMENT'
  | 'ORDER_REVENUE_SHEET'
  | 'USER_ACCOUNTS'
  | 'LESSOR_INSPECTOR'
  | 'FINANCE_LEDGER'
  | 'GATEWAY_RECON'
  | 'COMMISSION_RULES'
  | 'ADMIN_KYC'
  | 'COMMUNITY_MODERATION'
  | 'AUDIT_TRAIL';

export interface InternalNavOption {
  key: string;
  label: string;
  targetPage: AppPageId;
  lessorTab?: LessorPortalTabId;
  adminTab?: AdminHeaderTabId;
}

export const INTERNAL_ROLE_CODES: readonly RoleCode[] = [
  'MANAGER',
  'STAFF',
  'ACCOUNTANT',
  'ADMIN',
  'MODERATOR',
];

export function isInternalRole(role: RoleCode): boolean {
  return INTERNAL_ROLE_CODES.includes(role);
}
