import type { RoleCode } from '@shared/types/marketplace';
import type { InternalNavOption, TranslateFn } from './roleNavigationTypes';
import { getLessorNavOptions } from '@web/roles/lessor/layouts/lessorNav';
import { getStaffNavOptions } from '@web/roles/staff/layouts/staffNav';
import { getAdminNavOptions } from '@web/roles/admin/layouts/adminNav';
import { getModeratorNavOptions } from '@web/roles/moderator/layouts/moderatorNav';
import { getAccountantNavOptions } from '@web/roles/accountant/layouts/accountantNav';

export { USER_PAGE_NAV_ITEMS as PAGE_NAV_ITEMS, getVisibleUserNavItems } from '@web/roles/user/layouts/userNav';
export type {
  AdminHeaderTabId,
  InternalNavOption,
  PageNavItem,
  RoleSystemId,
  TranslateFn,
} from './roleNavigationTypes';
export { INTERNAL_ROLE_CODES, isInternalRole } from './roleNavigationTypes';

/**
 * Single registry mapping each internal role to its own navigation layout module.
 * Each role owns its menu structure inside frontend/src/web/roles/<role>/layouts/.
 */
export function getInternalNavOptionsForRole(role: RoleCode, t: TranslateFn): InternalNavOption[] {
  switch (role) {
    case 'MANAGER':
      return getLessorNavOptions(t);
    case 'STAFF':
      return getStaffNavOptions(t);
    case 'ADMIN':
      return getAdminNavOptions(t);
    case 'MODERATOR':
      return getModeratorNavOptions(t);
    case 'ACCOUNTANT':
    default:
      return getAccountantNavOptions(t);
  }
}
