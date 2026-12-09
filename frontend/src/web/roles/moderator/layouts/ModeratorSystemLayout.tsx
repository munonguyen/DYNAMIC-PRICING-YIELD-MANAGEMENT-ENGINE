import React from 'react';
import { RoleSystemFrame } from '@web/layouts/RoleSystemFrame';

interface ModeratorSystemLayoutProps {
  children: React.ReactNode;
}

/**
 * Dedicated outer layout shell for the Trust & Safety Moderation system (MODERATOR role).
 */
export const ModeratorSystemLayout: React.FC<ModeratorSystemLayoutProps> = ({ children }) => (
  <RoleSystemFrame system="moderator" className="bg-[#F7F9F8] pt-14 sm:pt-16">
    {children}
  </RoleSystemFrame>
);
