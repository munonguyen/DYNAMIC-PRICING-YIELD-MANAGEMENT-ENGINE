import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  CheckCircle2,
  Database,
  FileEdit,
  Megaphone,
  MessageSquare,
  ShieldCheck,
  Users,
} from 'lucide-react';
import type {
  AdminAuditLogEntry,
  AdminUserAccount,
  AnalyticsDashboardData,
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
import { formatVnd, marketplaceApi } from '@shared/api/marketplaceApi';
import { fetchAdminAuditLogsPage, fetchAdminUsersPage } from '@shared/api/paginationApi';
import { EXPO_EASE, ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { AdminPlatformDashboard } from './AdminPlatformDashboard';
import { AdminAccountManager } from './AdminAccountManager';
import { AdminPartnerGovernance } from './AdminPartnerGovernance';
import { AdminKycReviewPanel } from './AdminKycReviewPanel';
import { PayOsReviewPanel } from '@web/roles/accountant/components/PayOsReviewPanel';
import { ModeratorTrustCenter } from '@web/roles/moderator/ModeratorTrustCenter';
import type { AdminHeaderTabId } from '@web/layouts/FairwayHeader';

interface AdminExecutivePortalProps {
  session: AuthSession;
  activeRole: RoleCode;
  sports: SportTypeItem[];
  onAddSportDemo: (code: string, name: string) => Promise<void>;
  listings: PublishedListing[];
  reconciliation: ReconciliationSummary | null;
  kycQueue: LessorApplicationRecord[];
  reviewingId: string | null;
  onReviewApplication: (
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    customNote?: string
  ) => void;
  staffChatEnabled: boolean;
  onToggleStaffChat: () => void;
  onOpenChatDrawer: () => void;
  onNavigate?: (page: AppPageId) => void;
  onOpenPublicShop?: (providerId: string) => void;
  onPreviewCourt?: (listing: PublishedListing) => void;
  controlledTab?: AdminHeaderTabId;
  onSelectTab?: (tab: AdminHeaderTabId) => void;
  onUpdateListingServices?: (groupId: string, nextServices: CourtServiceOption[]) => void;
  onUpdateListingPricing?: (
    groupId: string,
    patch: { basePrice: number; minPrice: number; maxPrice: number; depositPercent: number }
  ) => void;
  onToggleListingPublished?: (groupId: string) => void;
  onUpdateListingSlots?: (groupId: string, nextSlots: SlotListingQuote[]) => void;
  onCreateNewListing?: (newListing: PublishedListing) => void;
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
  onLogout?: () => void;
}

const RBAC_MATRIX_ROWS: {
  capabilityKey: string;
  scopeKey: string;
  admin: boolean;
  manager: boolean;
  accountant: boolean;
  staff: boolean;
  user: boolean;
}[] = [
  {
    capabilityKey: 'opsExtra.admin.execPortal.rbac.cap1',
    scopeKey: 'opsExtra.admin.execPortal.rbac.scope1',
    admin: true,
    manager: true,
    accountant: false,
    staff: false,
    user: false,
  },
  {
    capabilityKey: 'opsExtra.admin.execPortal.rbac.cap2',
    scopeKey: 'opsExtra.admin.execPortal.rbac.scope2',
    admin: true,
    manager: false,
    accountant: false,
    staff: false,
    user: false,
  },
  {
    capabilityKey: 'opsExtra.admin.execPortal.rbac.cap3',
    scopeKey: 'opsExtra.admin.execPortal.rbac.scope3',
    admin: true,
    manager: false,
    accountant: false,
    staff: false,
    user: false,
  },
  {
    capabilityKey: 'opsExtra.admin.execPortal.rbac.cap4',
    scopeKey: 'opsExtra.admin.execPortal.rbac.scope4',
    admin: true,
    manager: true,
    accountant: false,
    staff: false,
    user: false,
  },
  {
    capabilityKey: 'opsExtra.admin.execPortal.rbac.cap5',
    scopeKey: 'opsExtra.admin.execPortal.rbac.scope5',
    admin: true,
    manager: true,
    accountant: true,
    staff: false,
    user: false,
  },
  {
    capabilityKey: 'opsExtra.admin.execPortal.rbac.cap6',
    scopeKey: 'opsExtra.admin.execPortal.rbac.scope6',
    admin: true,
    manager: true,
    accountant: false,
    staff: true,
    user: false,
  },
  {
    capabilityKey: 'opsExtra.admin.execPortal.rbac.cap7',
    scopeKey: 'opsExtra.admin.execPortal.rbac.scope7',
    admin: true,
    manager: true,
    accountant: true,
    staff: true,
    user: true,
  },
];

export const AdminExecutivePortal: React.FC<AdminExecutivePortalProps> = ({
  session,
  activeRole,
  sports,
  onAddSportDemo,
  listings,
  reconciliation,
  kycQueue,
  reviewingId,
  onReviewApplication,
  staffChatEnabled,
  onToggleStaffChat,
  onOpenChatDrawer,
  onNavigate,
  onOpenPublicShop,
  controlledTab,
  onSelectTab,
  onToggleListingPublished,
  onLogout,
}) => {
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith('vi');
  const isAdmin = activeRole === 'ADMIN';
  const [internalTabState, setInternalTabState] = useState<AdminHeaderTabId>('OPERATIONS');
  const activeTab = controlledTab ?? internalTabState;
  const setActiveTab = (tab: AdminHeaderTabId) => {
    setInternalTabState(tab);
    onSelectTab?.(tab);
  };

  const [newSportCode, setNewSportCode] = useState('');
  const [newSportName, setNewSportName] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [platformDays, setPlatformDays] = useState<number>(7);
  const [platformAnalytics, setPlatformAnalytics] = useState<AnalyticsDashboardData | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState<boolean>(true);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);
  const [reindexingEs, setReindexingEs] = useState<boolean>(false);
  const [tenants, setTenants] = useState<import('@shared/types/marketplace').AdminTenantOverview[]>([]);
  const [accountTotals, setAccountTotals] = useState<{ total: number; active: number }>({
    total: 0,
    active: 0,
  });
  const [accountsLive, setAccountsLive] = useState<boolean>(false);
  const [accountsLoading, setAccountsLoading] = useState<boolean>(false);
  const [recentAuditLogs, setRecentAuditLogs] = useState<AdminAuditLogEntry[]>([]);

  const loadPlatformAnalytics = async () => {
    setReindexingEs(true);
    setAnalyticsLoading(true);
    setAnalyticsError(null);
    try {
      const data = await marketplaceApi.fetchPlatformAnalytics(platformDays, listings);
      setPlatformAnalytics(data);
    } catch (err) {
      setPlatformAnalytics(null);
      setAnalyticsError(
        err instanceof Error && err.message
          ? err.message
          : isVi
            ? 'Không thể tải dữ liệu phân tích nền tảng.'
            : 'Unable to load platform analytics.'
      );
    } finally {
      setAnalyticsLoading(false);
      setReindexingEs(false);
    }
  };

  const loadAdminAccounts = useCallback(async () => {
    setAccountsLoading(true);
    try {
      const [allPage, activePage] = await Promise.all([
        fetchAdminUsersPage({ page: 0, size: 1 }),
        fetchAdminUsersPage({ page: 0, size: 1, status: 'ACTIVE' }),
      ]);
      setAccountTotals({
        total: allPage.totalElements,
        active: activePage.totalElements,
      });
      setAccountsLive(true);
      fetchAdminAuditLogsPage({ page: 0, size: 8 })
        .then((pageRes) => setRecentAuditLogs(pageRes.items))
        .catch(() => {
          // Silently ignore if backend audit endpoint is unavailable
        });
    } catch {
      setAccountTotals({ total: 0, active: 0 });
      setAccountsLive(false);
    } finally {
      setAccountsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab !== 'OPERATIONS') return;
    let active = true;
    let loading = false;
    const poll = async () => {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const data = await marketplaceApi.fetchPlatformAnalytics(platformDays, listings);
        if (active) {
          setPlatformAnalytics(data);
          setAnalyticsError(null);
        }
      } catch (err) {
        if (active) {
          setPlatformAnalytics(null);
          setAnalyticsError(
            err instanceof Error && err.message
              ? err.message
              : isVi
                ? 'Không thể đồng bộ dữ liệu phân tích nền tảng.'
                : 'Unable to sync platform analytics.'
          );
        }
      } finally {
        loading = false;
        if (active) setAnalyticsLoading(false);
      }
    };
    void poll();
    const timer = window.setInterval(poll, 20_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [activeTab, platformDays, listings]);

  useEffect(() => {
    void loadAdminAccounts();
  }, [loadAdminAccounts, activeRole]);

  const flashToast = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(null), 3000);
  };

  const accountStats = useMemo(() => {
    const totalAccounts = accountTotals.total;
    const activeAccounts = accountTotals.active;
    const lockedAccounts = Math.max(0, totalAccounts - activeAccounts);
    return {
      totalAccounts,
      activeAccounts,
      lockedAccounts,
    };
  }, [accountTotals]);

  useEffect(() => {
    let active = true;
    marketplaceApi.fetchAdminTenantsStrict().then((rows) => {
      if (active) setTenants(rows);
    }).catch(() => {
      if (active) setTenants([]);
    });
    return () => { active = false; };
  }, [activeRole]);

  const platformStats = useMemo(() => ({
    totalProviders: tenants.length,
    publishedCount: tenants.reduce((total, tenant) => total + tenant.publishedGroupCount, 0),
    totalGroups: tenants.reduce((total, tenant) => total + tenant.groupCount, 0),
    pendingKycCount: kycQueue.filter((application) => application.status === 'PENDING_REVIEW').length,
    totalPhysicalCourts: tenants.reduce((total, tenant) => total + tenant.unitCount, 0),
  }), [tenants, kycQueue]);

  const navItems: {
    id: AdminHeaderTabId;
    label: string;
    subtitle: string;
    badge?: string;
    adminOnly?: boolean;
  }[] = [
    {
      id: 'OPERATIONS',
      label: isAdmin ? t('opsExtra.admin.execPortal.nav.opsAdmin') : t('opsExtra.admin.execPortal.nav.opsAccountant'),
      subtitle: t('opsExtra.admin.execPortal.nav.opsSub'),
      badge: `${platformStats.publishedCount}/${platformStats.totalGroups}`,
    },
    {
      id: 'USER_ACCOUNTS',
      label: t('opsExtra.admin.execPortal.nav.accounts'),
      subtitle: t('opsExtra.admin.execPortal.nav.accountsSub'),
      badge: t('opsExtra.admin.execPortal.nav.accountsBadge', { count: accountStats.totalAccounts }),
      adminOnly: true,
    },
    {
      id: 'LESSOR_INSPECTOR',
      label: t('opsExtra.admin.execPortal.nav.partners'),
      subtitle: t('opsExtra.admin.execPortal.nav.partnersSub'),
      badge: t('opsExtra.admin.execPortal.nav.partnersBadge', { count: platformStats.totalProviders }),
      adminOnly: true,
    },
    {
      id: 'ADMIN_KYC',
      label: t('opsExtra.admin.execPortal.nav.kyc'),
      subtitle: t('opsExtra.admin.execPortal.nav.kycSub'),
      badge:
        platformStats.pendingKycCount > 0
          ? t('opsExtra.admin.execPortal.nav.kycPendingBadge', { count: platformStats.pendingKycCount })
          : `${kycQueue.length}`,
    },
    {
      id: 'FINANCE_LEDGER',
      label: t('opsExtra.admin.execPortal.nav.ledger'),
      subtitle: t('opsExtra.admin.execPortal.nav.ledgerSub'),
      badge: reconciliation?.doubleEntryBalanced ? t('opsExtra.admin.execPortal.nav.balancedBadge') : undefined,
    },
    {
      id: 'COMMUNITY_MODERATION',
      label: t('opsExtra.admin.execPortal.nav.moderation'),
      subtitle: t('opsExtra.admin.execPortal.nav.moderationSub'),
      adminOnly: true,
    },
  ];

  const visibleNavItems = navItems.filter((item) => !item.adminOnly || isAdmin);

  return (
    <section id="command-center" className="py-10 sm:py-12">
      <div className="mx-auto max-w-[1420px] px-4 sm:px-8 space-y-6">
        {/* ===================================================================== */}
        {/* FULL-WIDTH CLASSIC ADMIN HERO BANNER                                  */}
        {/* ===================================================================== */}
        <div className="relative overflow-hidden rounded-[28px] border border-[#0E4F7E]/25 bg-gradient-to-br from-[#0A192F] via-[#0D2E4D] to-[#0E4F7E] p-6 sm:p-8 text-white shadow-[0_22px_54px_rgba(10,25,47,0.2)]">
          <div
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-sky-400/15 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative z-10 flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-sky-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#0A192F]">
                  {isAdmin
                    ? t('opsExtra.admin.execPortal.hero.badgeAdmin')
                    : t('opsExtra.admin.execPortal.hero.badgeAccountant')}
                </span>
                <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-medium text-sky-100">
                  ✓ Scope: PLATFORM (Multi-Tenant Governance)
                </span>
                <span className="rounded-full border border-white/15 bg-black/25 px-3 py-1 text-[11px] text-white/80">
                  {t('opsExtra.admin.execPortal.hero.sessionPrefix').replace(/:+\s*$/, '')}: @{session.username}
                </span>
              </div>

              <h1 className="text-2xl sm:text-[32px] font-bold tracking-[-0.025em] leading-tight text-white">
                {isAdmin
                  ? t('opsExtra.admin.execPortal.hero.titleAdmin')
                  : t('opsExtra.admin.execPortal.hero.titleAccountant')}
              </h1>
              <p className="max-w-2xl text-xs sm:text-sm text-sky-100/85">
                {t('opsExtra.admin.execPortal.hero.summaryPrefix')}{' '}
                <strong>{t('opsExtra.admin.execPortal.hero.partnersCount', { count: platformStats.totalProviders })}</strong> •{' '}
                <strong>
                  {platformStats.publishedCount}/{t('opsExtra.admin.execPortal.hero.groupsCount', { count: platformStats.totalGroups })}
                </strong>{' '}
                ({t('opsExtra.admin.execPortal.hero.physicalCourtsCount', { count: platformStats.totalPhysicalCourts })}) •{' '}
                <strong>{t('opsExtra.admin.execPortal.hero.sportsCount', { count: sports.length })}</strong> {t('opsExtra.admin.execPortal.hero.operatingSuffix')}.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {isAdmin && onNavigate && (
                <>
                  <ActionButton
                    variant="glass"
                    size="sm"
                    arrow="right"
                    onClick={() => onNavigate('pricing')}
                  >
                    {t('opsExtra.admin.execPortal.hero.pricingBtn')}
                  </ActionButton>
                  <button
                    type="button"
                    onClick={() => onNavigate('announcements')}
                    className="inline-flex items-center gap-1.5 rounded-full bg-sky-100 px-4 py-2 text-xs font-bold text-[#0A192F] transition hover:bg-white cursor-pointer"
                  >
                    <Megaphone className="h-3.5 w-3.5" />
                    {t('opsExtra.admin.execPortal.hero.announcementsBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('news')}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                  >
                    <FileEdit className="h-3.5 w-3.5" />
                    {t('opsExtra.admin.execPortal.hero.newsBtn')}
                  </button>
                </>
              )}
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  className="inline-flex items-center rounded-full border border-white/25 bg-black/20 px-4 py-2 text-xs font-semibold text-white hover:bg-black/35 transition cursor-pointer"
                >
                  {t('opsExtra.admin.execPortal.hero.logoutBtn')}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* ===================================================================== */}
        {/* CLASSIC 12-COL SPLIT: 3-COL STICKY SIDEBAR + 9-COL MAIN DASHBOARD     */}
        {/* ===================================================================== */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* LEFT 3 COLS: STICKY CLASSIC SIDEBAR + SYSTEM GOVERNANCE POD */}
          <aside className="lg:col-span-3 lg:sticky lg:top-24 space-y-4">
            <nav
              aria-label={t('opsExtra.admin.execPortal.sidebarNavAria')}
              className="rounded-[26px] border border-neutral-200/90 bg-white p-3.5 shadow-xs space-y-1.5"
            >
              {visibleNavItems.map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveTab(item.id)}
                    className={`w-full rounded-[18px] px-4 py-3 text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-[#0A192F] text-white shadow-sm'
                        : 'text-[#0F172A] hover:bg-[#F4F8FB]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-bold leading-snug">{item.label}</span>
                      {item.badge && (
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums ${
                            active
                              ? 'bg-white/15 text-sky-100'
                              : 'bg-[#F1F5F9] text-neutral-600'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </div>
                    <div
                      className={`mt-0.5 text-[11px] leading-snug ${
                        active ? 'text-sky-100/75' : 'text-neutral-500'
                      }`}
                    >
                      {item.subtitle}
                    </div>
                  </button>
                );
              })}
            </nav>

            <div className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#0F172A]">{t('opsExtra.admin.execPortal.pod.title')}</span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                    analyticsError
                      ? 'bg-rose-50 text-rose-700'
                      : platformAnalytics
                        ? 'bg-[#E6F1F8] text-[#0E4F7E]'
                        : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      analyticsError
                        ? 'bg-rose-500'
                        : platformAnalytics
                          ? 'bg-emerald-500'
                          : 'bg-slate-400'
                    }`}
                  />
                  {analyticsError
                    ? isVi
                      ? 'Lỗi đồng bộ'
                      : 'Sync error'
                    : platformAnalytics
                      ? t('opsExtra.admin.execPortal.pod.dataReady')
                      : t('opsExtra.admin.execPortal.pod.loading')}
                </span>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between rounded-xl bg-[#F8FAFC] px-3 py-2 border border-neutral-200/60">
                  <span className="text-neutral-600">{t('opsExtra.admin.execPortal.pod.doubleEntryLabel')}</span>
                  <span
                    className={`font-bold ${
                      !reconciliation
                        ? 'text-slate-500'
                        : reconciliation.doubleEntryBalanced
                          ? 'text-[#0F766E]'
                          : 'text-amber-700'
                    }`}
                  >
                    {reconciliation
                      ? reconciliation.doubleEntryBalanced
                        ? t('opsExtra.admin.execPortal.pod.debitEqualsCredit')
                        : t('opsExtra.admin.execPortal.pod.needsCheck')
                      : t('opsExtra.admin.execPortal.pod.syncing')}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl bg-[#F8FAFC] px-3 py-2 border border-neutral-200/60">
                  <span className="text-neutral-600">{t('opsExtra.admin.execPortal.pod.activeAccountsLabel')}</span>
                  <span className="font-bold text-[#0E4F7E] tabular-nums">
                    {accountStats.activeAccounts}/{accountStats.totalAccounts}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenChatDrawer}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0F172A] py-2.5 text-[11px] font-semibold text-white hover:bg-[#0E4F7E] transition cursor-pointer"
              >
                <MessageSquare className="h-3.5 w-3.5" />
                {t('opsExtra.admin.execPortal.pod.partnerChatBtn')}
              </button>

              <div
                className={`flex items-center justify-center gap-1.5 pt-1 text-[10.5px] font-semibold ${
                  accountsLive ? 'text-neutral-500' : 'text-amber-700'
                }`}
              >
                <Database className={`h-3 w-3 ${accountsLive ? 'text-[#0E4F7E]' : 'text-amber-600'}`} />
                {accountsLive
                  ? t('opsExtra.admin.execPortal.pod.dbLive')
                  : isVi
                    ? 'Chưa đồng bộ danh sách tài khoản'
                    : 'Account directory not synced'}
              </div>
            </div>
          </aside>

          {/* RIGHT 9 COLS: UPGRADED MULTI-CHART ADMIN WORKSPACE */}
          <div className="lg:col-span-9 min-w-0 space-y-6">
            {/* LIVE FEEDBACK TOAST */}
            <AnimatePresence>
              {toastMsg && (
                <motion.div
                  role="status"
                  aria-live="polite"
                  initial={{ opacity: 0, y: -8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  className="rounded-2xl border border-[#0E4F7E]/30 bg-[#E6F1F8]/80 px-5 py-3 text-xs sm:text-sm font-semibold text-[#0E4F7E] shadow-xs"
                >
                  {toastMsg}
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence mode="wait">
              {/* TAB 1: UPGRADED MULTI-CHART ADMIN DASHBOARD */}
              {activeTab === 'OPERATIONS' && (
                <motion.div
                  key="admin-ops"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.24, ease: EXPO_EASE }}
                  className="space-y-6"
                >
                  {analyticsError && !platformAnalytics && (
                    <div
                      role="alert"
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[24px] border border-rose-200 bg-rose-50 px-5 py-4 text-xs text-rose-900"
                    >
                      <div>
                        <p className="font-bold">
                          {isVi ? 'Không thể tải phân tích nền tảng' : 'Platform analytics unavailable'}
                        </p>
                        <p className="mt-0.5 text-rose-700">{analyticsError}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void loadPlatformAnalytics()}
                        disabled={reindexingEs}
                        className="min-h-10 shrink-0 rounded-full border border-rose-300 bg-white px-4 py-2 text-xs font-bold text-rose-900 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
                      >
                        {isVi ? 'Thử tải lại' : 'Retry'}
                      </button>
                    </div>
                  )}
                  {!platformAnalytics && !analyticsError && analyticsLoading && (
                    <div
                      role="status"
                      className="rounded-[24px] border border-neutral-200 bg-white px-5 py-8 text-center text-xs text-neutral-500"
                    >
                      {isVi ? 'Đang tải phân tích nền tảng…' : 'Loading platform analytics…'}
                    </div>
                  )}
                  {platformAnalytics && (
                    <AdminPlatformDashboard
                      analytics={platformAnalytics}
                      reconciliation={reconciliation}
                      listings={listings}
                      days={platformDays}
                      onChangeDays={setPlatformDays}
                      syncing={reindexingEs}
                      totalProviders={platformStats.totalProviders}
                      publishedGroups={platformStats.publishedCount}
                      totalGroups={platformStats.totalGroups}
                      totalPhysicalCourts={platformStats.totalPhysicalCourts}
                      totalAccounts={accountStats.totalAccounts}
                      activeAccounts={accountStats.activeAccounts}
                      pendingKycCount={platformStats.pendingKycCount}
                      isLiveDb={marketplaceApi.backendConnected}
                      onJumpToTab={(tab) => setActiveTab(tab)}
                      onSyncAll={async () => {
                        setReindexingEs(true);
                        try {
                          const res = await marketplaceApi.triggerElasticsearchReindex();
                          flashToast(res.message);
                          await loadPlatformAnalytics();
                        } finally {
                          setReindexingEs(false);
                        }
                      }}
                    />
                  )}

              {/* Bottom Asymmetric Grid: Sport Category Catalogue + Fast Governance Shortcuts */}
              {isAdmin && (
                <ScrollReveal>
                  <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                  <div className="lg:col-span-7 rounded-[26px] bg-white p-6 border border-neutral-200/90 shadow-xs space-y-4">
                    <div>
                      <span className="text-xs font-bold uppercase tracking-wider text-[#0E4F7E]">
                        {t('opsExtra.admin.execPortal.sports.badge', { count: sports.length })}
                      </span>
                      <h3 className="mt-0.5 text-base font-bold text-[#0F172A]">
                        {t('opsExtra.admin.execPortal.sports.heading')}
                      </h3>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {sports.map((sp) => (
                        <span
                          key={sp.code}
                          className="rounded-full border border-neutral-200 bg-[#F8FAFC] px-3 py-1 text-[11px] font-semibold text-[#0F172A]"
                        >
                          {sp.name} <code className="text-[#0E4F7E]">({sp.code})</code>
                        </span>
                      ))}
                    </div>

                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!newSportCode.trim() || !newSportName.trim()) return;
                        const cleanCode = newSportCode.trim().toUpperCase();
                        const cleanName = newSportName.trim();
                        try {
                          await onAddSportDemo(cleanCode, cleanName);
                          setNewSportCode('');
                          setNewSportName('');
                          flashToast(
                            t('opsExtra.admin.execPortal.sports.toastSaved', { name: cleanName, code: cleanCode })
                          );
                        } catch (error) {
                          flashToast(
                            error instanceof Error
                              ? error.message
                              : t('opsExtra.admin.execPortal.sports.toastSaveError')
                          );
                        }
                      }}
                      className="flex flex-col gap-2 sm:flex-row pt-1"
                    >
                      <input
                        type="text"
                        name="sportCode"
                        placeholder={t('opsExtra.admin.execPortal.sports.codePlaceholder')}
                        value={newSportCode}
                        onChange={(e) => setNewSportCode(e.target.value)}
                        className="rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2 text-xs text-[#0F172A]"
                      />
                      <input
                        type="text"
                        name="sportName"
                        placeholder={t('opsExtra.admin.execPortal.sports.namePlaceholder')}
                        value={newSportName}
                        onChange={(e) => setNewSportName(e.target.value)}
                        className="flex-1 rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2 text-xs text-[#0F172A]"
                      />
                      <ActionButton type="submit" variant="ink" size="sm">
                        {t('opsExtra.admin.execPortal.sports.addBtn')}
                      </ActionButton>
                    </form>
                  </div>

                  <div className="lg:col-span-5 rounded-[26px] border border-neutral-200/90 bg-white p-6 shadow-xs space-y-3 text-xs">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#0F766E]">
                      {t('opsExtra.admin.execPortal.shortcuts.title')}
                    </span>
                    <div className="grid grid-cols-1 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setActiveTab('USER_ACCOUNTS')}
                        className="rounded-2xl border border-[#0F766E]/25 bg-[#F0FDFA] p-3.5 text-left hover:bg-teal-50 transition cursor-pointer"
                      >
                        <div className="flex items-center justify-between font-bold text-[#0F766E]">
                          <span className="inline-flex items-center gap-1.5">
                            <Users className="h-4 w-4" />
                            {t('opsExtra.admin.execPortal.shortcuts.accountsTitle', { count: accountStats.totalAccounts })}
                          </span>
                          <span>→</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-teal-900/75">
                          {t('opsExtra.admin.execPortal.shortcuts.accountsDesc')}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab('LESSOR_INSPECTOR')}
                        className="rounded-2xl border border-[#0E4F7E]/25 bg-[#F4F8FB] p-3.5 text-left hover:bg-[#E6F1F8]/70 transition cursor-pointer"
                      >
                        <div className="font-bold text-[#0E4F7E]">
                          {t('opsExtra.admin.execPortal.shortcuts.partnersTitle')}
                        </div>
                        <div className="mt-0.5 text-[11px] text-neutral-600">
                          {t('opsExtra.admin.execPortal.shortcuts.partnersDesc')}
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActiveTab('ADMIN_KYC')}
                        className="rounded-2xl border border-amber-300/70 bg-amber-50/70 p-3.5 text-left hover:bg-amber-50 transition cursor-pointer"
                      >
                        <div className="font-bold text-amber-900">
                          {t('opsExtra.admin.execPortal.shortcuts.kycTitle', { count: platformStats.pendingKycCount })}
                        </div>
                        <div className="mt-0.5 text-[11px] text-amber-900/80">
                          {t('opsExtra.admin.execPortal.shortcuts.kycDesc')}
                        </div>
                      </button>
                    </div>
                  </div>
                </div>
                </ScrollReveal>
              )}
            </motion.div>
          )}

          {/* TAB 1B: PLATFORM USER ACCOUNTS & RBAC ASSIGNMENT */}
          {activeTab === 'USER_ACCOUNTS' && isAdmin && (
            <motion.div
              key="admin-accounts"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: EXPO_EASE }}
            >
              <AdminAccountManager
                liveFromDb={accountsLive}
                loading={accountsLoading}
                totalAccountsGlobal={accountStats.totalAccounts}
                activeAccountsGlobal={accountStats.activeAccounts}
                currentUsername={session.username}
                isAdmin={isAdmin}
                onRefresh={loadAdminAccounts}
                onFlashToast={flashToast}
              />
            </motion.div>
          )}

          {/* TAB 2: PRIVACY-PRESERVING PARTNER GOVERNANCE */}
          {activeTab === 'LESSOR_INSPECTOR' && isAdmin && (
            <motion.div
              key="admin-inspector"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: EXPO_EASE }}
            >
              <AdminPartnerGovernance
                listings={listings}
                onToggleListingPublished={onToggleListingPublished}
                onOpenPublicShop={onOpenPublicShop}
                onOpenChatDrawer={onOpenChatDrawer}
                onJumpToKyc={() => setActiveTab('ADMIN_KYC')}
                onJumpToAccounts={() => setActiveTab('USER_ACCOUNTS')}
                pendingKycCount={platformStats.pendingKycCount}
                managerAccountsCount={accountStats.totalAccounts}
                onFlashToast={flashToast}
              />
            </motion.div>
          )}

          {/* TAB 3: FULL PARTNER KYC AUDIT & APPROVAL QUEUE */}
          {activeTab === 'ADMIN_KYC' && (
            <motion.div
              key="admin-kyc"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: EXPO_EASE }}
            >
              <AdminKycReviewPanel
                kycQueue={kycQueue}
                isAdmin={isAdmin}
                reviewingId={reviewingId}
                onReviewApplication={onReviewApplication}
              />
            </motion.div>
          )}

          {/* TAB 4: 5-COL RECONCILIATION + 7-COL COMMISSION SCHEDULE */}
          {activeTab === 'FINANCE_LEDGER' && (
            <motion.div
              key="admin-ledger"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: EXPO_EASE }}
              className="grid grid-cols-1 gap-5 lg:grid-cols-12"
            >
              <div className="lg:col-span-5 rounded-[26px] bg-white p-6 border border-neutral-200/90 shadow-xs space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-[#0E4F7E]">
                      {t('opsExtra.admin.execPortal.ledger.badge')}
                    </span>
                    <h3 className="mt-0.5 text-lg font-bold text-[#0F172A]">
                      {t('opsExtra.admin.execPortal.ledger.heading')}
                    </h3>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-bold ${
                      !reconciliation
                        ? 'bg-slate-100 text-slate-600'
                        : reconciliation.doubleEntryBalanced
                          ? 'bg-teal-50 text-[#0F766E]'
                          : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {reconciliation
                      ? reconciliation.doubleEntryBalanced
                        ? t('opsExtra.admin.execPortal.ledger.balancedBadge')
                        : t('opsExtra.admin.execPortal.ledger.needsCheckBadge')
                      : t('opsExtra.admin.execPortal.ledger.notLoadedBadge')}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1">
                  <div className="rounded-2xl bg-[#F8F9FA] p-4 border border-neutral-200/60 flex justify-between items-center">
                    <span className="text-xs text-neutral-500">{t('opsExtra.admin.execPortal.ledger.escrowCredits')}</span>
                    <strong className="tabular-nums text-base text-[#0F172A]">
                      {reconciliation ? formatVnd(reconciliation.totalEscrowCredits) : '—'}
                    </strong>
                  </div>
                  <div className="rounded-2xl bg-teal-50/70 p-4 border border-[#0F766E]/20 flex justify-between items-center">
                    <span className="text-xs text-[#0F766E] font-semibold">{t('opsExtra.admin.execPortal.ledger.platformCommission')}</span>
                    <strong className="tabular-nums text-base text-[#0F766E]">
                      {reconciliation ? formatVnd(reconciliation.totalPlatformCommission) : '—'}
                    </strong>
                  </div>
                  <div className="rounded-2xl bg-[#F4F8FB] p-4 border border-[#0E4F7E]/20 flex justify-between items-center">
                    <span className="text-xs text-[#0E4F7E] font-semibold">{t('opsExtra.admin.execPortal.ledger.venuePayable')}</span>
                    <strong className="tabular-nums text-base text-[#0E4F7E]">
                      {reconciliation ? formatVnd(reconciliation.totalVenuePayable) : '—'}
                    </strong>
                  </div>
                  <div className="rounded-2xl bg-[#F8F9FA] p-4 border border-neutral-200/60 flex justify-between items-center">
                    <span className="text-xs text-neutral-500">{t('opsExtra.admin.execPortal.ledger.customerRefunds')}</span>
                    <strong className="tabular-nums text-sm text-[#0F766E]">
                      {reconciliation ? formatVnd(reconciliation.totalCustomerRefunds) : '—'}
                    </strong>
                  </div>
                  <div className="rounded-2xl bg-[#F8F9FA] p-4 border border-neutral-200/60 flex justify-between items-center">
                    <span className="text-xs text-neutral-500">{t('opsExtra.admin.execPortal.ledger.forfeitedDeposits')}</span>
                    <strong className="tabular-nums text-sm text-neutral-800">
                      {reconciliation ? formatVnd(reconciliation.totalForfeitedDeposits) : '—'}
                    </strong>
                  </div>
                  <div className="rounded-2xl bg-amber-50/70 p-4 border border-amber-200/80 flex justify-between items-center">
                    <span className="text-xs text-amber-900 font-semibold">{t('opsExtra.admin.execPortal.ledger.refundsPending')}</span>
                    <strong className="tabular-nums text-sm text-amber-900">
                      {reconciliation ? formatVnd(reconciliation.totalCustomerRefundsPending) : '—'}
                    </strong>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 overflow-hidden rounded-[26px] border border-neutral-200/90 bg-white shadow-xs">
                <div className="border-b border-neutral-100 p-6">
                  <h4 className="text-base font-bold text-[#0F172A]">
                    {t('opsExtra.admin.execPortal.ledger.commissionScheduleTitle', { count: tenants.length })}
                  </h4>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    {t('opsExtra.admin.execPortal.ledger.commissionScheduleDesc')}
                  </p>
                </div>
                <div className="divide-y divide-neutral-100">
                  {tenants.length === 0 && (
                    <div className="px-6 py-8 text-center text-xs text-neutral-500">
                      {isVi
                        ? 'Chưa có đối tác nào hoặc không tải được biểu phí hoa hồng.'
                        : 'No partner tenants loaded for the commission schedule.'}
                    </div>
                  )}
                  {tenants.map((prov) => (
                    <div
                      key={prov.id}
                      className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 text-xs hover:bg-[#F8FAFC]"
                    >
                      <div>
                        <div className="font-bold text-[#0F172A]">{prov.name}</div>
                        <div className="text-[11px] text-neutral-500">
                          {prov.address}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="rounded-full bg-[#E6F1F8] px-3 py-1 tabular-nums font-bold text-[#0E4F7E]">
                          {t('opsExtra.admin.execPortal.ledger.commissionRateLabel', { rate: prov.commissionRatePercent })}
                        </span>
                        {onOpenPublicShop && (
                          <button
                            type="button"
                            onClick={() => onOpenPublicShop(prov.id)}
                            className="font-semibold text-[#0E4F7E] hover:underline cursor-pointer"
                          >
                            {t('opsExtra.admin.execPortal.ledger.profileBtn')}
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {(activeRole === 'ADMIN' || activeRole === 'ACCOUNTANT') && (
                <div className="lg:col-span-12">
                  <PayOsReviewPanel />
                </div>
              )}
            </motion.div>
          )}

          {/* TAB 5: COMMUNITY TRUST & SAFETY MODERATION */}
          {activeTab === 'COMMUNITY_MODERATION' && isAdmin && (
            <motion.div
              key="admin-moderation"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.24, ease: EXPO_EASE }}
            >
              <ModeratorTrustCenter
                session={session}
                embeddedInAdmin
                kycQueue={kycQueue}
                reviewingId={reviewingId}
                onReviewPartnerApplication={onReviewApplication}
              />
            </motion.div>
          )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
};
