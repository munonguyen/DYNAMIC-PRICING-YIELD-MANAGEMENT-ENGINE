import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  EyeOff,
  Flag,
  Landmark,
  MessageSquareWarning,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  VolumeX,
} from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import {
  fetchLessorApplicationsPage,
  fetchModerationFlaggedCommentsPage,
  fetchModerationOpenReportsPage,
  fetchModerationPendingPostsPage,
} from '@shared/api/paginationApi';
import { usePaginatedQuery } from '@shared/hooks/usePaginatedQuery';
import type {
  AuthSession,
  CommunityCommentItem,
  CommunityPostItem,
  LessorApplicationRecord,
  ModerationDashboardOverview,
  ModerationKycOverview,
  ModerationReportItem,
  ToxicKeywordRuleItem,
} from '@shared/types/marketplace';
import { useCommunitySocket } from '@shared/hooks/useCommunitySocket';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { PaginationBar } from '@shared/components/ui/PaginationBar';
import { EXPO_EASE } from '@shared/components/ui/motionPrimitives';
import { describeSystemError } from '@shared/utils/systemMessages';

interface ModeratorTrustCenterProps {
  session: AuthSession;
  controlledAdminTab?: string;
  embeddedInAdmin?: boolean;
  kycQueue?: LessorApplicationRecord[];
  reviewingId?: string | null;
  onReviewPartnerApplication?: (
    id: string,
    decision: 'APPROVED' | 'REJECTED',
    customNote?: string
  ) => void;
  onLogout?: () => void;
}

type ModTabId =
  | 'PENDING_POSTS'
  | 'BANK_KYC'
  | 'IDENTITY_KYC'
  | 'FLAGGED_COMMENTS'
  | 'OPEN_REPORTS'
  | 'KEYWORDS';

const ADMIN_TO_MOD_TAB: Record<string, ModTabId> = {
  OPERATIONS: 'PENDING_POSTS',
  ADMIN_KYC: 'BANK_KYC',
  USER_ACCOUNTS: 'IDENTITY_KYC',
  COMMUNITY_MODERATION: 'OPEN_REPORTS',
  AUDIT_TRAIL: 'KEYWORDS',
};

