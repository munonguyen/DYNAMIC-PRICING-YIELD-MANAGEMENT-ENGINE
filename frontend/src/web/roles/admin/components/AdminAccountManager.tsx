import React, { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AdminTenantOverview, AdminUserAccount, RoleCode } from '@shared/types/marketplace';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { ActionButton, PillSelect } from '@shared/components/ui/FairwayControls';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';

interface AdminAccountManagerProps {
  accounts: AdminUserAccount[];
  liveFromDb: boolean;
  loading: boolean;
  currentUsername: string;
  isAdmin: boolean;
  onRefresh: () => Promise<void> | void;
  onFlashToast: (msg: string) => void;
}

const ROLE_BADGE_MAP: Record<RoleCode, { labelKey: string; badge: string; avatar: string }> = {
  ADMIN: {
    labelKey: 'opsExtra.admin.accountMgr.role.ADMIN',
    badge: 'bg-amber-100 text-amber-900 border-amber-200',
    avatar: 'bg-amber-600 text-white',
  },
  ACCOUNTANT: {
    labelKey: 'opsExtra.admin.accountMgr.role.ACCOUNTANT',
    badge: 'bg-sky-100 text-sky-900 border-sky-200',
    avatar: 'bg-[#0E4F7E] text-white',
  },
  MANAGER: {
    labelKey: 'opsExtra.admin.accountMgr.role.MANAGER',
    badge: 'bg-teal-100 text-teal-900 border-teal-200',
    avatar: 'bg-[#0F766E] text-white',
  },
  STAFF: {
    labelKey: 'opsExtra.admin.accountMgr.role.STAFF',
    badge: 'bg-indigo-100 text-indigo-900 border-indigo-200',
    avatar: 'bg-indigo-600 text-white',
  },
  MODERATOR: {
    labelKey: 'opsExtra.admin.accountMgr.role.MODERATOR',
    badge: 'bg-violet-100 text-violet-900 border-violet-200',
    avatar: 'bg-violet-700 text-white',
  },
  USER: {
    labelKey: 'opsExtra.admin.accountMgr.role.USER',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
    avatar: 'bg-slate-700 text-white',
  },
};

