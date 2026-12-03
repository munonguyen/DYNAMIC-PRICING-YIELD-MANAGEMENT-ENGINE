import i18n from '@/i18n';
import type { RoleCode } from '@/types/domain';

export interface RoleCapabilityRule {
  role: RoleCode;
  displayNameKey: string;
  readonly displayName: string;
  badgeColor: string;
  canViewPublicMarketplace: boolean;
  canAccessPricingStudio: boolean;
  canOperateFrontDeskCheckIn: boolean;
  canPublishSystemAnnouncements: boolean;
  canManageVenueKycAndLedger: boolean;
  canConfigureSurgeCeiling: boolean;
}

function makeRoleRule(
  role: RoleCode,
  badgeColor: string,
  caps: Omit<RoleCapabilityRule, 'role' | 'displayNameKey' | 'displayName' | 'badgeColor'>
): RoleCapabilityRule {
  const displayNameKey = `rbac.roles.${role}`;
  return {
    role,
    displayNameKey,
    get displayName() {
      return i18n.t(displayNameKey);
    },
    badgeColor,
    ...caps,
  };
}

export const ROLE_MATRIX: Record<RoleCode, RoleCapabilityRule> = {
  USER: makeRoleRule('USER', '#0E4F7E', {
    canViewPublicMarketplace: true,
    canAccessPricingStudio: false,
    canOperateFrontDeskCheckIn: false,
    canPublishSystemAnnouncements: false,
    canManageVenueKycAndLedger: false,
    canConfigureSurgeCeiling: false,
  }),
  MANAGER: makeRoleRule('MANAGER', '#16422C', {
    canViewPublicMarketplace: true,
    canAccessPricingStudio: true,
    canOperateFrontDeskCheckIn: true,
    canPublishSystemAnnouncements: false,
    canManageVenueKycAndLedger: false,
    canConfigureSurgeCeiling: false,
  }),
  STAFF: makeRoleRule('STAFF', '#475569', {
    canViewPublicMarketplace: true,
    canAccessPricingStudio: false,
    canOperateFrontDeskCheckIn: true,
    canPublishSystemAnnouncements: false,
    canManageVenueKycAndLedger: false,
    canConfigureSurgeCeiling: false,
  }),
  ACCOUNTANT: makeRoleRule('ACCOUNTANT', '#0E4F7E', {
    canViewPublicMarketplace: true,
    canAccessPricingStudio: false,
    canOperateFrontDeskCheckIn: false,
    canPublishSystemAnnouncements: false,
    canManageVenueKycAndLedger: true,
    canConfigureSurgeCeiling: false,
  }),
  ADMIN: makeRoleRule('ADMIN', '#D9532F', {
    canViewPublicMarketplace: true,
    canAccessPricingStudio: true,
    canOperateFrontDeskCheckIn: false,
    canPublishSystemAnnouncements: true,
    canManageVenueKycAndLedger: true,
    canConfigureSurgeCeiling: true,
  }),
  MODERATOR: makeRoleRule('MODERATOR', '#6D28D9', {
    canViewPublicMarketplace: true,
    canAccessPricingStudio: false,
    canOperateFrontDeskCheckIn: false,
    canPublishSystemAnnouncements: false,
    canManageVenueKycAndLedger: false,
    canConfigureSurgeCeiling: false,
  }),
};

export function hasPricingAccess(role: RoleCode, isAuthenticated: boolean): boolean {
  if (!isAuthenticated) return false;
  return ROLE_MATRIX[role].canAccessPricingStudio;
}
