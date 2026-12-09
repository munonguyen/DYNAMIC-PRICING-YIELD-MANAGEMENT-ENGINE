import React from 'react';
import { RoleSystemFrame } from '@web/layouts/RoleSystemFrame';

interface StaffSystemLayoutProps {
  children: React.ReactNode;
}

/**
 * Dedicated outer layout shell for the Venue Counter Operations system (STAFF role).
 */
export const StaffSystemLayout: React.FC<StaffSystemLayoutProps> = ({ children }) => (
  <RoleSystemFrame system="staff" className="bg-[#F7F9F8] pt-14 sm:pt-16">
    {children}
  </RoleSystemFrame>
);
