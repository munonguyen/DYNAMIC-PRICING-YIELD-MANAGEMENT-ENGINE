import { MessageSquare } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { AuthSession, PublishedListing, RoleCode } from '@shared/types/marketplace';
import { VenueChatWorkspace } from './VenueChatWorkspace';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';

interface Props {
  open: boolean;
  aboveMobileNavigation?: boolean;
  hideTrigger?: boolean;
  onToggleOpen: (next: boolean) => void;
  activeProviderId: string | null;
  onSelectProviderId: (providerId: string | null) => void;
  contextListing: PublishedListing | null;
  listings: PublishedListing[];
  activeRole: RoleCode;
  session: AuthSession | null;
}

export function FloatingChatWidget({
  open,
  aboveMobileNavigation = false,
  hideTrigger = false,
  onToggleOpen,
  activeProviderId,
  onSelectProviderId,
  contextListing,
  listings,
  activeRole,
  session,
}: Props) {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();

  if (activeRole === 'ADMIN' || activeRole === 'ACCOUNTANT' || activeRole === 'MODERATOR') return null;

  const bottom = aboveMobileNavigation
    ? 'bottom-[calc(var(--mobile-nav-height)+env(safe-area-inset-bottom)+0.65rem)] md:bottom-6'
    : 'bottom-6';

  if (!open) {
    if (hideTrigger) return null;
    return (
      <button
        type="button"
        onClick={() => onToggleOpen(true)}
        aria-label={t('common.chatWithVenue')}
        className={`fixed right-3 sm:right-6 z-40 inline-flex h-11 w-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#16422C] ring-2 ring-white/95 sm:ring-0 sm:h-auto sm:w-auto sm:px-5 sm:py-3 text-xs sm:text-sm font-bold text-white shadow-[0_10px_26px_rgba(12,38,26,0.3)] transition hover:bg-[#1E583B] active:scale-95 ${bottom}`}
      >
        <MessageSquare className="h-4 w-4 text-[#E7F7D4]" aria-hidden="true" />
        <span className="sr-only sm:not-sr-only">{t('common.chatWithVenue')}</span>
      </button>
    );
  }

  return (
    <AnimatePresence>
      <motion.div
        key="arenapulse-messenger-modal"
        initial={prefersReduced ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.18 }}
        className="fixed inset-0 z-50 flex items-end justify-center bg-[#091814]/65 p-0 backdrop-blur-xs sm:items-center sm:p-5"
        onClick={() => onToggleOpen(false)}
      >
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.98 }}
          transition={{ duration: 0.22, ease: EXPO_EASE }}
          onClick={(e) => e.stopPropagation()}
          className="max-h-[90dvh] w-full max-w-4xl overflow-hidden rounded-t-[26px] sm:max-h-none sm:rounded-none"
        >
          <VenueChatWorkspace
            mode="USER"
            session={session}
            activeRole={activeRole}
            listings={listings}
            tenantId={activeProviderId ?? contextListing?.tenantId}
            onSelectTenantId={(id) => onSelectProviderId(id)}
            onClose={() => onToggleOpen(false)}
          />
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