function formatDateTimeShort(iso: string | null | undefined, locale: string, neverLabel: string): string {
  if (!iso) return neverLabel;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(locale, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const AdminAccountManager: React.FC<AdminAccountManagerProps> = ({
  accounts,
  liveFromDb,
  loading,
  currentUsername,
  isAdmin,
  onRefresh,
  onFlashToast,
}) => {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en-US' : 'vi-VN';
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | RoleCode>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');
  const [mutatingId, setMutatingId] = useState<string | null>(null);

  // Create Account Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [newRoleCode, setNewRoleCode] = useState<RoleCode>('MANAGER');
  const [newProviderId, setNewProviderId] = useState('');
  const [roleModalUser, setRoleModalUser] = useState<AdminUserAccount | null>(null);
  const [grantRoleCode, setGrantRoleCode] = useState<RoleCode>('MANAGER');
  const [grantProviderId, setGrantProviderId] = useState('');
  const [tenants, setTenants] = useState<AdminTenantOverview[]>([]);

  useEffect(() => {
    if (!isAdmin) return;
    let active = true;
    marketplaceApi.fetchAdminTenantsStrict().then((data) => {
      if (!active) return;
      setTenants(data);
      setNewProviderId(data[0]?.id ?? '');
      setGrantProviderId(data[0]?.id ?? '');
    }).catch((error) => {
      if (active) onFlashToast(error.message);
    });
    return () => { active = false; };
  }, [isAdmin]);

  const stats = useMemo(() => {
    const total = accounts.length;
    const active = accounts.filter((a) => a.status === 'ACTIVE').length;
    const inactive = accounts.filter((a) => a.status !== 'ACTIVE').length;
    const internalCount = accounts.filter((a) =>
      a.roles.some((r) => ['ADMIN', 'MODERATOR', 'ACCOUNTANT', 'MANAGER', 'STAFF'].includes(r.roleCode))
    ).length;
    return { total, active, inactive, internalCount };
  }, [accounts]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (statusFilter !== 'ALL' && acc.status !== statusFilter) return false;
      if (roleFilter !== 'ALL' && !acc.roles.some((r) => r.roleCode === roleFilter)) return false;
      if (!q) return true;
      return (
        acc.username.toLowerCase().includes(q) ||
        acc.fullName.toLowerCase().includes(q) ||
        acc.email.toLowerCase().includes(q)
      );
    });
  }, [accounts, search, roleFilter, statusFilter]);

  const handleToggleStatus = async (acc: AdminUserAccount) => {
    if (!isAdmin) return;
    const nextStatus = acc.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    setMutatingId(acc.id);
    try {
      const res = await marketplaceApi.toggleAdminAccountStatus(acc.id, nextStatus);
      await onRefresh();
      onFlashToast(
        nextStatus === 'INACTIVE'
          ? t('opsExtra.admin.accountMgr.toastLocked', {
              username: acc.username,
              storage: res.live ? 'PostgreSQL DB' : t('opsExtra.admin.accountMgr.localSession'),
            })
          : t('opsExtra.admin.accountMgr.toastActivated', {
              username: acc.username,
              storage: res.live ? 'PostgreSQL DB' : t('opsExtra.admin.accountMgr.localSession'),
            })
      );
    } catch (error) {
      onFlashToast(error instanceof Error ? error.message : t('opsExtra.admin.accountMgr.toastUpdateError'));
    } finally {
      setMutatingId(null);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    setCreating(true);
    try {
      const res = await marketplaceApi.createAdminAccount({
        username,
        email,
        password,
        firstName,
        lastName,
        phone,
        roleCode: newRoleCode,
        tenantId:
          newRoleCode === 'MANAGER' || newRoleCode === 'STAFF' ? newProviderId : null,
      });
      await onRefresh();
      onFlashToast(
        t('opsExtra.admin.accountMgr.toastCreated', {
          username: res.account.username,
          role: newRoleCode,
          storage: res.live ? 'PostgreSQL DB' : t('opsExtra.admin.accountMgr.localSaved'),
        })
      );
      setCreateOpen(false);
      setFirstName('');
      setLastName('');
      setUsername('');
      setEmail('');
      setPhone('');
      setPassword('');
    } catch (err) {
      setCreateError(err instanceof Error ? err.message : t('opsExtra.admin.accountMgr.createError'));
    } finally {
      setCreating(false);
    }
  };

  const handleAssignRoleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleModalUser) return;
    setMutatingId(roleModalUser.id);
    try {
      const res = await marketplaceApi.assignAdminAccountRole(
        roleModalUser.id,
        grantRoleCode,
        grantRoleCode === 'MANAGER' || grantRoleCode === 'STAFF' ? grantProviderId : null
      );
      await onRefresh();
      onFlashToast(
        t('opsExtra.admin.accountMgr.toastRoleAssigned', {
          role: grantRoleCode,
          username: roleModalUser.username,
          storage: res.live ? 'PostgreSQL DB' : t('opsExtra.admin.accountMgr.localSaved'),
        })
      );
      setRoleModalUser(null);
    } catch (error) {
      onFlashToast(error instanceof Error ? error.message : t('opsExtra.admin.accountMgr.toastUpdateError'));
    } finally {
      setMutatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* 4 Summary Stat Cards */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <div className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
            <span>{t('opsExtra.admin.accountMgr.kpiTotalTitle')}</span>
            <Users className="h-4 w-4 text-[#0E4F7E]" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-[#0F172A] tabular-nums">
            {t('opsExtra.admin.accountMgr.accountsCount', { count: stats.total })}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            {t('opsExtra.admin.accountMgr.kpiTotalDesc')}
          </div>
        </div>

        <div className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
            <span>{t('opsExtra.admin.accountMgr.kpiActiveTitle')}</span>
            <UserCheck className="h-4 w-4 text-[#0F766E]" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-[#0F766E] tabular-nums">
            {stats.active}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            {t('opsExtra.admin.accountMgr.kpiActiveDesc')}
          </div>
        </div>

        <div className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
            <span>{t('opsExtra.admin.accountMgr.kpiInternalTitle')}</span>
            <Shield className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-[#0E4F7E] tabular-nums">
            {stats.internalCount}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            {t('opsExtra.admin.accountMgr.kpiInternalDesc')}
          </div>
        </div>

        <div className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-neutral-500">
            <span>{t('opsExtra.admin.accountMgr.kpiInactiveTitle')}</span>
            <Lock className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-1.5 text-2xl font-bold text-rose-700 tabular-nums">
            {stats.inactive}
          </div>
          <div className="mt-1 text-[11px] text-neutral-500">
            {t('opsExtra.admin.accountMgr.kpiInactiveDesc')}
          </div>
        </div>
      </div>

      {/* Main Directory Card */}
      <div className="overflow-hidden rounded-[26px] border border-neutral-200/90 bg-white shadow-xs">
        <div className="flex flex-col gap-4 border-b border-neutral-100 p-6 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0E4F7E]">
                {t('opsExtra.admin.accountMgr.iamHeading')}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                  liveFromDb
                    ? 'bg-teal-50 text-[#0F766E] border border-[#0F766E]/20'
                    : 'bg-[#E6F1F8] text-[#0E4F7E]'
                }`}
              >
                {liveFromDb ? '✓ PostgreSQL Live' : t('opsExtra.admin.accountMgr.localSyncBadge')}
              </span>
            </div>
            <h3 className="mt-1 text-xl font-bold text-[#0F172A]">
              {t('opsExtra.admin.accountMgr.directoryTitle', { filtered: filteredAccounts.length, total: accounts.length })}
            </h3>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2 text-xs font-semibold text-neutral-700 hover:border-[#0E4F7E] transition cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              {t('opsExtra.admin.accountMgr.refreshBtn')}
            </button>

            {isAdmin && (
              <ActionButton
                variant="ink"
                size="sm"
                onClick={() => {
                  setCreateError(null);
                  setCreateOpen(true);
                }}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Plus className="h-3.5 w-3.5" />
                  {t('opsExtra.admin.accountMgr.createAccountBtn')}
                </span>
              </ActionButton>
            )}
          </div>
        </div>

        {/* Search & Filter Row */}
        <div className="flex flex-col gap-3 border-b border-neutral-100 bg-[#FAFBFD] px-6 py-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full lg:w-80">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              placeholder={t('opsExtra.admin.accountMgr.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-full border border-neutral-200 bg-white py-2 pl-9 pr-4 text-xs text-[#0F172A] focus:border-[#0E4F7E] focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(['ALL', 'ADMIN', 'MODERATOR', 'MANAGER', 'ACCOUNTANT', 'STAFF', 'USER'] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`rounded-full px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                    roleFilter === r
                      ? 'bg-[#0E4F7E] text-white'
                      : 'bg-white border border-neutral-200 text-neutral-600 hover:text-[#0F172A]'
                  }`}
                >
                  {r === 'ALL' ? t('opsExtra.admin.accountMgr.allRolesBtn') : r}
                </button>
              ))}
            </div>

            <div className="w-36">
              <PillSelect
                value={statusFilter}
                onChange={(v) => setStatusFilter(v as typeof statusFilter)}
                ariaLabel={t('opsExtra.admin.accountMgr.filterStatusAria')}
                variant="compact"
                options={[
                  { value: 'ALL', label: t('opsExtra.admin.accountMgr.statusFilterAll') },
                  { value: 'ACTIVE', label: t('opsExtra.admin.accountMgr.statusFilterActive') },
                  { value: 'INACTIVE', label: t('opsExtra.admin.accountMgr.statusFilterInactive') },
                ]}
              />
            </div>
          </div>
        </div>

        {/* Accounts Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#F8FAFC] text-[11px] uppercase tracking-wider text-neutral-500 border-b border-neutral-100">
              <tr>
                <th className="px-6 py-3.5 font-semibold">{t('opsExtra.admin.accountMgr.colUser')}</th>
                <th className="px-4 py-3.5 font-semibold">{t('opsExtra.admin.accountMgr.colRoles')}</th>
                <th className="px-4 py-3.5 font-semibold">{t('opsExtra.admin.accountMgr.colLastActive')}</th>
                <th className="px-4 py-3.5 text-center font-semibold">{t('opsExtra.admin.accountMgr.colStatus')}</th>
                {isAdmin && <th className="px-6 py-3.5 text-right font-semibold">{t('opsExtra.admin.accountMgr.colActions')}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {filteredAccounts.length === 0 ? (
                <tr>
                  <td colSpan={isAdmin ? 5 : 4} className="px-6 py-10 text-center text-neutral-500">
                    {t('opsExtra.admin.accountMgr.emptyFiltered')}
                  </td>
                </tr>
              ) : (
                filteredAccounts.map((acc) => {
                  const primaryRole = acc.roles[0]?.roleCode ?? 'USER';
                  const styleMeta = ROLE_BADGE_MAP[primaryRole] ?? ROLE_BADGE_MAP.USER;
                  const isSelf = acc.username.toLowerCase() === currentUsername.toLowerCase();
                  return (
                    <tr key={acc.id} className="hover:bg-[#F8FAFC] transition-colors">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <span
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${styleMeta.avatar}`}
                          >
                            {acc.fullName.charAt(0).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-[#0F172A] truncate">
                                {acc.fullName}
                              </span>
                              {isSelf && (
                                <span className="rounded-full bg-[#E6F1F8] px-2 py-0.5 text-[10px] font-bold text-[#0E4F7E]">
                                  {t('opsExtra.admin.accountMgr.yourSessionBadge')}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-neutral-500">
                              <code className="font-mono text-[#0E4F7E]">@{acc.username}</code> •{' '}
                              {acc.email}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-4">
                        <div className="flex flex-wrap gap-1.5">
                          {acc.roles.map((r, i) => {
                            const rm = ROLE_BADGE_MAP[r.roleCode] ?? ROLE_BADGE_MAP.USER;
                            return (
                              <span
                                key={`${r.roleCode}-${i}`}
                                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold ${rm.badge}`}
                              >
                                {r.roleCode}
                                <span className="opacity-70 font-normal">({r.scope})</span>
                              </span>
                            );
                          })}
                        </div>
                      </td>

                      <td className="px-4 py-4 text-[11px] text-neutral-500 tabular-nums">
                        {formatDateTimeShort(acc.lastLoginAt, locale, t('opsExtra.admin.accountMgr.neverLoggedIn'))}
                      </td>

                      <td className="px-4 py-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-bold ${
                            acc.status === 'ACTIVE'
                              ? 'bg-teal-50 text-[#0F766E] border border-[#0F766E]/20'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {acc.status === 'ACTIVE' ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : (
                            <Lock className="h-3 w-3" />
                          )}
                          {acc.status}
                        </span>
                      </td>

                      {isAdmin && (
                        <td className="px-6 py-4 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setRoleModalUser(acc);
                                setGrantRoleCode(primaryRole);
                              }}
                              className="rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-neutral-700 hover:border-[#0E4F7E] hover:text-[#0E4F7E] transition cursor-pointer"
                            >
                              {t('opsExtra.admin.accountMgr.assignRoleBtn')}
                            </button>

                            {!isSelf && (
                              <button
                                type="button"
                                disabled={mutatingId === acc.id}
                                onClick={() => void handleToggleStatus(acc)}
                                className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                                  acc.status === 'ACTIVE'
                                    ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                                    : 'border-[#0F766E]/30 bg-teal-50 text-[#0F766E] hover:bg-teal-100'
                                }`}
                              >
                                {acc.status === 'ACTIVE' ? (
                                  <>
                                    <Lock className="h-3 w-3" /> {t('opsExtra.admin.accountMgr.lockAccountBtn')}
                                  </>
                                ) : (
                                  <>
                                    <Unlock className="h-3 w-3" /> {t('opsExtra.admin.accountMgr.unlockAccountBtn')}
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* OVERLAY MODAL: CREATE NEW PLATFORM / TENANT ACCOUNT */}
      <AnimatePresence>
        {createOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
            onClick={() => setCreateOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.22, ease: EXPO_EASE }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-labelledby="create-account-modal-title"
              className="w-full max-w-lg rounded-[28px] border border-neutral-200 bg-white p-6 sm:p-7 shadow-2xl space-y-5"
            >
              <div className="flex items-start justify-between gap-3 border-b border-neutral-100 pb-4">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#0E4F7E]">
                    <UserPlus className="h-3.5 w-3.5" />
                    {t('opsExtra.admin.accountMgr.createModalBadge')}
                  </span>
                  <h3 id="create-account-modal-title" className="mt-1 text-lg font-bold text-[#0F172A]">
                    {t('opsExtra.admin.accountMgr.createModalTitle')}
                  </h3>
                </div>
                <button
                  type="button"
                  aria-label={t('opsExtra.admin.accountMgr.closeDialogAria')}
                  onClick={() => setCreateOpen(false)}
                  className="rounded-full p-1.5 text-neutral-500 hover:bg-neutral-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {createError && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
                  {createError}
                </div>
              )}

              <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">{t('opsExtra.admin.accountMgr.firstNameLabel')}</label>
                    <input
                      type="text"
                      required
                      placeholder={t('opsExtra.admin.accountMgr.firstNamePlaceholder')}
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">{t('opsExtra.admin.accountMgr.lastNameLabel')}</label>
                    <input
                      type="text"
                      required
                      placeholder={t('opsExtra.admin.accountMgr.lastNamePlaceholder')}
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('opsExtra.admin.accountMgr.usernameLabel')}
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      placeholder={t('opsExtra.admin.accountMgr.usernamePlaceholder')}
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">Email</label>
                    <input
                      type="email"
                      required
                      placeholder="name@arenapulse.vn"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">{t('opsExtra.admin.accountMgr.phoneLabel')}</label>
                    <input
                      type="tel"
                      placeholder="090xxxxxxx"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">{t('opsExtra.admin.accountMgr.initialPasswordLabel')}</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('opsExtra.admin.accountMgr.roleFieldLabel')}
                    </label>
                    <PillSelect
                      value={newRoleCode}
                      onChange={(v) => setNewRoleCode(v as RoleCode)}
                      ariaLabel={t('opsExtra.admin.accountMgr.selectRoleAria')}
                      variant="field"
                      menuAlign="full"
                      options={[
                        { value: 'MANAGER', label: t('opsExtra.admin.accountMgr.roleOption.MANAGER') },
                        { value: 'STAFF', label: t('opsExtra.admin.accountMgr.roleOption.STAFF') },
                        { value: 'ACCOUNTANT', label: t('opsExtra.admin.accountMgr.roleOption.ACCOUNTANT') },
                        { value: 'MODERATOR', label: t('opsExtra.admin.accountMgr.roleOption.MODERATOR') },
                        { value: 'ADMIN', label: t('opsExtra.admin.accountMgr.roleOption.ADMIN') },
                        { value: 'USER', label: t('opsExtra.admin.accountMgr.roleOption.USER') },
                      ]}
                    />
                  </div>

                  {(newRoleCode === 'MANAGER' || newRoleCode === 'STAFF') && (
                    <div>
                      <label className="mb-1 block font-semibold text-neutral-700">
                        {t('opsExtra.admin.accountMgr.attachTenantLabel')}
                      </label>
                      <PillSelect
                        value={newProviderId}
                        onChange={setNewProviderId}
                        ariaLabel={t('opsExtra.admin.accountMgr.selectTenantAria')}
                        variant="field"
                        menuAlign="full"
                        options={tenants.map((p) => ({
                          value: p.id,
                          label: p.name,
                        }))}
                      />
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2.5 border-t border-neutral-100 pt-4">
                  <ActionButton type="button" variant="outline" size="sm" onClick={() => setCreateOpen(false)}>
                    {t('opsExtra.admin.accountMgr.cancelBtn')}
                  </ActionButton>
                  <ActionButton type="submit" variant="ink" size="sm" disabled={creating}>
                    {creating ? t('opsExtra.admin.accountMgr.creatingBtn') : t('opsExtra.admin.accountMgr.confirmCreateBtn')}
                  </ActionButton>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* OVERLAY MODAL: ASSIGN ADDITIONAL RBAC ROLE */}
      <AnimatePresence>
        {roleModalUser && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
            onClick={() => setRoleModalUser(null)}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              transition={{ duration: 0.2, ease: EXPO_EASE }}
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              className="w-full max-w-md rounded-[26px] border border-neutral-200 bg-white p-6 shadow-2xl space-y-4 text-xs"
            >
              <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
                <div>
                  <span className="font-bold uppercase tracking-wider text-[#0E4F7E]">
                    {t('opsExtra.admin.accountMgr.rbacModalBadge')}
                  </span>
                  <h4 className="mt-0.5 text-base font-bold text-[#0F172A]">
                    {t('opsExtra.admin.accountMgr.rbacModalTitle', { username: roleModalUser.username })}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setRoleModalUser(null)}
                  className="rounded-full p-1 text-neutral-500 hover:bg-neutral-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <form onSubmit={handleAssignRoleSubmit} className="space-y-4">
                <div>
                  <label className="mb-1 block font-semibold text-neutral-700">{t('opsExtra.admin.accountMgr.chooseRoleLabel')}</label>
                  <PillSelect
                    value={grantRoleCode}
                    onChange={(v) => setGrantRoleCode(v as RoleCode)}
                    ariaLabel={t('opsExtra.admin.accountMgr.chooseExtraRoleAria')}
                    variant="field"
                    menuAlign="full"
                    options={[
                      { value: 'ADMIN', label: 'ADMIN (Platform)' },
                      { value: 'MODERATOR', label: 'MODERATOR (Platform)' },
                      { value: 'ACCOUNTANT', label: 'ACCOUNTANT (Platform)' },
                      { value: 'MANAGER', label: 'MANAGER (Tenant)' },
                      { value: 'STAFF', label: 'STAFF (Tenant)' },
                      { value: 'USER', label: 'USER (Platform)' },
                    ]}
                  />
                </div>

                {(grantRoleCode === 'MANAGER' || grantRoleCode === 'STAFF') && (
                  <div>
                    <label className="mb-1 block font-semibold text-neutral-700">
                      {t('opsExtra.admin.accountMgr.tenantScopeLabel')}
                    </label>
                    <PillSelect
                      value={grantProviderId}
                      onChange={setGrantProviderId}
                      ariaLabel={t('opsExtra.admin.accountMgr.chooseTenantScopeAria')}
                      variant="field"
                      menuAlign="full"
                      options={tenants.map((p) => ({
                        value: p.id,
                        label: p.name,
                      }))}
                    />
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2">
                  <ActionButton type="button" variant="outline" size="sm" onClick={() => setRoleModalUser(null)}>
                    {t('opsExtra.admin.accountMgr.closeBtn')}
                  </ActionButton>
                  <ActionButton type="submit" variant="ink" size="sm" disabled={mutatingId === roleModalUser.id}>
                    {t('opsExtra.admin.accountMgr.savePermissionsBtn')}
                  </ActionButton>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

