import React from 'react';
import { RoleSystemFrame } from '@web/layouts/RoleSystemFrame';

interface UserSystemLayoutProps {
  pageId: string;
  children: React.ReactNode;
}

/**
 * Top-level layout boundary for the Customer / Player Marketplace system
 * (Home, Courts, Detail, Lessor Shop, Checkout, Schedule, Community, News, Rankings, Account, Profile).
 */
export const UserSystemLayout: React.FC<UserSystemLayoutProps> = ({ pageId, children }) => (
  <RoleSystemFrame system="user" className="min-w-0" key={`user-layout-${pageId}`}>
    {children}
  </RoleSystemFrame>
);
