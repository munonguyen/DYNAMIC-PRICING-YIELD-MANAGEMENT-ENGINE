import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Eye,
  EyeOff,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  AdminTenantOverview,
  PublishedListing,
} from '@shared/types/marketplace';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { fetchAdminTenantsPage } from '@shared/api/paginationApi';
import { usePaginatedQuery } from '@shared/hooks/usePaginatedQuery';
import { PaginationBar } from '@shared/components/ui/PaginationBar';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';

interface AdminPartnerGovernanceProps {
  listings: PublishedListing[];
  onToggleListingPublished?: (groupId: string) => Promise<void> | void;
  onOpenPublicShop?: (providerId: string) => void;
  onOpenChatDrawer: () => void;
  onJumpToKyc: () => void;
  onJumpToAccounts: () => void;
  pendingKycCount: number;
  managerAccountsCount: number;
  onFlashToast: (msg: string) => void;
}

const CARD_VIEWPORT = { once: true, amount: 0.14 } as const;

interface MergedPartnerRow {
  key: string;
  dbTenantId?: string;
  providerId: string;
  name: string;
  legalEntityType: string;
  location: string;
  city: string;
  badge: string;
  verified: boolean;
  yearsPartner: number;
  responseRatePct: number;
  commissionRatePct: number;
  status: 'ACTIVE' | 'SUSPEND';
  groups: PublishedListing[];
  publishedCount: number;
  physicalCourts: number;
}

