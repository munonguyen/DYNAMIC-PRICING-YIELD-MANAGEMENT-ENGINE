import React from 'react';
import { RolePortalRouter, type RolePortalRouterProps } from './RolePortalRouter';

export type GovernancePageProps = RolePortalRouterProps;

export const GovernancePage: React.FC<GovernancePageProps> = (props) => (
  <RolePortalRouter {...props} />
);
