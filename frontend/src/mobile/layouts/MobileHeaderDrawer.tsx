import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowRight, Compass, ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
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
}) => {
  const { t } = useTranslation();
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: -10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          transition={{ duration: 0.22, ease: EXPO_EASE }}
          id="mobile-header-navigation"
          role="navigation"
          aria-label={t('common.mobileNavAria')}
          className="mobile-header-drawer mx-auto mt-2 max-h-[calc(100dvh-9.5rem-env(safe-area-inset-top)-env(safe-area-inset-bottom))] max-w-[1140px] overflow-y-auto overscroll-contain rounded-[24px] border border-neutral-200/90 bg-white/98 p-4 shadow-[0_24px_60px_rgba(15,23,42,0.18)] backdrop-blur-xl xl:hidden space-y-3"
        >
          {!isInternalWorkspaceMode && (
            <button
              type="button"
              onClick={() => onNavigate('courts')}
              className="flex min-h-12 w-full items-center justify-between rounded-2xl bg-gradient-to-r from-[#16422C] to-[#1E583B] px-4 py-3 text-left text-white shadow-sm active:scale-[0.99]"
            >
              <span className="flex items-center gap-2.5 text-xs font-bold">
                <Compass className="h-4 w-4 text-[#E7F7D4]" aria-hidden="true" />
                <span>{t('hero.searchCta')}</span>
              </span>
              <ArrowRight className="h-4 w-4 text-[#E7F7D4]" aria-hidden="true" />
            </button>
          )}

          <div className="grid grid-cols-2 gap-2">
            {isInternalWorkspaceMode
              ? internalOptions.map((opt) => (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={opt.onSelect}
                    className={`flex min-h-12 min-w-0 items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left text-[13px] font-semibold transition-colors ${
                      opt.active
                        ? 'border-[#16422C] bg-[#16422C] text-white'
                        : 'border-neutral-200/80 bg-[#F8FAF8] text-neutral-800 hover:bg-neutral-100'
                    }`}
                  >
                    <span className="truncate">{opt.label}</span>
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
                      className={`flex min-h-12 min-w-0 items-center justify-between rounded-2xl border px-3.5 py-2.5 text-left text-[13px] font-semibold transition-colors ${
                        isActive
                          ? 'border-[#16422C] bg-[#16422C] text-white'
                          : 'border-neutral-200/80 bg-[#F8FAF8] text-neutral-800 hover:bg-neutral-100'
                      }`}
                    >
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
          </div>

          {isInternalWorkspaceMode && (
            <button
              type="button"
              onClick={() => onNavigate('community')}
              className={`flex min-h-12 w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-left text-xs font-bold transition-colors ${
                currentPage === 'community'
                  ? 'bg-[#16422C] text-white'
                  : 'border border-[#16422C]/25 bg-[#F4F8F4] text-[#16422C]'
              }`}
            >
              <span>{t('common.mobileCommunityCta')}</span>
              <span>→</span>
            </button>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2.5">
            <div className="flex items-center gap-3 text-[11.5px] font-medium text-neutral-500">
              <button
                type="button"
                onClick={() => onNavigate('terms')}
                className="inline-flex min-h-9 items-center gap-1 hover:text-[#16422C]"
              >
                <ShieldCheck className="h-3.5 w-3.5 text-[#16422C]" aria-hidden="true" />
                <span>{t('auth.legalConsent.termsLink')}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('privacy')}
                className="inline-flex min-h-9 items-center hover:text-[#16422C]"
              >
                {t('auth.legalConsent.privacyLink')}
              </button>
            </div>
            <div className="flex items-center gap-2 sm:hidden">
              <LanguageSwitcher />
            </div>
          </div>

          {!session && (
            <ActionButton variant="forest" size="sm" fullWidth onClick={onOpenAuthModal}>
              {t('common.authMenuCta')}
            </ActionButton>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
};

