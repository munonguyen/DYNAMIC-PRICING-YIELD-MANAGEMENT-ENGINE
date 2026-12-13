import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { MessageSquare, Sparkles, UserRound, Users, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { AuthSession, PublishedListing, RoleCode } from '@shared/types/marketplace';
import { CommunityChatWorkspace } from './CommunityChatWorkspace';
import { VenueChatWorkspace } from './VenueChatWorkspace';
import { CourtAdvisorPanel } from './CourtAdvisorPanel';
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

type FloatingChatTab = 'COMMUNITY' | 'ADVISOR' | 'STAFF';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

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
  const dialogTitleId = useId();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const isUserMode = activeRole === 'USER';
  const [activeTab, setActiveTab] = useState<FloatingChatTab>(() =>
    activeRole === 'USER' ? 'COMMUNITY' : 'STAFF'
  );

  // Reset to default Community Messenger tab for USER whenever role or user session changes
  useEffect(() => {
    setActiveTab(activeRole === 'USER' ? 'COMMUNITY' : 'STAFF');
  }, [activeRole, session?.userId, session?.accessToken]);

  // Escape-to-close, focus entry, focus trap, and focus restoration on close
  useEffect(() => {
    if (!open) return;

    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const raf = window.requestAnimationFrame(() => {
      const container = dialogRef.current;
      if (!container) return;
      const firstFocusable = container.querySelector<HTMLElement>(FOCUSABLE_SELECTOR);
      (firstFocusable ?? container).focus();
    });

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onToggleOpen(false);
        return;
      }
      if (event.key === 'Tab' && dialogRef.current) {
        const focusables = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
        ).filter((el) => el.offsetParent !== null);
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const current = document.activeElement;
        if (event.shiftKey) {
          if (current === first || !dialogRef.current.contains(current)) {
            event.preventDefault();
            last.focus();
          }
        } else if (current === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(raf);
      document.removeEventListener('keydown', onKeyDown);
      const restoreTarget = triggerRef.current ?? previousFocusRef.current;
      if (restoreTarget && typeof restoreTarget.focus === 'function') {
        window.requestAnimationFrame(() => restoreTarget.focus());
      }
    };
  }, [open, onToggleOpen]);

  const handleMessageVenueFromAdvisor = useCallback(
    (tenantId: string) => {
      onSelectProviderId(tenantId);
      setActiveTab('STAFF');
    },
    [onSelectProviderId]
  );

  if (activeRole === 'ADMIN' || activeRole === 'ACCOUNTANT' || activeRole === 'MODERATOR') {
    return null;
  }

  const bottom = aboveMobileNavigation
    ? 'bottom-[calc(var(--mobile-nav-height)+env(safe-area-inset-bottom)+0.65rem)] md:bottom-6'
    : 'bottom-6';

  if (!open) {
    if (hideTrigger) return null;
    return (
      <button
        ref={triggerRef}
        type="button"
        onClick={() => onToggleOpen(true)}
        aria-label={t('common.chatWithVenue')}
        className={`fixed right-3 sm:right-6 z-40 inline-flex h-11 w-11 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#16422C] ring-2 ring-white/95 sm:ring-0 sm:h-auto sm:w-auto sm:px-5 sm:py-3 text-xs sm:text-sm font-bold text-white shadow-[0_10px_26px_rgba(12,38,26,0.3)] transition hover:bg-[#1E583B] active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C] ${bottom}`}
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
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={dialogTitleId}
          tabIndex={-1}
          initial={prefersReduced ? false : { opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 10, scale: 0.98 }}
          transition={{ duration: 0.22, ease: EXPO_EASE }}
          onClick={(e) => e.stopPropagation()}
          className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-[26px] bg-white shadow-2xl sm:max-h-[90dvh] sm:rounded-[26px]"
        >
          <span id={dialogTitleId} className="sr-only">
            {t('courtAdvisor.dialogAria')}
          </span>

          {isUserMode ? (
            <>
              {/* Shared Modal Header with Tab Switcher + Accessible Close */}
              <div className="flex items-center justify-between gap-2 bg-[#16422C] px-3.5 py-2.5 text-white sm:px-5">
                <div
                  role="tablist"
                  aria-label={t('courtAdvisor.tabs.tablistAria')}
                  className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto"
                >
                  <button
                    type="button"
                    role="tab"
                    id="floating-chat-tab-community"
                    aria-selected={activeTab === 'COMMUNITY'}
                    aria-controls="floating-chat-panel-community"
                    onClick={() => setActiveTab('COMMUNITY')}
                    className={`inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E7F7D4] ${
                      activeTab === 'COMMUNITY'
                        ? 'bg-[#E7F7D4] text-[#0B2217] shadow-2xs'
                        : 'bg-white/10 text-white/90 hover:bg-white/20'
                    }`}
                  >
                    <Users className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">{t('courtAdvisor.tabs.community')}</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    id="floating-chat-tab-advisor"
                    aria-selected={activeTab === 'ADVISOR'}
                    aria-controls="floating-chat-panel-advisor"
                    onClick={() => setActiveTab('ADVISOR')}
                    className={`inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E7F7D4] ${
                      activeTab === 'ADVISOR'
                        ? 'bg-[#E7F7D4] text-[#0B2217] shadow-2xs'
                        : 'bg-white/10 text-white/90 hover:bg-white/20'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">{t('courtAdvisor.tabs.advisor')}</span>
                  </button>

                  <button
                    type="button"
                    role="tab"
                    id="floating-chat-tab-staff"
                    aria-selected={activeTab === 'STAFF'}
                    aria-controls="floating-chat-panel-staff"
                    onClick={() => setActiveTab('STAFF')}
                    className={`inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-bold transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E7F7D4] ${
                      activeTab === 'STAFF'
                        ? 'bg-[#E7F7D4] text-[#0B2217] shadow-2xs'
                        : 'bg-white/10 text-white/90 hover:bg-white/20'
                    }`}
                  >
                    <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="whitespace-nowrap">{t('courtAdvisor.tabs.staff')}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onToggleOpen(false)}
                  aria-label={t('courtAdvisor.closeModalAria')}
                  className="grid h-10 w-10 shrink-0 cursor-pointer place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E7F7D4]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {/* Active Tab Panel (keep AI panel mounted across tab switches; lazy-mount Community & Staff chat) */}
              <div className="min-h-0 flex-1 overflow-y-auto">
                {activeTab === 'COMMUNITY' && (
                  <div
                    role="tabpanel"
                    id="floating-chat-panel-community"
                    aria-labelledby="floating-chat-tab-community"
                  >
                    <CommunityChatWorkspace session={session} />
                  </div>
                )}
                <div
                  role="tabpanel"
                  id="floating-chat-panel-advisor"
                  aria-labelledby="floating-chat-tab-advisor"
                  hidden={activeTab !== 'ADVISOR'}
                  className={activeTab === 'ADVISOR' ? '' : 'hidden'}
                >
                  <CourtAdvisorPanel
                    session={session}
                    contextListing={contextListing}
                    listings={listings}
                    onMessageVenue={handleMessageVenueFromAdvisor}
                    onSwitchToStaffTab={() => setActiveTab('STAFF')}
                  />
                </div>
                {activeTab === 'STAFF' && (
                  <div
                    role="tabpanel"
                    id="floating-chat-panel-staff"
                    aria-labelledby="floating-chat-tab-staff"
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
                  </div>
                )}
              </div>
            </>
          ) : (
            /* STAFF / MANAGER: preserve existing venue messages only */
            <VenueChatWorkspace
              mode="USER"
              session={session}
              activeRole={activeRole}
              listings={listings}
              tenantId={activeProviderId ?? contextListing?.tenantId}
              onSelectTenantId={(id) => onSelectProviderId(id)}
              onClose={() => onToggleOpen(false)}
            />
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