export const ModeratorTrustCenter: React.FC<ModeratorTrustCenterProps> = ({
  session,
  controlledAdminTab,
  embeddedInAdmin = false,
  kycQueue = [],
  reviewingId = null,
  onReviewPartnerApplication,
  onLogout,
}) => {
  const { t, i18n } = useTranslation();
  const isVi = !i18n.resolvedLanguage?.startsWith('en');
  const locale = isVi ? 'vi-VN' : 'en-US';
  const [activeTab, setActiveTab] = useState<ModTabId>('PENDING_POSTS');

  useEffect(() => {
    if (!controlledAdminTab) return;
    const mapped = ADMIN_TO_MOD_TAB[controlledAdminTab];
    if (mapped) setActiveTab(mapped);
  }, [controlledAdminTab]);
  const [overview, setOverview] = useState<ModerationDashboardOverview | null>(null);
  const [kycOverview, setKycOverview] = useState<ModerationKycOverview | null>(null);
  const [kycLoadError, setKycLoadError] = useState<string | null>(null);
  const [keywords, setKeywords] = useState<ToxicKeywordRuleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add Keyword Form
  const [newPattern, setNewPattern] = useState('');
  const [newCategory, setNewCategory] = useState('PROFANITY');
  const [newSeverity, setNewSeverity] = useState('BLOCK_IMMEDIATE');
  const [savingRule, setSavingRule] = useState(false);

  const flashToast = (message: string, kind: 'success' | 'error' = 'success') => {
    setToast({ kind, message });
    window.setTimeout(() => setToast(null), 4000);
  };

  const loadData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    setKycLoadError(null);
    try {
      const [ov, rules, kycResult] = await Promise.all([
        marketplaceApi.getModerationOverview(signal),
        marketplaceApi.listToxicKeywordRules(signal),
        marketplaceApi
          .getModerationKycOverview(signal)
          .then((data) => ({ data, error: null as string | null }))
          .catch((kycErr) => ({
            data: null,
            error: describeSystemError(
              kycErr,
              isVi ? 'Không thể tải hàng chờ xác minh KYC.' : 'Unable to load KYC verification queue.'
            ).message,
          })),
      ]);
      if (!signal?.aborted) {
        setOverview(ov);
        setKeywords(rules);
        setKycOverview(kycResult.data);
        setKycLoadError(kycResult.error);
      }
    } catch (err) {
      if (!signal?.aborted) {
        setOverview(null);
        setError(describeSystemError(err, t('opsExtra.moderator.trustCenter.errors.loadQueue')).message);
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [t, isVi]);

  useEffect(() => {
    const c = new AbortController();
    void loadData(c.signal);
    return () => c.abort();
  }, [loadData]);

  const pendingPostsQuery = usePaginatedQuery<CommunityPostItem, Record<string, never>>({
    filters: {},
    initialSize: 20,
    enabled: activeTab === 'PENDING_POSTS',
    fetcher: ({ page, size, signal }) => fetchModerationPendingPostsPage({ page, size, signal }),
  });

  const flaggedCommentsQuery = usePaginatedQuery<CommunityCommentItem, Record<string, never>>({
    filters: {},
    initialSize: 20,
    enabled: activeTab === 'FLAGGED_COMMENTS',
    fetcher: ({ page, size, signal }) => fetchModerationFlaggedCommentsPage({ page, size, signal }),
  });

  const openReportsQuery = usePaginatedQuery<ModerationReportItem, Record<string, never>>({
    filters: {},
    initialSize: 20,
    enabled: activeTab === 'OPEN_REPORTS',
    fetcher: ({ page, size, signal }) => fetchModerationOpenReportsPage({ page, size, signal }),
  });

  const partnerKycQuery = usePaginatedQuery<LessorApplicationRecord, Record<string, never>>({
    filters: {},
    initialSize: 20,
    enabled: activeTab === 'IDENTITY_KYC',
    fetcher: ({ page, size, signal }) => fetchLessorApplicationsPage({ page, size, signal }),
  });

  const refreshActiveQueue = useCallback(() => {
    if (activeTab === 'PENDING_POSTS') pendingPostsQuery.refresh();
    else if (activeTab === 'FLAGGED_COMMENTS') flaggedCommentsQuery.refresh();
    else if (activeTab === 'OPEN_REPORTS') openReportsQuery.refresh();
    else if (activeTab === 'IDENTITY_KYC') partnerKycQuery.refresh();
  }, [activeTab, pendingPostsQuery, flaggedCommentsQuery, openReportsQuery, partnerKycQuery]);

  useCommunitySocket({
    token: session.accessToken,
    enabled: true,
    onModQueueUpdated: () => {
      void loadData();
      refreshActiveQueue();
    },
  });

  const handlePostDecision = async (postId: string, action: 'APPROVE' | 'REJECT' | 'HIDE') => {
    setBusyId(postId);
    try {
      await marketplaceApi.decideModerationPost(postId, action, noteById[postId]);
      flashToast(
        action === 'APPROVE'
          ? t('opsExtra.moderator.trustCenter.toasts.postApproved')
          : t('opsExtra.moderator.trustCenter.toasts.postRejected')
      );
      pendingPostsQuery.handleRowsRemoved(1);
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, t('opsExtra.moderator.trustCenter.errors.actionFailed')).message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleBankKycDecision = async (requestId: string, action: 'APPROVE' | 'REJECT') => {
    setBusyId(requestId);
    try {
      await marketplaceApi.decideModerationBankKyc(requestId, action, noteById[requestId]);
      flashToast(
        action === 'APPROVE'
          ? isVi
            ? 'Đã xác minh thông tin tài khoản ngân hàng đối tác (chưa phát sinh lệnh chuyển tiền).'
            : 'Partner bank account details verified (does not trigger any bank transfer).'
          : t('opsExtra.moderator.trustCenter.toasts.bankRejected')
      );
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, t('opsExtra.moderator.trustCenter.errors.bankFailed')).message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleIdentityKycDecision = async (submissionId: string, action: 'VERIFIED' | 'REJECTED') => {
    setBusyId(submissionId);
    try {
      await marketplaceApi.decideModerationIdentityKyc(submissionId, action, noteById[submissionId]);
      flashToast(
        action === 'VERIFIED'
          ? t('opsExtra.moderator.trustCenter.toasts.identityApproved')
          : t('opsExtra.moderator.trustCenter.toasts.identityRejected')
      );
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, t('opsExtra.moderator.trustCenter.errors.identityFailed')).message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleCommentDecision = async (commentId: string, action: 'APPROVE' | 'REJECT') => {
    setBusyId(commentId);
    try {
      await marketplaceApi.decideModerationComment(commentId, action, noteById[commentId]);
      flashToast(
        action === 'APPROVE'
          ? t('opsExtra.moderator.trustCenter.toasts.commentApproved')
          : t('opsExtra.moderator.trustCenter.toasts.commentDeleted')
      );
      flaggedCommentsQuery.handleRowsRemoved(1);
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, t('opsExtra.moderator.trustCenter.errors.actionFailed')).message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveReport = async (reportId: string, action: 'ACTION' | 'DISMISS') => {
    setBusyId(reportId);
    try {
      await marketplaceApi.resolveModerationReport(reportId, action, noteById[reportId]);
      flashToast(
        action === 'ACTION'
          ? t('opsExtra.moderator.trustCenter.toasts.reportActioned')
          : t('opsExtra.moderator.trustCenter.toasts.reportDismissed')
      );
      openReportsQuery.handleRowsRemoved(1);
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, t('opsExtra.moderator.trustCenter.errors.reportFailed')).message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleMuteUser = async (userId: string, authorName: string, hours: number) => {
    setBusyId(userId);
    try {
      await marketplaceApi.muteCommunityUser(
        userId,
        hours,
        t('opsExtra.moderator.trustCenter.muteReason')
      );
      flashToast(t('opsExtra.moderator.trustCenter.toasts.userMuted', { authorName, hours }));
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, t('opsExtra.moderator.trustCenter.errors.muteFailed')).message, 'error');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPattern.trim()) return;
    setSavingRule(true);
    try {
      await marketplaceApi.upsertToxicKeywordRule({
        pattern: newPattern.trim(),
        category: newCategory,
        severity: newSeverity,
        active: true,
      });
      setNewPattern('');
      flashToast(t('opsExtra.moderator.trustCenter.toasts.ruleSaved'));
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, t('opsExtra.moderator.trustCenter.errors.ruleSaveFailed')).message, 'error');
    } finally {
      setSavingRule(false);
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    try {
      await marketplaceApi.deleteToxicKeywordRule(ruleId);
      flashToast(t('opsExtra.moderator.trustCenter.toasts.ruleDeleted'));
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, t('opsExtra.moderator.trustCenter.errors.ruleDeleteFailed')).message, 'error');
    }
  };

  const pendingBankCount = kycOverview?.pendingBankKycCount ?? 0;
  const pendingIdentityCount = (kycOverview?.pendingIdentityKycCount ?? 0) + kycQueue.filter((k) => k.status === 'PENDING_REVIEW').length;

  return (
    <section className={embeddedInAdmin ? 'space-y-6' : 'py-8 sm:py-10'}>
      <div className={embeddedInAdmin ? 'space-y-6' : 'mx-auto max-w-[1400px] px-4 sm:px-8 space-y-6'}>
        {!embeddedInAdmin && (
          <div className="relative overflow-hidden rounded-[28px] border border-violet-300/30 bg-gradient-to-br from-[#17122B] via-[#251B47] to-[#3B2673] p-6 sm:p-8 text-white shadow-[0_22px_54px_rgba(37,27,71,0.24)]">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-violet-100 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#251B47]">
                    {t('opsExtra.moderator.trustCenter.hero.badge')}
                  </span>
                  <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-medium text-violet-100">
                    {t('opsExtra.moderator.trustCenter.hero.scopeBadge')}
                  </span>
                  <span className="rounded-full border border-white/15 bg-black/25 px-3 py-1 text-[11px] text-white/80">
                    @{session.username}
                  </span>
                </div>
                <h1 className="text-2xl sm:text-[32px] font-bold tracking-tight text-white">
                  {t('opsExtra.moderator.trustCenter.hero.title')}
                </h1>
                <p className="max-w-2xl text-xs sm:text-sm text-violet-100/85">
                  {t('opsExtra.moderator.trustCenter.hero.subtitle')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <ActionButton
                  variant="glass"
                  size="sm"
                  onClick={() => {
                    void loadData();
                    refreshActiveQueue();
                  }}
                >
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                  {t('opsExtra.moderator.trustCenter.actions.refreshQueue')}
                </ActionButton>
                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    className="rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
                  >
                    {t('opsExtra.moderator.trustCenter.actions.logout')}
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {toast && (
          <div
            role={toast.kind === 'error' ? 'alert' : 'status'}
            aria-live={toast.kind === 'error' ? 'assertive' : 'polite'}
            className={`rounded-2xl border px-4 py-3 text-xs font-semibold ${
              toast.kind === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-900'
                : 'border-emerald-200 bg-emerald-50 text-emerald-900'
            }`}
          >
            {toast.message}
          </div>
        )}
        {error && (
          <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>
        )}
        {kycLoadError && !error && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
          >
            <span>{kycLoadError}</span>
            <button
              type="button"
              onClick={() => void loadData()}
              className="min-h-8 rounded-full border border-amber-300 bg-white px-3 py-1 font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              {isVi ? 'Thử tải lại' : 'Retry'}
            </button>
          </div>
        )}

        {/* KPI Grid */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          {[
            { label: t('opsExtra.moderator.trustCenter.kpis.pendingPosts'), val: error || !overview ? '—' : overview.pendingPostCount, tone: 'text-amber-700 bg-amber-50' },
            { label: t('opsExtra.moderator.trustCenter.kpis.pendingBank'), val: error || kycLoadError || !kycOverview ? '—' : pendingBankCount, tone: 'text-emerald-700 bg-emerald-50' },
            { label: t('opsExtra.moderator.trustCenter.kpis.pendingIdentity'), val: error || kycLoadError ? '—' : pendingIdentityCount, tone: 'text-sky-700 bg-sky-50' },
            { label: t('opsExtra.moderator.trustCenter.kpis.heldComments'), val: error || !overview ? '—' : overview.heldCommentCount, tone: 'text-rose-700 bg-rose-50' },
            { label: t('opsExtra.moderator.trustCenter.kpis.openReports'), val: error || !overview ? '—' : overview.openReportCount, tone: 'text-violet-700 bg-violet-50' },
            { label: t('opsExtra.moderator.trustCenter.kpis.antiToxicRules'), val: error ? '—' : overview?.activeKeywordCount ?? keywords.length, tone: 'text-slate-700 bg-slate-100' },
          ].map((k) => (
            <div key={k.label} className="rounded-2xl border border-neutral-200/90 bg-white p-4 shadow-2xs">
              <div className="text-[11px] font-semibold text-neutral-500">{k.label}</div>
              <div className={`mt-1.5 inline-block rounded-xl px-2.5 py-0.5 text-2xl font-extrabold tabular-nums ${k.tone}`}>
                {loading ? '—' : k.val}
              </div>
            </div>
          ))}
        </div>

        {/* Navigation Pills */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'PENDING_POSTS', label: t('opsExtra.moderator.trustCenter.tabs.pendingPosts', { count: overview?.pendingPostCount ?? 0 }) },
              { id: 'BANK_KYC', label: t('opsExtra.moderator.trustCenter.tabs.bankKyc', { count: pendingBankCount }) },
              { id: 'IDENTITY_KYC', label: t('opsExtra.moderator.trustCenter.tabs.identityKyc', { count: pendingIdentityCount }) },
              { id: 'FLAGGED_COMMENTS', label: t('opsExtra.moderator.trustCenter.tabs.flaggedComments', { count: overview?.heldCommentCount ?? 0 }) },
              { id: 'OPEN_REPORTS', label: t('opsExtra.moderator.trustCenter.tabs.openReports', { count: overview?.openReportCount ?? 0 }) },
              { id: 'KEYWORDS', label: t('opsExtra.moderator.trustCenter.tabs.keywords', { count: keywords.length }) },
            ] as { id: ModTabId; label: string }[]
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`cursor-pointer rounded-full border px-4 py-2 text-xs font-bold transition ${
                activeTab === tab.id
                  ? 'border-[#251B47] bg-[#251B47] text-white shadow-xs'
                  : 'border-neutral-200 bg-white text-neutral-700 hover:border-violet-300'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading && !overview ? (
          <div className="h-44 animate-pulse rounded-3xl bg-white border border-neutral-200" />
        ) : (
          <>
            {/* Tab: Pending Community Posts */}
            {activeTab === 'PENDING_POSTS' && (
              <div className="space-y-3">
                {pendingPostsQuery.loading ? (
                  <div className="rounded-3xl border border-neutral-200 bg-white p-10 text-center text-xs text-neutral-500">
                    {isVi ? 'Đang tải bài viết chờ duyệt…' : 'Loading pending posts…'}
                  </div>
                ) : pendingPostsQuery.errorMessage && pendingPostsQuery.items.length === 0 ? (
                  <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-xs text-rose-800">
                    {pendingPostsQuery.errorMessage}
                  </div>
                ) : pendingPostsQuery.items.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-10 text-center text-xs text-neutral-500">
                    {t('opsExtra.moderator.trustCenter.pendingPosts.empty')}
                  </div>
                ) : (
                  pendingPostsQuery.items.map((post, idx) => (
                    <motion.div
                      key={post.id}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.22, delay: idx * 0.03, ease: EXPO_EASE }}
                      className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-2xs space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#0F172A]">{post.authorName}</span>
                          <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[10.5px] font-bold">
                            {post.postType} · {post.sportCode}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                              post.riskScore >= 30 ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {post.riskScore >= 30 ? <AlertTriangle className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
                            {t('opsExtra.moderator.trustCenter.common.riskScore', { score: post.riskScore })}
                          </span>
                        </div>
                        <span className="text-[11px] text-neutral-400">
                          {new Date(post.createdAt).toLocaleString(locale)}
                        </span>
                      </div>
                      {post.riskFlags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {post.riskFlags.map((flag) => (
                            <span
                              key={flag}
                              className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[10.5px] font-semibold text-rose-700"
                            >
                              {t('opsExtra.moderator.trustCenter.pendingPosts.riskFlag', { flag })}
                            </span>
                          ))}
                        </div>
                      )}
                      <div>
                        {post.title && <h4 className="text-sm font-bold text-[#0F172A]">{post.title}</h4>}
                        <p className="mt-1 text-xs leading-relaxed text-neutral-700">{post.body}</p>
                      </div>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 border-t border-neutral-100 pt-3">
                        <input
                          type="text"
                          value={noteById[post.id] ?? ''}
                          onChange={(e) => setNoteById((prev) => ({ ...prev, [post.id]: e.target.value }))}
                          placeholder={t('opsExtra.moderator.trustCenter.pendingPosts.notePlaceholder')}
                          className="flex-1 rounded-xl border border-neutral-300 px-3 py-1.5 text-xs"
                        />
                        <div className="flex flex-wrap gap-2">
                          <ActionButton
                            variant="forest"
                            size="sm"
                            disabled={busyId === post.id}
                            onClick={() => void handlePostDecision(post.id, 'APPROVE')}
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                            {t('opsExtra.moderator.trustCenter.pendingPosts.approveBtn')}
                          </ActionButton>
                          <ActionButton
                            variant="outline"
                            size="sm"
                            disabled={busyId === post.id}
                            onClick={() => void handlePostDecision(post.id, 'REJECT')}
                          >
                            <EyeOff className="mr-1 h-3.5 w-3.5" />
                            {t('opsExtra.moderator.trustCenter.common.reject')}
                          </ActionButton>
                          <button
                            type="button"
                            disabled={busyId === post.authorId}
                            onClick={() => void handleMuteUser(post.authorId, post.authorName, 24)}
                            className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                          >
                            <VolumeX className="h-3.5 w-3.5" />
                            {isVi ? 'Tạm khóa đăng bài 24h' : 'Mute posting 24h'}
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  ))
                )}
                <PaginationBar
                  page={pendingPostsQuery.page}
                  size={pendingPostsQuery.size}
                  totalElements={pendingPostsQuery.totalElements}
                  totalPages={pendingPostsQuery.totalPages}
                  itemCount={pendingPostsQuery.items.length}
                  hasNext={pendingPostsQuery.hasNext}
                  hasPrevious={pendingPostsQuery.hasPrevious}
                  loading={pendingPostsQuery.isFetching}
                  error={pendingPostsQuery.errorMessage}
                  onRetry={pendingPostsQuery.refresh}
                  onPageChange={pendingPostsQuery.setPage}
                  onSizeChange={pendingPostsQuery.setSize}
                  itemLabel={isVi ? 'bài viết' : 'posts'}
                />
              </div>
            )}

            {/* Tab: Lessor Bank KYC Verification */}
            {activeTab === 'BANK_KYC' && (
              <div className="space-y-3">
                {(kycOverview?.bankKycRequests ?? []).length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-10 text-center text-xs text-neutral-500">
                    {t('opsExtra.moderator.trustCenter.bankKyc.empty')}
                  </div>
                ) : (
                  kycOverview!.bankKycRequests.map((req) => (
                    <div
                      key={req.id}
                      className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-2xs space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <Landmark className="h-4 w-4 text-[#16422C]" />
                          <span className="font-mono text-xs font-bold text-[#0F172A]">{req.requestCode}</span>
                          <span className="text-sm font-bold text-[#16422C]">{req.tenantName}</span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                              req.holderMatchScore >= 80
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {t('opsExtra.moderator.trustCenter.bankKyc.matchScore', { score: req.holderMatchScore })}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                              req.status === 'PENDING_KYC_VERIFY'
                                ? 'bg-amber-100 text-amber-900'
                                : req.status === 'APPROVED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {req.status}
                          </span>
                        </div>
                        <span className="text-[11px] text-neutral-400">
                          {t('opsExtra.moderator.trustCenter.bankKyc.submittedBy', {
                            name: req.submittedByName,
                            date: new Date(req.createdAt).toLocaleString(locale),
                          })}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-3 rounded-2xl bg-[#F8FAF9] p-4 text-xs sm:grid-cols-4 border border-neutral-200/70">
                        <div>
                          <div className="text-neutral-500">{t('opsExtra.moderator.trustCenter.bankKyc.fields.bank')}</div>
                          <div className="font-bold text-[#0F172A]">
                            {req.bankName} ({req.bankCode})
                          </div>
                        </div>
                        <div>
                          <div className="text-neutral-500">{t('opsExtra.moderator.trustCenter.bankKyc.fields.accountNumber')}</div>
                          <div className="font-mono font-bold text-[#16422C]">{req.bankAccountNumber}</div>
                        </div>
                        <div>
                          <div className="text-neutral-500">{t('opsExtra.moderator.trustCenter.bankKyc.fields.accountHolder')}</div>
                          <div className="font-bold text-[#0F172A]">{req.bankAccountHolder}</div>
                        </div>
                        <div>
                          <div className="text-neutral-500">{t('opsExtra.moderator.trustCenter.bankKyc.fields.repIdAndTax')}</div>
                          <div className="font-semibold text-[#0F172A]">
                            {t('opsExtra.moderator.trustCenter.bankKyc.repTaxValue', {
                              cccd: req.maskedRepresentativeCccd,
                              name: req.representativeName,
                              tax: req.taxCode || '—',
                            })}
                          </div>
                        </div>
                      </div>

                      {req.autoCheckFlags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {req.autoCheckFlags.map((flag) => (
                            <span
                              key={flag}
                              className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                                flag.includes('MISMATCH')
                                  ? 'border-rose-200 bg-rose-50 text-rose-700'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-700'
                              }`}
                            >
                              {flag}
                            </span>
                          ))}
                        </div>
                      )}

                      {req.proofNote && (
                        <p className="text-xs text-neutral-600">
                          {t('opsExtra.moderator.trustCenter.bankKyc.proofNote', { note: req.proofNote })}
                        </p>
                      )}

                      {req.status === 'PENDING_KYC_VERIFY' && (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 border-t border-neutral-100 pt-3">
                          <input
                            type="text"
                            value={noteById[req.id] ?? ''}
                            onChange={(e) => setNoteById((prev) => ({ ...prev, [req.id]: e.target.value }))}
                            placeholder={t('opsExtra.moderator.trustCenter.bankKyc.notePlaceholder')}
                            className="flex-1 rounded-xl border border-neutral-300 px-3 py-1.5 text-xs"
                          />
                          <ActionButton
                            variant="forest"
                            size="sm"
                            disabled={busyId === req.id}
                            onClick={() => void handleBankKycDecision(req.id, 'APPROVE')}
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                            {isVi ? 'Xác nhận thông tin NH' : 'Verify bank account'}
                          </ActionButton>
                          <ActionButton
                            variant="outline"
                            size="sm"
                            disabled={busyId === req.id}
                            onClick={() => void handleBankKycDecision(req.id, 'REJECT')}
                          >
                            {t('opsExtra.moderator.trustCenter.common.reject')}
                          </ActionButton>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Tab: Personal CCCD Identity & Partner Lessor KYC */}
            {activeTab === 'IDENTITY_KYC' && (
              <div className="space-y-6">
                {/* Personal CCCD Identity Submissions */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#251B47]">
                    <UserCheck className="h-4 w-4" />
                    {t('opsExtra.moderator.trustCenter.identityKyc.personalTitle', {
                      count: kycOverview?.identityKycSubmissions.length ?? 0,
                    })}
                  </div>
                  {(kycOverview?.identityKycSubmissions ?? []).length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-8 text-center text-xs text-neutral-500">
                      {t('opsExtra.moderator.trustCenter.identityKyc.personalEmpty')}
                    </div>
                  ) : (
                    kycOverview!.identityKycSubmissions.map((sub) => (
                      <div
                        key={sub.id}
                        className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-2xs space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-[#0F172A]">{sub.submissionCode}</span>
                            <strong className="text-sm text-[#0F172A]">{sub.fullName}</strong>
                            <span className="text-neutral-500">@{sub.username}</span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                                sub.status === 'VERIFIED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : sub.status === 'REJECTED'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {sub.status}
                            </span>
                          </div>
                          <span className="text-neutral-400">{new Date(sub.createdAt).toLocaleString(locale)}</span>
                        </div>

                        <div className="grid grid-cols-1 gap-2 rounded-2xl bg-[#F8FAFC] p-3.5 text-xs sm:grid-cols-4 border border-neutral-200/70">
                          <div>
                            <span className="text-neutral-500">{t('opsExtra.moderator.trustCenter.identityKyc.fields.idNumber')}</span>{' '}
                            <strong className="font-mono">{sub.maskedCccdNumber}</strong>
                          </div>
                          <div>
                            <span className="text-neutral-500">{t('opsExtra.moderator.trustCenter.identityKyc.fields.dob')}</span>{' '}
                            <strong>{sub.dateOfBirth || '—'}</strong>
                          </div>
                          <div>
                            <span className="text-neutral-500">{t('opsExtra.moderator.trustCenter.identityKyc.fields.gender')}</span> <strong>{sub.gender || '—'}</strong>
                          </div>
                          <div>
                            <span className="text-neutral-500">{t('opsExtra.moderator.trustCenter.identityKyc.fields.address')}</span>{' '}
                            <strong>{sub.permanentAddress || '—'}</strong>
                          </div>
                        </div>

                        {sub.riskFlags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {sub.riskFlags.map((flag) => {
                              const isPositive = /CLEAN|VERIFIED|MATCH/i.test(flag) && !/MISMATCH/i.test(flag);
                              return (
                                <span
                                  key={flag}
                                  className={`rounded-full border px-2.5 py-0.5 text-[10.5px] font-semibold ${
                                    isPositive
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                      : 'bg-amber-50 border-amber-200 text-amber-800'
                                  }`}
                                >
                                  {flag}
                                </span>
                              );
                            })}
                          </div>
                        )}

                        {sub.status === 'PENDING_KYC_VERIFY' && (
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2 border-t border-neutral-100 pt-3">
                            <input
                              type="text"
                              value={noteById[sub.id] ?? ''}
                              onChange={(e) => setNoteById((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                              placeholder={t('opsExtra.moderator.trustCenter.identityKyc.personalNotePlaceholder')}
                              className="flex-1 rounded-xl border border-neutral-300 px-3 py-1.5 text-xs"
                            />
                            <ActionButton
                              variant="forest"
                              size="sm"
                              disabled={busyId === sub.id}
                              onClick={() => void handleIdentityKycDecision(sub.id, 'VERIFIED')}
                            >
                              {t('opsExtra.moderator.trustCenter.identityKyc.verifyBtn')}
                            </ActionButton>
                            <ActionButton
                              variant="outline"
                              size="sm"
                              disabled={busyId === sub.id}
                              onClick={() => void handleIdentityKycDecision(sub.id, 'REJECTED')}
                            >
                              {t('opsExtra.moderator.trustCenter.common.reject')}
                            </ActionButton>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Partner Lessor Onboarding KYC Applications */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#16422C]">
                    <Building2 className="h-4 w-4" />
                    {t('opsExtra.moderator.trustCenter.identityKyc.partnerTitle', {
                      count: partnerKycQuery.totalElements,
                    })}
                  </div>
                  {partnerKycQuery.loading ? (
                    <div className="rounded-3xl border border-neutral-200 bg-white p-8 text-center text-xs text-neutral-500">
                      {isVi ? 'Đang tải hồ sơ đối tác…' : 'Loading partner KYC applications…'}
                    </div>
                  ) : partnerKycQuery.errorMessage && partnerKycQuery.items.length === 0 ? (
                    <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-5 text-xs text-rose-800">
                      {partnerKycQuery.errorMessage}
                    </div>
                  ) : partnerKycQuery.items.length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-8 text-center text-xs text-neutral-500">
                      {t('opsExtra.moderator.trustCenter.identityKyc.partnerEmpty')}
                    </div>
                  ) : (
                    partnerKycQuery.items.map((app) => (
                      <div
                        key={app.id}
                        className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-2xs space-y-2.5 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-[#0F172A]">{app.referenceCode}</span>
                            <strong className="text-sm text-[#16422C]">{app.venueName}</strong>
                            <span className="text-neutral-600">({app.legalEntityName})</span>
                            <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[10.5px] font-bold">
                              {t('opsExtra.moderator.trustCenter.identityKyc.taxBankBadge', {
                                tax: app.taxCode,
                                bankCode: app.bankCode,
                                account: app.maskedBankAccountNumber,
                              })}
                            </span>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                                app.status === 'APPROVED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : app.status === 'REJECTED'
                                    ? 'bg-rose-100 text-rose-800'
                                    : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {app.status}
                            </span>
                          </div>
                          <span className="font-semibold text-neutral-500">
                            {t('opsExtra.moderator.trustCenter.common.riskScore', { score: app.riskScore })}
                          </span>
                        </div>
                        <p className="text-neutral-600">
                          {t('opsExtra.moderator.trustCenter.identityKyc.repSummary', {
                            rep: app.representativeFullName,
                            cccd: app.maskedCccdNumber,
                            holder: app.bankAccountHolder,
                          })}
                        </p>
                        {app.status === 'PENDING_REVIEW' && onReviewPartnerApplication && (
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-100">
                            <input
                              type="text"
                              value={noteById[app.id] ?? ''}
                              onChange={(e) => setNoteById((prev) => ({ ...prev, [app.id]: e.target.value }))}
                              placeholder={t('opsExtra.moderator.trustCenter.identityKyc.partnerNotePlaceholder')}
                              className="flex-1 rounded-xl border border-neutral-300 px-3 py-1.5 text-xs"
                            />
                            <ActionButton
                              variant="forest"
                              size="sm"
                              disabled={reviewingId === app.id}
                              onClick={async () => {
                                await Promise.resolve(onReviewPartnerApplication(app.id, 'APPROVED', noteById[app.id]));
                                partnerKycQuery.refresh();
                                await loadData();
                              }}
                            >
                              {t('opsExtra.moderator.trustCenter.identityKyc.approveTenantBtn')}
                            </ActionButton>
                            <ActionButton
                              variant="outline"
                              size="sm"
                              disabled={reviewingId === app.id}
                              onClick={async () => {
                                await Promise.resolve(onReviewPartnerApplication(app.id, 'REJECTED', noteById[app.id]));
                                partnerKycQuery.refresh();
                                await loadData();
                              }}
                            >
                              {t('opsExtra.moderator.trustCenter.common.reject')}
                            </ActionButton>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                  <PaginationBar
                    page={partnerKycQuery.page}
                    size={partnerKycQuery.size}
                    totalElements={partnerKycQuery.totalElements}
                    totalPages={partnerKycQuery.totalPages}
                    itemCount={partnerKycQuery.items.length}
                    hasNext={partnerKycQuery.hasNext}
                    hasPrevious={partnerKycQuery.hasPrevious}
                    loading={partnerKycQuery.isFetching}
                    error={partnerKycQuery.errorMessage}
                    onRetry={partnerKycQuery.refresh}
                    onPageChange={partnerKycQuery.setPage}
                    onSizeChange={partnerKycQuery.setSize}
                    itemLabel={isVi ? 'hồ sơ' : 'applications'}
                  />
                </div>
              </div>
            )}

            {/* Tab: Flagged Comments */}
            {activeTab === 'FLAGGED_COMMENTS' && (
              <div className="space-y-3">
                {flaggedCommentsQuery.loading ? (
                  <div className="rounded-3xl border border-neutral-200 bg-white p-10 text-center text-xs text-neutral-500">
                    {isVi ? 'Đang tải bình luận bị gắn cờ…' : 'Loading flagged comments…'}
                  </div>
                ) : flaggedCommentsQuery.errorMessage && flaggedCommentsQuery.items.length === 0 ? (
                  <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-xs text-rose-800">
                    {flaggedCommentsQuery.errorMessage}
                  </div>
                ) : flaggedCommentsQuery.items.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-10 text-center text-xs text-neutral-500">
                    {t('opsExtra.moderator.trustCenter.flaggedComments.empty')}
                  </div>
                ) : (
                  flaggedCommentsQuery.items.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-2xs space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <MessageSquareWarning className="h-4 w-4 text-rose-600" />
                          <strong className="text-[#0F172A]">{c.authorName}</strong>
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                            {t('opsExtra.moderator.trustCenter.flaggedComments.badge', {
                              status: c.status,
                              risk: c.riskScore,
                              reports: c.reportCount,
                            })}
                          </span>
                        </div>
                        <span className="text-neutral-400">{new Date(c.createdAt).toLocaleString(locale)}</span>
                      </div>
                      <p className="rounded-2xl bg-neutral-50 p-3 text-xs text-neutral-800">{c.body}</p>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={noteById[c.id] ?? ''}
                          onChange={(e) => setNoteById((prev) => ({ ...prev, [c.id]: e.target.value }))}
                          placeholder={isVi ? 'Ghi chú kiểm duyệt (tùy chọn)…' : 'Moderation note (optional)…'}
                          className="min-h-9 flex-1 rounded-xl border border-neutral-300 px-3 py-1.5 text-xs"
                        />
                        <div className="flex flex-wrap justify-end gap-2">
                          <ActionButton
                            variant="forest"
                            size="sm"
                            disabled={busyId === c.id}
                            onClick={() => void handleCommentDecision(c.id, 'APPROVE')}
                          >
                            {t('opsExtra.moderator.trustCenter.flaggedComments.restoreBtn')}
                          </ActionButton>
                          <ActionButton
                            variant="outline"
                            size="sm"
                            disabled={busyId === c.id}
                            onClick={() => void handleCommentDecision(c.id, 'REJECT')}
                          >
                            {t('opsExtra.moderator.trustCenter.flaggedComments.deleteBtn')}
                          </ActionButton>
                          <button
                            type="button"
                            disabled={busyId === c.authorId}
                            onClick={() => void handleMuteUser(c.authorId, c.authorName, 24)}
                            className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                          >
                            <VolumeX className="h-3.5 w-3.5" />
                            {isVi ? 'Tạm khóa đăng bài 24h' : 'Mute posting 24h'}
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
                <PaginationBar
                  page={flaggedCommentsQuery.page}
                  size={flaggedCommentsQuery.size}
                  totalElements={flaggedCommentsQuery.totalElements}
                  totalPages={flaggedCommentsQuery.totalPages}
                  itemCount={flaggedCommentsQuery.items.length}
                  hasNext={flaggedCommentsQuery.hasNext}
                  hasPrevious={flaggedCommentsQuery.hasPrevious}
                  loading={flaggedCommentsQuery.isFetching}
                  error={flaggedCommentsQuery.errorMessage}
                  onRetry={flaggedCommentsQuery.refresh}
                  onPageChange={flaggedCommentsQuery.setPage}
                  onSizeChange={flaggedCommentsQuery.setSize}
                  itemLabel={isVi ? 'bình luận' : 'comments'}
                />
              </div>
            )}

            {/* Tab: Open Reports */}
            {activeTab === 'OPEN_REPORTS' && (
              <div className="space-y-3">
                {openReportsQuery.loading ? (
                  <div className="rounded-3xl border border-neutral-200 bg-white p-10 text-center text-xs text-neutral-500">
                    {isVi ? 'Đang tải báo cáo vi phạm…' : 'Loading open reports…'}
                  </div>
                ) : openReportsQuery.errorMessage && openReportsQuery.items.length === 0 ? (
                  <div role="alert" className="rounded-3xl border border-rose-200 bg-rose-50 p-6 text-xs text-rose-800">
                    {openReportsQuery.errorMessage}
                  </div>
                ) : openReportsQuery.items.length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-10 text-center text-xs text-neutral-500">
                    {t('opsExtra.moderator.trustCenter.openReports.empty')}
                  </div>
                ) : (
                  openReportsQuery.items.map((rep) => (
                    <div
                      key={rep.id}
                      className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-2xs space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <Flag className="h-4 w-4 text-violet-700" />
                          <span className="rounded-full bg-violet-100 px-2.5 py-0.5 text-[10.5px] font-bold text-violet-900">
                            {rep.targetType} · {rep.reasonCode}
                          </span>
                          <span className="text-neutral-600">
                            {t('opsExtra.moderator.trustCenter.openReports.reporterLabel')}{' '}
                            <strong>{rep.reporterName}</strong> ·{' '}
                            {t('opsExtra.moderator.trustCenter.openReports.authorLabel')}{' '}
                            <strong>{rep.targetAuthorName || '—'}</strong>
                          </span>
                        </div>
                        <span className="text-neutral-400">{new Date(rep.createdAt).toLocaleString(locale)}</span>
                      </div>
                      {rep.targetExcerpt && (
                        <div className="rounded-2xl bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-800">
                          "{rep.targetExcerpt}"
                        </div>
                      )}
                      {rep.details && (
                        <p className="text-xs text-neutral-600">
                          {t('opsExtra.moderator.trustCenter.openReports.details', { details: rep.details })}
                        </p>
                      )}
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 pt-1">
                        <input
                          type="text"
                          value={noteById[rep.id] ?? ''}
                          onChange={(e) => setNoteById((prev) => ({ ...prev, [rep.id]: e.target.value }))}
                          placeholder={isVi ? 'Ghi chú xử lý báo cáo (tùy chọn)…' : 'Resolution note (optional)…'}
                          className="min-h-9 flex-1 rounded-xl border border-neutral-300 px-3 py-1.5 text-xs"
                        />
                        <div className="flex flex-wrap justify-end gap-2">
                          <ActionButton
                            variant="ink"
                            size="sm"
                            disabled={busyId === rep.id}
                            onClick={() => void handleResolveReport(rep.id, 'ACTION')}
                          >
                            <ShieldAlert className="mr-1 h-3.5 w-3.5" />
                            {t('opsExtra.moderator.trustCenter.openReports.hideBtn')}
                          </ActionButton>
                          <ActionButton
                            variant="outline"
                            size="sm"
                            disabled={busyId === rep.id}
                            onClick={() => void handleResolveReport(rep.id, 'DISMISS')}
                          >
                            {t('opsExtra.moderator.trustCenter.openReports.dismissBtn')}
                          </ActionButton>
                        </div>
                      </div>
                    </div>
                  ))
                )}
                <PaginationBar
                  page={openReportsQuery.page}
                  size={openReportsQuery.size}
                  totalElements={openReportsQuery.totalElements}
                  totalPages={openReportsQuery.totalPages}
                  itemCount={openReportsQuery.items.length}
                  hasNext={openReportsQuery.hasNext}
                  hasPrevious={openReportsQuery.hasPrevious}
                  loading={openReportsQuery.isFetching}
                  error={openReportsQuery.errorMessage}
                  onRetry={openReportsQuery.refresh}
                  onPageChange={openReportsQuery.setPage}
                  onSizeChange={openReportsQuery.setSize}
                  itemLabel={isVi ? 'báo cáo' : 'reports'}
                />
              </div>
            )}

            {/* Tab: Anti-Toxic Keyword Rules */}
            {activeTab === 'KEYWORDS' && (
              <div className="rounded-3xl border border-neutral-200/90 bg-white p-6 shadow-2xs space-y-5">
                <form onSubmit={handleAddRule} className="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
                  <input
                    type="text"
                    required
                    value={newPattern}
                    onChange={(e) => setNewPattern(e.target.value)}
                    placeholder={t('opsExtra.moderator.trustCenter.keywords.patternPlaceholder')}
                    className="sm:col-span-5 rounded-xl border border-neutral-300 px-3.5 py-2 text-xs"
                  />
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="sm:col-span-3 rounded-xl border border-neutral-300 px-3 py-2 text-xs"
                  >
                    <option value="PROFANITY">{t('opsExtra.moderator.trustCenter.keywords.categories.profanity')}</option>
                    <option value="HARASSMENT">{t('opsExtra.moderator.trustCenter.keywords.categories.harassment')}</option>
                    <option value="GAMBLING_SCAM">{t('opsExtra.moderator.trustCenter.keywords.categories.gamblingScam')}</option>
                    <option value="SPAM_LINK">{t('opsExtra.moderator.trustCenter.keywords.categories.spamLink')}</option>
                    <option value="HATE_SPEECH">{t('opsExtra.moderator.trustCenter.keywords.categories.hateSpeech')}</option>
                  </select>
                  <select
                    value={newSeverity}
                    onChange={(e) => setNewSeverity(e.target.value)}
                    className="sm:col-span-2 rounded-xl border border-neutral-300 px-3 py-2 text-xs"
                  >
                    <option value="BLOCK_IMMEDIATE">{t('opsExtra.moderator.trustCenter.keywords.severities.blockImmediate')}</option>
                    <option value="HOLD_FOR_REVIEW">{t('opsExtra.moderator.trustCenter.keywords.severities.holdForReview')}</option>
                  </select>
                  <ActionButton variant="forest" size="sm" type="submit" disabled={savingRule} className="sm:col-span-2">
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    {t('opsExtra.moderator.trustCenter.keywords.addBtn')}
                  </ActionButton>
                </form>

                {keywords.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-neutral-300 bg-[#F8FAF9] p-8 text-center text-xs text-neutral-500">
                    {isVi
                      ? 'Chưa có từ khóa lọc tự động nào. Thêm quy tắc ở biểu mẫu phía trên.'
                      : 'No anti-toxic keyword rules yet. Add a rule using the form above.'}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {keywords.map((rule) => (
                      <div
                        key={rule.id}
                        className="flex items-center justify-between rounded-2xl border border-neutral-200/80 bg-[#F8FAF9] px-4 py-2.5 text-xs"
                      >
                        <div>
                          <span className="font-bold text-[#0F172A]">"{rule.pattern}"</span>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px]">
                            <span className="font-semibold text-neutral-500">{rule.category}</span>
                            <span>·</span>
                            <span className={`font-bold ${rule.severity === 'BLOCK_IMMEDIATE' ? 'text-rose-700' : 'text-amber-700'}`}>
                              {rule.severity}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          aria-label={isVi ? `Xóa từ khóa ${rule.pattern}` : `Delete keyword rule ${rule.pattern}`}
                          onClick={() => void handleDeleteRule(rule.id)}
                          className="inline-flex min-h-10 min-w-10 cursor-pointer items-center justify-center rounded-full p-2 text-neutral-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