export const AdminPartnerGovernance: React.FC<AdminPartnerGovernanceProps> = ({
  listings,
  onToggleListingPublished,
  onOpenPublicShop,
  onOpenChatDrawer,
  onJumpToKyc,
  onJumpToAccounts,
  pendingKycCount,
  managerAccountsCount,
  onFlashToast,
}) => {
  const { t, i18n } = useTranslation();
  const isVi = i18n.language.startsWith('vi');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'SUSPEND'>('ALL');
  const [summaryRevision, setSummaryRevision] = useState(0);
  const [globalCounts, setGlobalCounts] = useState<{
    total: number;
    active: number;
    suspended: number;
  } | null>(null);
  const [expandedPartnerKey, setExpandedPartnerKey] = useState<string | null>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [togglingGroupId, setTogglingGroupId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setSearchQuery(searchInput.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const tenantsQuery = usePaginatedQuery<AdminTenantOverview, { q: string; status: string }>({
    filters: { q: searchQuery, status: statusFilter },
    initialSize: 20,
    fetcher: ({ page, size, filters, signal }) =>
      fetchAdminTenantsPage({
        page,
        size,
        q: filters.q || undefined,
        status: filters.status === 'ALL' ? undefined : filters.status,
        signal,
      }),
  });

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchAdminTenantsPage({ page: 0, size: 1, signal: controller.signal }),
      fetchAdminTenantsPage({ page: 0, size: 1, status: 'ACTIVE', signal: controller.signal }),
      fetchAdminTenantsPage({ page: 0, size: 1, status: 'SUSPEND', signal: controller.signal }),
    ])
      .then(([allPage, activePage, suspendedPage]) => {
        if (!controller.signal.aborted) {
          setGlobalCounts({
            total: allPage.totalElements,
            active: activePage.totalElements,
            suspended: suspendedPage.totalElements,
          });
        }
      })
      .catch(() => {
        // Keep previous global counts on transient summary failure; main table shows explicit error.
      });
    return () => controller.abort();
  }, [summaryRevision]);

  const dbTenants = tenantsQuery.items;
  const loading = tenantsQuery.isFetching;
  const loadError = tenantsQuery.errorMessage;
  const liveFromDb = tenantsQuery.data !== null && tenantsQuery.error === null;

  const loadTenants = useCallback(() => {
    tenantsQuery.refresh();
    setSummaryRevision((v) => v + 1);
  }, [tenantsQuery]);

  const partnerRows = useMemo<MergedPartnerRow[]>(() => dbTenants.map((tenant) => ({
    key: tenant.id,
    dbTenantId: tenant.id,
    providerId: tenant.id,
    name: tenant.name,
    legalEntityType: t('opsExtra.admin.partnerGov.defaultEntityType'),
    location: tenant.address,
    city: '',
    badge: tenant.code,
    verified: false,
    yearsPartner: 0,
    responseRatePct: 0,
    commissionRatePct: tenant.commissionRatePercent,
    status: tenant.status === 'ACTIVE' ? 'ACTIVE' : 'SUSPEND',
    groups: listings.filter((listing) => listing.tenantId === tenant.id),
    publishedCount: tenant.publishedGroupCount,
    physicalCourts: tenant.unitCount,
  })), [dbTenants, listings, t]);

  const stats = useMemo(() => {
    const pageTotal = partnerRows.length;
    const avgCommission =
      pageTotal > 0
        ? (
            partnerRows.reduce((sum, r) => sum + r.commissionRatePct, 0) / pageTotal
          ).toFixed(1)
        : '—';
    return {
      total: globalCounts ? globalCounts.total : tenantsQuery.totalElements,
      active: globalCounts ? globalCounts.active : partnerRows.filter((r) => r.status === 'ACTIVE').length,
      suspended: globalCounts ? globalCounts.suspended : partnerRows.filter((r) => r.status !== 'ACTIVE').length,
      avgCommission,
    };
  }, [partnerRows, globalCounts, tenantsQuery.totalElements]);

  const handleToggleTenantStatus = async (row: MergedPartnerRow) => {
    const nextStatus: 'ACTIVE' | 'SUSPEND' = row.status === 'ACTIVE' ? 'SUSPEND' : 'ACTIVE';
    setTogglingKey(row.key);
    try {
      await marketplaceApi.updateAdminTenantStatusStrict(row.providerId, nextStatus);
      if (statusFilter !== 'ALL' && nextStatus !== statusFilter) {
        tenantsQuery.handleRowsRemoved(1);
      } else {
        tenantsQuery.refresh();
      }
      setSummaryRevision((v) => v + 1);
      onFlashToast(nextStatus === 'ACTIVE' ? t('opsExtra.admin.partnerGov.toastActivated') : t('opsExtra.admin.partnerGov.toastSuspended'));
    } catch (error) {
      onFlashToast(error instanceof Error ? error.message : t('opsExtra.admin.partnerGov.toastStatusError'));
    } finally {
      setTogglingKey(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* =================================================================== */}
      {/* PRIVACY-PRESERVING TENANT GOVERNANCE BANNER                         */}
      {/* =================================================================== */}
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={CARD_VIEWPORT}
        transition={{ duration: 0.45, ease: EXPO_EASE }}
        className="flex flex-col gap-4 rounded-[26px] border border-[#0E4F7E]/25 bg-gradient-to-r from-[#F4F8FB] via-white to-[#F0FDFA] p-5 sm:p-6 shadow-xs lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex items-start gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#0A192F] text-sky-200 shadow-xs">
            <Lock className="h-5 w-5" />
          </div>
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0E4F7E]">
                {t('opsExtra.admin.partnerGov.bannerTitle')}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-[#0F766E]/25 px-2.5 py-0.5 text-[10.5px] font-bold text-[#0F766E]">
                <ShieldCheck className="h-3 w-3" />
                {t('opsExtra.admin.partnerGov.privacyBadge')}
              </span>
            </div>
            <p className="text-xs text-neutral-600 max-w-2xl leading-relaxed">
              {t('opsExtra.admin.partnerGov.bannerDesc')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
          <button
            type="button"
            onClick={onJumpToKyc}
            className="rounded-xl border border-neutral-200 bg-white px-3.5 py-2 font-semibold text-[#0F172A] hover:bg-neutral-50 transition cursor-pointer"
          >
            {t('opsExtra.admin.partnerGov.kycQueueBtn', { count: pendingKycCount })}
          </button>
          <button
            type="button"
            onClick={onJumpToAccounts}
            className="rounded-xl bg-[#0E4F7E] px-3.5 py-2 font-semibold text-white hover:bg-[#0A192F] transition cursor-pointer"
          >
            {isVi
              ? `Tài khoản hệ thống (${managerAccountsCount})`
              : `Platform accounts (${managerAccountsCount})`}
          </button>
        </div>
      </motion.div>

      {loadError && (
        <div
          role="alert"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-[22px] border border-rose-200 bg-rose-50 px-5 py-3.5 text-xs text-rose-900"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={() => void loadTenants()}
            disabled={loading}
            className="min-h-9 shrink-0 rounded-full border border-rose-300 bg-white px-3.5 py-1.5 font-bold text-rose-900 hover:bg-rose-100 disabled:opacity-50 cursor-pointer"
          >
            {isVi ? 'Thử tải lại' : 'Retry'}
          </button>
        </div>
      )}

      {/* =================================================================== */}
      {/* PARTNER GOVERNANCE KPI ROW                                          */}
      {/* =================================================================== */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-[22px] border border-neutral-200/90 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-neutral-500">{t('opsExtra.admin.partnerGov.kpiTotalKyc')}</div>
          <div className="mt-1 text-2xl font-bold text-[#0F172A] tabular-nums">
            {loadError ? '—' : t('opsExtra.admin.partnerGov.unitsCount', { count: stats.total })}
          </div>
          <div className={`mt-1 text-[11px] font-medium ${liveFromDb ? 'text-[#0F766E]' : 'text-amber-700'}`}>
            {liveFromDb
              ? t('opsExtra.admin.partnerGov.syncedPostgres')
              : loadError
                ? isVi
                  ? 'Lỗi đồng bộ máy chủ'
                  : 'Server sync failed'
                : isVi
                  ? 'Đang đồng bộ…'
                  : 'Syncing…'}
          </div>
        </div>

        <div className="rounded-[22px] border border-neutral-200/90 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-neutral-500">{t('opsExtra.admin.partnerGov.kpiActive')}</div>
          <div className="mt-1 text-2xl font-bold text-[#0E4F7E] tabular-nums">
            {loadError ? '—' : `${stats.active} Tenant`}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">{t('opsExtra.admin.partnerGov.kpiActiveNote')}</div>
        </div>

        <div className="rounded-[22px] border border-neutral-200/90 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-neutral-500">{t('opsExtra.admin.partnerGov.kpiSuspended')}</div>
          <div className="mt-1 text-2xl font-bold text-rose-600 tabular-nums">
            {loadError ? '—' : `${stats.suspended} Tenant`}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">{t('opsExtra.admin.partnerGov.kpiSuspendedNote')}</div>
        </div>

        <div className="rounded-[22px] border border-neutral-200/90 bg-white p-4 shadow-xs">
          <div className="text-[11px] font-semibold text-neutral-500">{t('opsExtra.admin.partnerGov.kpiAvgCommission')}</div>
          <div className="mt-1 text-2xl font-bold text-[#0F766E] tabular-nums">
            {loadError || stats.avgCommission === '—' ? '—' : `${stats.avgCommission}%`}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            {isVi ? 'Trung bình trên trang hiện tại' : 'Average on current page'}
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* SEARCH & COMPLIANCE FILTER BAR                                      */}
      {/* =================================================================== */}
      <div className="flex flex-col gap-3 rounded-[22px] border border-neutral-200/90 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder={t('opsExtra.admin.partnerGov.searchPlaceholder')}
            className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] py-2 pl-10 pr-4 text-xs text-[#0F172A] focus:border-[#0E4F7E] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {[
            { id: 'ALL', label: t('opsExtra.admin.partnerGov.filterAll', { count: stats.total }) },
            { id: 'ACTIVE', label: t('opsExtra.admin.partnerGov.filterActive', { count: stats.active }) },
            { id: 'SUSPEND', label: t('opsExtra.admin.partnerGov.filterSuspended', { count: stats.suspended }) },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id as typeof statusFilter)}
              className={`rounded-full px-3.5 py-1.5 font-semibold transition cursor-pointer ${
                statusFilter === f.id
                  ? 'bg-[#0A192F] text-white'
                  : 'bg-[#F8FAFC] text-neutral-600 hover:bg-neutral-100'
              }`}
            >
              {f.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => void loadTenants()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-3 py-1.5 font-semibold text-neutral-700 hover:border-[#0E4F7E] hover:text-[#0E4F7E] transition cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            {t('opsExtra.admin.partnerGov.refreshBtn')}
          </button>
        </div>
      </div>

      {/* =================================================================== */}
      {/* PARTNER COMPLIANCE DIRECTORY & MODERATION CARDS                     */}
      {/* =================================================================== */}
      <div className="space-y-3.5">
        {tenantsQuery.loading ? (
          <div className="rounded-[24px] border border-neutral-200 bg-white p-8 text-center text-xs text-neutral-500">
            {isVi ? 'Đang tải danh sách đối tác…' : 'Loading partners…'}
          </div>
        ) : partnerRows.length === 0 ? (
          <div className="rounded-[24px] border border-dashed border-neutral-200 bg-white p-8 text-center text-xs text-neutral-500">
            {t('opsExtra.admin.partnerGov.emptyFiltered')}
          </div>
        ) : (
          partnerRows.map((row, idx) => {
            const isExpanded = expandedPartnerKey === row.key;
            const isActive = row.status === 'ACTIVE';
            return (
              <motion.div
                key={row.key}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={CARD_VIEWPORT}
                transition={{
                  duration: 0.48,
                  delay: Math.min(0.24, idx * 0.04),
                  ease: EXPO_EASE,
                }}
                className={`overflow-hidden rounded-[24px] border bg-white shadow-xs transition ${
                  isActive
                    ? 'border-neutral-200/90 hover:border-[#0E4F7E]/35'
                    : 'border-rose-200 bg-rose-50/20'
                }`}
              >
                <div className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
                  {/* Left: Partner Identity & Public Compliance Metadata */}
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#F4F8FB] text-[#0E4F7E]">
                        <Building2 className="h-4 w-4" />
                      </span>
                      <h4 className="text-sm sm:text-base font-bold text-[#0F172A]">
                        {row.name}
                      </h4>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                          isActive
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-rose-100 text-rose-700 border border-rose-200'
                        }`}
                      >
                        {isActive ? (
                          <CheckCircle2 className="h-3 w-3" />
                        ) : (
                          <ShieldAlert className="h-3 w-3" />
                        )}
                        {isActive ? t('opsExtra.admin.partnerGov.statusActive') : t('opsExtra.admin.partnerGov.statusSuspended')}
                      </span>
                      {row.verified && (
                        <span className="rounded-full bg-[#E6F1F8] px-2.5 py-0.5 text-[10.5px] font-semibold text-[#0E4F7E]">
                          {t('opsExtra.admin.partnerGov.kycApprovedBadge')}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-neutral-600">
                      <span>{row.legalEntityType}</span>
                      <span className="opacity-35">•</span>
                      <span>{row.location}</span>
                      <span className="opacity-35">•</span>
                      <span>
                        {t('opsExtra.admin.partnerGov.listedPrefix').replace(/:+\s*$/, '')}:{' '}
                        <strong className="text-[#0F172A] tabular-nums">
                          {row.publishedCount}/{t('opsExtra.admin.partnerGov.groupsCount', { count: row.groups.length })}
                        </strong>{' '}
                        ({t('opsExtra.admin.partnerGov.physicalCourtsCount', { count: row.physicalCourts })})
                      </span>
                      <span className="opacity-35">•</span>
                      <span>
                        {t('opsExtra.admin.partnerGov.contractCommissionPrefix').replace(/:+\s*$/, '')}:{' '}
                        <strong className="text-[#0F766E] tabular-nums">
                          {row.commissionRatePct}% {isVi ? '/ đơn' : '/ order'}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Right: Governance & Moderation Actions */}
                  <div className="flex flex-wrap items-center gap-2 text-xs shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedPartnerKey(isExpanded ? null : row.key)
                      }
                      className="inline-flex items-center gap-1.5 rounded-xl border border-[#0E4F7E]/25 bg-[#F4F8FB] px-3.5 py-2 font-semibold text-[#0E4F7E] hover:bg-[#E6F1F8] transition cursor-pointer"
                    >
                      <span>{t('opsExtra.admin.partnerGov.moderateGroupsBtn', { count: row.groups.length })}</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" />
                      )}
                    </button>

                    {onOpenPublicShop && (
                      <button
                        type="button"
                        onClick={() => onOpenPublicShop(row.providerId)}
                        className="inline-flex items-center gap-1 rounded-xl border border-neutral-200 bg-white px-3 py-2 font-semibold text-[#0F172A] hover:bg-neutral-50 transition cursor-pointer"
                      >
                        <span>{t('opsExtra.admin.partnerGov.publicShopBtn')}</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={onOpenChatDrawer}
                      className="inline-flex items-center gap-1 rounded-xl border border-neutral-200 bg-white px-3 py-2 font-semibold text-neutral-700 hover:bg-neutral-50 transition cursor-pointer"
                    >
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>{t('opsExtra.admin.partnerGov.coordinateBtn')}</span>
                    </button>

                    <button
                      type="button"
                      disabled={togglingKey === row.key}
                      onClick={() => void handleToggleTenantStatus(row)}
                      className={`rounded-xl px-3.5 py-2 font-bold transition cursor-pointer ${
                        isActive
                          ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                          : 'bg-[#0F766E] text-white hover:bg-[#0A192F]'
                      }`}
                    >
                      {togglingKey === row.key
                        ? t('opsExtra.admin.partnerGov.savingBtn')
                        : isActive
                          ? t('opsExtra.admin.partnerGov.suspendTenantBtn')
                          : t('opsExtra.admin.partnerGov.reactivateTenantBtn')}
                    </button>
                  </div>
                </div>

                {/* Expanded Public Cluster Moderation Drawer (Privacy-Safe) */}
                {isExpanded && (
                  <div className="border-t border-neutral-100 bg-[#F8FAFC] px-5 py-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold uppercase tracking-wider text-[#0E4F7E]">
                        {t('opsExtra.admin.partnerGov.drawerTitle')}
                      </span>
                      <span className="text-neutral-500">
                        {t('opsExtra.admin.partnerGov.drawerPrivacyNote')}
                      </span>
                    </div>

                    {row.groups.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-neutral-200 bg-white p-4 text-xs text-neutral-500">
                        {t('opsExtra.admin.partnerGov.noPublishedGroups')}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                        {row.groups.map((grp) => {
                          const published = grp.published !== false;
                          const courtsCount = grp.upcomingSlots[0]?.totalCapacity;
                          return (
                            <div
                              key={grp.groupId}
                              className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-neutral-200/80 bg-white p-3.5 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-bold text-[#0F172A] truncate">
                                  {grp.groupName}
                                </div>
                                <div className="mt-0.5 text-[11px] text-neutral-500">
                                  {grp.sportName} •{' '}
                                  {typeof courtsCount === 'number'
                                    ? t('opsExtra.admin.partnerGov.physicalCourtsCount', { count: courtsCount })
                                    : isVi
                                      ? 'Chưa rõ số sân'
                                      : 'Courts N/A'}{' '}
                                  •{' '}
                                  {published ? (
                                    <span className="font-semibold text-[#0F766E]">
                                      {t('opsExtra.admin.partnerGov.listingPublished')}
                                    </span>
                                  ) : (
                                    <span className="font-semibold text-rose-600">
                                      {t('opsExtra.admin.partnerGov.listingHidden')}
                                    </span>
                                  )}
                                </div>
                              </div>

                              {onToggleListingPublished && (
                                <button
                                  type="button"
                                  disabled={togglingGroupId === grp.groupId}
                                  onClick={async () => {
                                    setTogglingGroupId(grp.groupId);
                                    try {
                                      await Promise.resolve(onToggleListingPublished(grp.groupId));
                                      onFlashToast(
                                        published
                                          ? t('opsExtra.admin.partnerGov.toastGroupHidden', { name: grp.groupName })
                                          : t('opsExtra.admin.partnerGov.toastGroupShown', { name: grp.groupName })
                                      );
                                    } catch (err) {
                                      onFlashToast(
                                        err instanceof Error && err.message
                                          ? err.message
                                          : isVi
                                            ? 'Không thể cập nhật trạng thái hiển thị cụm sân.'
                                            : 'Unable to update listing visibility.'
                                      );
                                    } finally {
                                      setTogglingGroupId(null);
                                    }
                                  }}
                                  className={`inline-flex min-h-9 items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-bold transition cursor-pointer shrink-0 disabled:opacity-50 ${
                                    published
                                      ? 'border border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100'
                                      : 'bg-[#0E4F7E] text-white hover:bg-[#0A192F]'
                                  }`}
                                >
                                  {published ? (
                                    <>
                                      <EyeOff className="h-3.5 w-3.5" />
                                      {t('opsExtra.admin.partnerGov.hideListingBtn')}
                                    </>
                                  ) : (
                                    <>
                                      <Eye className="h-3.5 w-3.5" />
                                      {t('opsExtra.admin.partnerGov.showListingBtn')}
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            );
          })
        )}
      </div>

      <PaginationBar
        page={tenantsQuery.page}
        size={tenantsQuery.size}
        totalElements={tenantsQuery.totalElements}
        totalPages={tenantsQuery.totalPages}
        itemCount={partnerRows.length}
        hasNext={tenantsQuery.hasNext}
        hasPrevious={tenantsQuery.hasPrevious}
        loading={loading}
        error={loadError}
        onRetry={loadTenants}
        onPageChange={tenantsQuery.setPage}
        onSizeChange={tenantsQuery.setSize}
        itemLabel={isVi ? 'đối tác' : 'partners'}
      />
    </div>
  );
};

