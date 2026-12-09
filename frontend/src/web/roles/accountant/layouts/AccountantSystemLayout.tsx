import React from 'react';
import { RoleSystemFrame } from '@web/layouts/RoleSystemFrame';

interface AccountantSystemLayoutProps {
  children: React.ReactNode;
}

/**
 * Dedicated outer layout shell for the Finance & Reconciliation system (ACCOUNTANT role).
 */
export const AccountantSystemLayout: React.FC<AccountantSystemLayoutProps> = ({ children }) => (
  <RoleSystemFrame system="accountant" className="bg-[#F7F9F8] pt-14 sm:pt-16">
    {children}
  </RoleSystemFrame>
);
