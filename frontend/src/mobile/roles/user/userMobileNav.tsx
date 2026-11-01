import React from 'react';
import { Award, Bell, CalendarDays, Compass, Home, Settings } from 'lucide-react';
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
    { id: 'home', label: 'Trang chủ', icon: <Home className="h-3.5 w-3.5" /> },
    { id: 'courts', label: 'Thuê sân', icon: <Compass className="h-3.5 w-3.5" /> },
    { id: 'schedule', label: 'Lịch của tôi', icon: <CalendarDays className="h-3.5 w-3.5" /> },
    { id: 'announcements', label: 'Thông báo', icon: <Bell className="h-3.5 w-3.5" /> },
    { id: 'rankings', label: 'Xếp hạng', icon: <Award className="h-3.5 w-3.5" /> },
    { id: 'governance', label: 'Chủ sân', icon: <Settings className="h-3.5 w-3.5" /> },
  ];

  return items.map((tab) => ({
    key: `user-${tab.id}`,
    label: tab.label,
    icon: tab.icon,
    active: currentPage === tab.id,
    onClick: () => onNavigate(tab.id),
  }));
}

