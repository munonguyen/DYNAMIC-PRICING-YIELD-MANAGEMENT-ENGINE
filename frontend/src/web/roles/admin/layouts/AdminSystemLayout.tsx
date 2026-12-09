import React from 'react';
import { RoleSystemFrame } from '@web/layouts/RoleSystemFrame';

interface AdminSystemLayoutProps {
  children: React.ReactNode;
}

/**
 * Dedicated outer layout shell for the Executive Governance system (ADMIN role).
 */
export const AdminSystemLayout: React.FC<AdminSystemLayoutProps> = ({ children }) => (
  <RoleSystemFrame system="admin" className="bg-[#F7F9F8] pt-14 sm:pt-16">
    {children}
  </RoleSystemFrame>
);
