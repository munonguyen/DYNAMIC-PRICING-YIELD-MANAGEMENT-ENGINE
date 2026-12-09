import React from 'react';
import { RoleSystemFrame } from '@web/layouts/RoleSystemFrame';

interface LessorSystemLayoutProps {
  children: React.ReactNode;
}

/**
 * Dedicated outer layout shell for the Lessor / Partner Management system (MANAGER role).
 */
export const LessorSystemLayout: React.FC<LessorSystemLayoutProps> = ({ children }) => (
  <RoleSystemFrame system="lessor" className="bg-[#F7F9F8] pt-14 sm:pt-16">
    {children}
  </RoleSystemFrame>
);
