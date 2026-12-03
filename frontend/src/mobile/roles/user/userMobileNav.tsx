import React from 'react';
import { Award, CalendarDays, Compass, Home, Users } from 'lucide-react';
import i18n from '@shared/i18n';
import type { AppPageId } from '@shared/types/marketplace';

export interface MobileNavTabItem {
  key: string;
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
}

export function buildUserMobileTabs(
  currentPage: AppPageId,
  onNavigate: (page: AppPageId) => void
): MobileNavTabItem[] {
  const items: { id: AppPageId; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: i18n.t('mobileNav.user.home'), icon: <Home className="h-3.5 w-3.5" /> },
    { id: 'courts', label: i18n.t('mobileNav.user.courts'), icon: <Compass className="h-3.5 w-3.5" /> },
    { id: 'community', label: i18n.t('mobileNav.user.community'), icon: <Users className="h-3.5 w-3.5" /> },
    { id: 'schedule', label: i18n.t('mobileNav.user.schedule'), icon: <CalendarDays className="h-3.5 w-3.5" /> },
    { id: 'rankings', label: i18n.t('mobileNav.user.rankings'), icon: <Award className="h-3.5 w-3.5" /> },
  ];

  return items.map((tab) => ({
    key: `user-${tab.id}`,
    label: tab.label,
    icon: tab.icon,
    active: currentPage === tab.id || (currentPage === 'lessors' && tab.id === 'courts'),
    onClick: () => onNavigate(tab.id),
  }));
}

