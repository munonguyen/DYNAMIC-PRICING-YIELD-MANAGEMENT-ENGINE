import { MessageSquare } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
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
  const prefersReduced = useReducedMotion();

  if (activeRole === 'ADMIN' || activeRole === 'ACCOUNTANT' || activeRole === 'MODERATOR') return null;

  const bottom = aboveMobileNavigation
    ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))] md:bottom-6'
    : 'bottom-6';

  if (!open) {
    if (hideTrigger) return null;
    return (
      <button
        type="button"
        onClick={() => onToggleOpen(true)}
        className={`fixed right-4 sm:right-6 z-40 inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#16422C] px-4 py-2.5 sm:px-5 sm:py-3 text-xs sm:text-sm font-bold text-white shadow-[0_12px_30px_rgba(12,38,26,0.32)] transition hover:bg-[#1E583B] ${bottom}`}
      >
        <MessageSquare className="h-4 w-4 text-[#E7F7D4]" aria-hidden="true" />
        Chat với sân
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
        className="fixed inset-0 z-50 flex items-center justify-center bg-[#091814]/65 p-3 backdrop-blur-xs sm:p-5"
        onClick={() => onToggleOpen(false)}
      >
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.98 }}
          transition={{ duration: 0.22, ease: EXPO_EASE }}
          onClick={(e) => e.stopPropagation()}
          className="w-full max-w-4xl"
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
