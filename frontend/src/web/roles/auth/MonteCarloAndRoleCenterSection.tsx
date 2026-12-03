import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type {
  AppPageId,
  AuthSession,
  CourtServiceOption,
  LessorApplicationRecord,
  PublishedListing,
  ReconciliationSummary,
  RoleCode,
  SlotListingQuote,
  SportTypeItem,
  VenueProviderInfo,
} from '@shared/types/marketplace';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { EXPO_EASE, ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { ArenaPulseLogo } from '@shared/components/ui/ArenaPulseLogo';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { LessorOnboardingSection } from '@web/roles/lessor/components/LessorOnboardingSection';
import { LessorPartnerPortal, type LessorPortalTabId } from '@web/roles/lessor/components/LessorPartnerPortal';
import { AdminExecutivePortal } from '@web/roles/admin/components/AdminExecutivePortal';
import { AccountantAuditPortal } from '@web/roles/accountant/components/AccountantAuditPortal';
import { ModeratorTrustCenter } from '@web/roles/moderator/ModeratorTrustCenter';
import type { AdminHeaderTabId } from '@web/layouts/FairwayHeader';

interface MonteCarloAndRoleCenterSectionProps {
  activeRole: RoleCode;
  onSelectRole: (role: RoleCode) => void;
  sports: SportTypeItem[];
  onAddSportDemo: (code: string, name: string) => Promise<void>;
  staffChatEnabled: boolean;
  onToggleStaffChat: () => void;
  onOpenChatDrawer: () => void;
  session: AuthSession | null;
  authModalOpen: boolean;
  modalOnly?: boolean;
  onCloseAuthModal: () => void;
  onAuthenticated: (s: AuthSession) => void;
  onLogout?: () => void;
  onOpenInternalLogin?: () => void;
  onNavigate?: (page: AppPageId) => void;
  onOpenPublicShop?: (providerId: string) => void;
  lessorTab?: LessorPortalTabId;
  onSelectLessorTab?: (tab: LessorPortalTabId) => void;
  controlledAdminTab?: AdminHeaderTabId;
  onSelectAdminTab?: (tab: AdminHeaderTabId) => void;
  listings?: PublishedListing[];
  onUpdateListingServices?: (groupId: string, nextServices: CourtServiceOption[]) => void;
  onUpdateListingPricing?: (
    groupId: string,
    patch: { basePrice: number; minPrice: number; maxPrice: number; depositPercent: number }
  ) => void;
  onToggleListingPublished?: (groupId: string) => void;
  onCreateListingSlot?: (groupId: string, start: string, end: string) => Promise<void>;
  onCreateNewListing?: (newListing: PublishedListing) => Promise<string | void>;
  onUpdateProviderProfile?: (
    providerId: string,
    patch: Partial<Pick<VenueProviderInfo, 'shopSlogan' | 'voucherLabel' | 'responseTimeLabel'>>
  ) => void;
  onUploadCourtPhoto?: (
    groupId: string,
    file: File,
    caption: string,
    isCover: boolean
  ) => Promise<{ persistedToBackend: boolean }>;
  onPreviewCourt?: (listing: PublishedListing) => void;
}

const INTERNAL_ROLES: RoleCode[] = ['MANAGER', 'STAFF', 'ACCOUNTANT', 'ADMIN', 'MODERATOR'];

export const MonteCarloAndRoleCenterSection: React.FC<MonteCarloAndRoleCenterSectionProps> = ({
  activeRole,
  sports,
  onAddSportDemo,
  staffChatEnabled,
  onToggleStaffChat,
  onOpenChatDrawer,
  session,
  authModalOpen,
  modalOnly = false,
  onCloseAuthModal,
  onAuthenticated,
  onLogout,
  onOpenInternalLogin,
  onNavigate,
  onOpenPublicShop,
  lessorTab,
  onSelectLessorTab,
  controlledAdminTab,
  onSelectAdminTab,
  listings = [],
  onUpdateListingServices,
  onUpdateListingPricing,
  onToggleListingPublished,
  onCreateListingSlot,
  onCreateNewListing,
  onUpdateProviderProfile,
  onUploadCourtPhoto,
  onPreviewCourt,
}) => {
  const { t } = useTranslation();
  const [internalAdminTab, setInternalAdminTab] = useState<AdminHeaderTabId>('OPERATIONS');
  const internalTab = controlledAdminTab ?? internalAdminTab;
  const setInternalTab = (tab: AdminHeaderTabId) => {
    setInternalAdminTab(tab);
    onSelectAdminTab?.(tab);
  };
  const [reconciliation, setReconciliation] = useState<ReconciliationSummary | null>(null);
  const [kycQueue, setKycQueue] = useState<LessorApplicationRecord[]>([]);
  const [reviewingId, setReviewingId] = useState<string | null>(null);

  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  const isInternalAuthorized = Boolean(session && INTERNAL_ROLES.includes(activeRole));
  const canReviewKyc = activeRole === 'ADMIN' || activeRole === 'ACCOUNTANT' || activeRole === 'MODERATOR';
  const canLoadReconciliation = activeRole === 'ADMIN' || activeRole === 'ACCOUNTANT';

  useEffect(() => {
    if (!isInternalAuthorized || !canLoadReconciliation) {
      setReconciliation(null);
      return;
    }
    const request = new AbortController();
    let loading = false;
    const refresh = async () => {
      if (loading) return;
      loading = true;
      try {
        const data = await marketplaceApi.getReconciliation(request.signal);
        if (!request.signal.aborted) setReconciliation(data);
      } catch {
        if (!request.signal.aborted) setReconciliation(null);
      } finally {
        loading = false;
      }
    };
    setReconciliation(null);
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, 15_000);
    return () => {
      request.abort();
      window.clearInterval(timer);
    };
  }, [isInternalAuthorized, canLoadReconciliation, session?.userId]);

  useEffect(() => {
    if (!isInternalAuthorized) return;
    if (canReviewKyc) {
      marketplaceApi.listLessorApplicationsInternal().then(setKycQueue).catch(() => setKycQueue([]));
    }
  }, [isInternalAuthorized, canReviewKyc]);

  const handleReviewApplication = async (
    applicationId: string,
    decision: 'APPROVED' | 'REJECTED',
    customNote?: string
  ) => {
    setReviewingId(applicationId);
    try {
      const note =
        customNote?.trim() ||
        (decision === 'APPROVED'
          ? t('userExtra.roleCenter.kycApproveNote')
          : t('userExtra.roleCenter.kycRejectNote'));
      const updated = await marketplaceApi.reviewLessorApplicationInternal(
        applicationId,
        decision,
        note
      );
      setKycQueue((prev) => prev.map((item) => (item.id === applicationId ? updated : item)));
    } finally {
      setReviewingId(null);
    }
  };

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const auth = await marketplaceApi.authenticate(loginUsername, loginPassword, 'LOGIN');
    onAuthenticated(auth);
    onCloseAuthModal();
  };

  return (
    <div className={modalOnly ? '' : 'bg-[#F7F9F8]'}>
      {!modalOnly &&
        (!session ? (
          <section id="command-center" className="py-16 sm:py-24">
            <div className="mx-auto max-w-[960px] px-4 sm:px-8">
              <ScrollReveal className="rounded-[30px] border border-neutral-200/90 bg-white p-7 sm:p-11 shadow-[0_24px_60px_rgba(15,23,42,0.06)] space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[#16422C]">
                    {t('userExtra.roleCenter.portalEyebrow')}
                  </span>
                  <span className="rounded-full bg-[#F4F8F4] border border-[#16422C]/20 px-3 py-1 text-[11px] font-semibold text-[#16422C]">
                    {t('userExtra.roleCenter.sessionBadge')}
                  </span>
                </div>

                <div>
                  <h2 className="text-2xl sm:text-[34px] font-semibold tracking-[-0.025em] leading-[1.15] text-[#0F172A]">
                    {t('userExtra.roleCenter.heroTitle')}
                  </h2>
                  <p className="mt-3 text-sm leading-relaxed text-neutral-600">
                    {t('userExtra.roleCenter.heroDescBefore')}
                    <strong>{t('userExtra.roleCenter.heroDescRole')}</strong>
                    {t('userExtra.roleCenter.heroDescAfter')}
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                  {[
                    {
                      title: t('userExtra.roleCenter.step1Title'),
                      desc: t('userExtra.roleCenter.step1Desc'),
                    },
                    {
                      title: t('userExtra.roleCenter.step2Title'),
                      desc: t('userExtra.roleCenter.step2Desc'),
                    },
                    {
                      title: t('userExtra.roleCenter.step3Title'),
                      desc: t('userExtra.roleCenter.step3Desc'),
                    },
                  ].map((stepCard) => (
                    <div
                      key={stepCard.title}
                      className="rounded-2xl border border-neutral-200/75 bg-[#F8FAFC] p-4"
                    >
                      <div className="font-semibold text-[#0F172A]">{stepCard.title}</div>
                      <p className="mt-1 text-[11px] leading-relaxed text-neutral-500">
                        {stepCard.desc}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-100 pt-5">
                  <span className="text-xs text-neutral-500">
                    {t('userExtra.roleCenter.footerNote')}
                  </span>
                  <ActionButton
                    variant="forest"
                    size="lg"
                    arrow="right"
                    onClick={() => onOpenInternalLogin?.()}
                  >
                    {t('userExtra.roleCenter.loginCta')}
                  </ActionButton>
                </div>
              </ScrollReveal>
            </div>
          </section>
        ) : !isInternalAuthorized ? (
          <LessorOnboardingSection
            sports={sports}
            onNavigateInternalLogin={() => onOpenInternalLogin?.()}
          />
        ) : activeRole === 'MANAGER' || activeRole === 'STAFF' ? (
          <LessorPartnerPortal
            session={session}
            activeRole={activeRole}
            sports={sports}
            listings={listings}
            staffChatEnabled={staffChatEnabled}
            onToggleStaffChat={onToggleStaffChat}
            onOpenChatDrawer={onOpenChatDrawer}
            onNavigate={onNavigate}
            onOpenPublicShop={onOpenPublicShop}
            onPreviewCourt={onPreviewCourt}
            controlledTab={lessorTab}
            onSelectTab={onSelectLessorTab}
            onUpdateListingPricing={(gid, patch) => onUpdateListingPricing?.(gid, patch)}
            onUpdateListingServices={(gid, srv) => onUpdateListingServices?.(gid, srv)}
            onToggleListingPublished={(gid) => onToggleListingPublished?.(gid)}
            onCreateListingSlot={async (id, start, end) => {
              if (!onCreateListingSlot) throw new Error(t('userExtra.roleCenter.createSlotUnavailable'));
              await onCreateListingSlot(id, start, end);
            }}
            onCreateNewListing={async (item) => {
              if (!onCreateNewListing) throw new Error(t('userExtra.roleCenter.createListingUnavailable'));
              await onCreateNewListing(item);
            }}
            onUpdateProviderProfile={(pid, patch) => onUpdateProviderProfile?.(pid, patch)}
            onUploadCourtPhoto={onUploadCourtPhoto}
            onLogout={onLogout}
          />
        ) : activeRole === 'ACCOUNTANT' ? (
          <AccountantAuditPortal
            session={session}
            sports={sports}
            controlledTab={internalTab}
            onSelectTab={setInternalTab}
            onNavigate={onNavigate}
            onOpenPublicShop={onOpenPublicShop}
            onLogout={onLogout}
          />
        ) : activeRole === 'MODERATOR' ? (
          <ModeratorTrustCenter
            session={session}
            controlledAdminTab={internalTab}
            kycQueue={kycQueue}
            reviewingId={reviewingId}
            onReviewPartnerApplication={handleReviewApplication}
            onLogout={onLogout}
          />
        ) : (
          <AdminExecutivePortal
            session={session}
            activeRole={activeRole}
            sports={sports}
            onAddSportDemo={onAddSportDemo}
            listings={listings}
            reconciliation={reconciliation}
            kycQueue={kycQueue}
            reviewingId={reviewingId}
            onReviewApplication={handleReviewApplication}
            staffChatEnabled={staffChatEnabled}
            onToggleStaffChat={onToggleStaffChat}
            onOpenChatDrawer={onOpenChatDrawer}
            onNavigate={onNavigate}
            onOpenPublicShop={onOpenPublicShop}
            onPreviewCourt={onPreviewCourt}
            controlledTab={internalTab}
            onSelectTab={setInternalTab}
            onUpdateListingServices={onUpdateListingServices}
            onUpdateListingPricing={onUpdateListingPricing}
            onToggleListingPublished={onToggleListingPublished}
            onCreateNewListing={onCreateNewListing}
            onUpdateProviderProfile={onUpdateProviderProfile}
            onUploadCourtPhoto={onUploadCourtPhoto}
            onLogout={onLogout}
          />
        ))}

      {/* Optional Modal Fallback */}
      <AnimatePresence>
        {authModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs overscroll-contain"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 10 }}
              transition={{ duration: 0.24, ease: EXPO_EASE }}
              role="dialog"
              aria-modal="true"
              aria-labelledby="auth-modal-heading"
              className="w-full max-w-md rounded-[28px] bg-white p-7 text-[#0F172A] shadow-2xl border border-neutral-200"
            >
              <div className="flex items-center justify-between">
                <div className="space-y-1.5">
                  <ArenaPulseLogo variant="dark" size="sm" />
                  <h3 id="auth-modal-heading" className="text-lg font-semibold">
                    {t('userExtra.roleCenter.modalTitle')}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label={t('userExtra.roleCenter.closeModalAria')}
                  onClick={onCloseAuthModal}
                  className="self-start rounded-full px-2.5 py-1 text-xs font-medium text-neutral-500 hover:bg-neutral-100"
                >
                  {t('common.close')}
                </button>
              </div>
              <form onSubmit={handleLoginSubmit} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="fairway-user" className="mb-1 block text-xs font-medium text-neutral-700">
                    {t('userExtra.roleCenter.usernameLabel')}
                  </label>
                  <input
                    id="fairway-user"
                    name="username"
                    type="text"
                    required
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    className="w-full rounded-2xl border border-neutral-200 bg-[#F8F9FA] px-4 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="fairway-pass" className="mb-1 block text-xs font-medium text-neutral-700">
                    {t('userExtra.roleCenter.passwordLabel')}
                  </label>
                  <input
                    id="fairway-pass"
                    name="password"
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className="w-full rounded-2xl border border-neutral-200 bg-[#F8F9FA] px-4 py-2.5 text-sm"
                  />
                </div>
                <ActionButton type="submit" variant="forest" size="md" className="w-full">
                  {t('userExtra.roleCenter.submitLogin')}
                </ActionButton>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
