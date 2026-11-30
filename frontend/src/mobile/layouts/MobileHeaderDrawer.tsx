import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import type { AppPageId, AuthSession } from '@shared/types/marketplace';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { LanguageSwitcher } from '@shared/components/ui/LanguageSwitcher';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import type { PageNavItem } from '@web/layouts/FairwayHeader';

export interface MobileDrawerOption {
  key: string;
  label: string;
  active: boolean;
  onSelect: () => void;
}

interface MobileHeaderDrawerProps {
  open: boolean;
  isInternalWorkspaceMode: boolean;
  internalOptions: MobileDrawerOption[];
  customerNavItems: PageNavItem[];
  currentPage: AppPageId;
  session: AuthSession | null;
  onNavigate: (page: AppPageId) => void;
  onOpenAuthModal: () => void;
}

export const MobileHeaderDrawer: React.FC<MobileHeaderDrawerProps> = ({
  open,
  isInternalWorkspaceMode,
  internalOptions,
  customerNavItems,
  currentPage,
  session,
  onNavigate,
  onOpenAuthModal,
}) => (
  <AnimatePresence>
    {open && (
      <motion.div
        initial={{ opacity: 0, y: -10, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8, scale: 0.98 }}
        transition={{ duration: 0.24, ease: EXPO_EASE }}
        className="mx-auto mt-2.5 max-w-[1140px] rounded-2xl border border-neutral-200/90 bg-white/98 p-4 shadow-[0_24px_60px_rgba(15,23,42,0.16)] backdrop-blur-xl xl:hidden space-y-3"
      >
        <div className="grid grid-cols-2 gap-1.5">
          {isInternalWorkspaceMode
            ? internalOptions.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={opt.onSelect}
                  className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                    opt.active
                      ? 'bg-[#16422C] text-white'
                      : 'bg-[#F8F9FA] text-neutral-800 hover:bg-neutral-100'
                  }`}
                >
                  <span>{opt.label}</span>
                </button>
              ))
            : customerNavItems.map((item) => {
                const isActive =
                  currentPage === item.id ||
                  (currentPage === 'lessors' && item.id === 'courts');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.id)}
                    className={`flex items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                      isActive
                        ? 'bg-[#16422C] text-white'
                        : 'bg-[#F8F9FA] text-neutral-800 hover:bg-neutral-100'
                    }`}
                  >
                    <span>{item.label}</span>
                  </button>
                );
              })}
        </div>

        {isInternalWorkspaceMode && (
          <button
            type="button"
            onClick={() => onNavigate('community')}
            className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-bold transition-colors ${
              currentPage === 'community'
                ? 'bg-[#16422C] text-white'
                : 'border border-[#16422C]/25 bg-[#F4F8F4] text-[#16422C]'
            }`}
          >
            <span>Cộng đồng Tìm đối &amp; Ghép sân</span>
            <span>→</span>
          </button>
        )}

        {!isInternalWorkspaceMode && (
          <a href="/install.html" className="flex min-h-11 items-center rounded-xl bg-[#F4F8F4] px-3.5 text-sm font-semibold text-[#16422C]">
            Cài ArenaPulse
          </a>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-neutral-100 pt-2 sm:hidden">
          <span className="text-[11px] font-medium text-neutral-500">Ngôn ngữ</span>
          <LanguageSwitcher />
        </div>

        {!session && (
          <ActionButton variant="forest" size="sm" fullWidth onClick={onOpenAuthModal}>
            Đăng nhập / Tạo tài khoản
          </ActionButton>
        )}
      </motion.div>
    )}
  </AnimatePresence>
);

