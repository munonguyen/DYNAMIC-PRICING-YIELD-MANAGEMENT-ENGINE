import React from 'react';
import { RolePortalRouter, type RolePortalRouterProps } from './RolePortalRouter';

/**
 * Backward-compatible facade over RolePortalRouter.
 * Prefer importing RolePortalRouter directly for new code.
 */
export const MonteCarloAndRoleCenterSection: React.FC<RolePortalRouterProps> = (props) => (
  <RolePortalRouter {...props} />
);
