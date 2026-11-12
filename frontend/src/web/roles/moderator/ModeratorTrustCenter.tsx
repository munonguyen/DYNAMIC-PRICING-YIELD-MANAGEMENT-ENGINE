import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'framer-motion';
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
import type {
  AuthSession,
  LessorApplicationRecord,
  ModerationDashboardOverview,
  ModerationKycOverview,
  ToxicKeywordRuleItem,
} from '@shared/types/marketplace';
import { useCommunitySocket } from '@shared/hooks/useCommunitySocket';
import { ActionButton } from '@shared/components/ui/FairwayControls';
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
  const [activeTab, setActiveTab] = useState<ModTabId>('PENDING_POSTS');

  useEffect(() => {
    if (!controlledAdminTab) return;
    const mapped = ADMIN_TO_MOD_TAB[controlledAdminTab];
    if (mapped) setActiveTab(mapped);
  }, [controlledAdminTab]);
  const [overview, setOverview] = useState<ModerationDashboardOverview | null>(null);
  const [kycOverview, setKycOverview] = useState<ModerationKycOverview | null>(null);
  const [keywords, setKeywords] = useState<ToxicKeywordRuleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [noteById, setNoteById] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  // Add Keyword Form
  const [newPattern, setNewPattern] = useState('');
  const [newCategory, setNewCategory] = useState('PROFANITY');
  const [newSeverity, setNewSeverity] = useState('BLOCK_IMMEDIATE');
  const [savingRule, setSavingRule] = useState(false);

  const flashToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  };

  const loadData = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError(null);
    try {
      const [ov, rules, kyc] = await Promise.all([
        marketplaceApi.getModerationOverview(signal),
        marketplaceApi.listToxicKeywordRules(signal),
        marketplaceApi.getModerationKycOverview(signal).catch(() => null),
      ]);
      if (!signal?.aborted) {
        setOverview(ov);
        setKeywords(rules);
        if (kyc) setKycOverview(kyc);
      }
    } catch (err) {
      if (!signal?.aborted) {
        setError(describeSystemError(err, 'Không thể tải hàng đợi kiểm duyệt & xác thực KYC.').message);
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const c = new AbortController();
    void loadData(c.signal);
    return () => c.abort();
  }, [loadData]);

  useCommunitySocket({
    token: session.accessToken,
    enabled: true,
    onModQueueUpdated: () => {
      void loadData();
    },
  });

  const handlePostDecision = async (postId: string, action: 'APPROVE' | 'REJECT' | 'HIDE') => {
    setBusyId(postId);
    try {
      await marketplaceApi.decideModerationPost(postId, action, noteById[postId]);
      flashToast(
        action === 'APPROVE'
          ? 'Đã duyệt bài viết lên Bảng tin Cộng đồng (Realtime).'
          : 'Đã từ chối / ẩn bài viết và gửi thông báo cho tác giả.'
      );
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, 'Thao tác thất bại.').message);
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
          ? '✓ Đã xác thực KYC Ngân hàng! Tài khoản đã kích hoạt cho khách chuyển khoản trực tiếp.'
          : 'Đã từ chối hồ sơ Ngân hàng và thông báo chủ sân bổ sung thông tin.'
      );
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, 'Không thể xử lý xác thực ngân hàng.').message);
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
          ? '✓ Đã xác thực CCCD cá nhân thành công!'
          : 'Đã từ chối hồ sơ xác thực CCCD cá nhân.'
      );
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, 'Không thể xử lý hồ sơ CCCD.').message);
    } finally {
      setBusyId(null);
    }
  };

  const handleCommentDecision = async (commentId: string, action: 'APPROVE' | 'REJECT') => {
    setBusyId(commentId);
    try {
      await marketplaceApi.decideModerationComment(commentId, action, noteById[commentId]);
      flashToast(action === 'APPROVE' ? 'Đã mở lại bình luận.' : 'Đã xóa bình luận khỏi luồng thảo luận.');
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, 'Thao tác thất bại.').message);
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveReport = async (reportId: string, action: 'ACTION' | 'DISMISS') => {
    setBusyId(reportId);
    try {
      await marketplaceApi.resolveModerationReport(reportId, action, noteById[reportId]);
      flashToast(action === 'ACTION' ? 'Đã ẩn nội dung vi phạm theo báo cáo.' : 'Đã bác bỏ báo cáo.');
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, 'Không thể xử lý báo cáo.').message);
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
        'Vi phạm quy tắc ứng xử chống toxic trên Cộng đồng ArenaPulse.'
      );
      flashToast(`Đã khóa quyền đăng/bình luận của ${authorName} trong ${hours} giờ.`);
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, 'Không thể khóa tài khoản.').message);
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
      flashToast('Đã cập nhật quy tắc lọc Anti-Toxic realtime.');
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, 'Không thể lưu từ khóa.').message);
    } finally {
      setSavingRule(false);
    }
  };

  const handleDeleteRule = async (ruleId: string) => {
    try {
      await marketplaceApi.deleteToxicKeywordRule(ruleId);
      flashToast('Đã xóa quy tắc từ khóa.');
      await loadData();
    } catch (err) {
      flashToast(describeSystemError(err, 'Không thể xóa quy tắc.').message);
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
                    Cổng Cộng Đồng &amp; Xác Thực KYC • PLATFORM MODERATOR
                  </span>
                  <span className="rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-medium text-violet-100">
                    ✓ Duyệt Cộng đồng · Xác thực Cá nhân CCCD · Xác thực Bank Chủ sân
                  </span>
                  <span className="rounded-full border border-white/15 bg-black/25 px-3 py-1 text-[11px] text-white/80">
                    @{session.username}
                  </span>
                </div>
                <h1 className="text-2xl sm:text-[32px] font-bold tracking-tight text-white">
                  Trung Tâm Quản Lý Cộng Đồng &amp; Xác Thực Cá Nhân / Ngân Hàng
                </h1>
                <p className="max-w-2xl text-xs sm:text-sm text-violet-100/85">
                  Kiểm duyệt bài đăng chống toxic, thẩm định CCCD cá nhân, và xác thực chính xác Tài khoản Ngân hàng của Chủ sân trước khi người chơi chuyển khoản trực tiếp.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <ActionButton variant="glass" size="sm" onClick={() => void loadData()}>
                  <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                  Làm mới hàng đợi
                </ActionButton>
                {onLogout && (
                  <button
                    type="button"
                    onClick={onLogout}
                    className="rounded-full border border-white/25 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/20"
                  >
                    Đăng xuất
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {toast && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900">
            {toast}
          </div>
        )}
        {error && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}</div>
        )}

        {/* KPI Grid */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-6">
          {[
            { label: 'Bài chờ duyệt', val: overview?.pendingPostCount ?? 0, tone: 'text-amber-700 bg-amber-50' },
            { label: 'Bank chờ KYC', val: pendingBankCount, tone: 'text-emerald-700 bg-emerald-50' },
            { label: 'CCCD & Đối tác chờ', val: pendingIdentityCount, tone: 'text-sky-700 bg-sky-50' },
            { label: 'Bình luận tạm giữ', val: overview?.heldCommentCount ?? 0, tone: 'text-rose-700 bg-rose-50' },
            { label: 'Báo cáo mở', val: overview?.openReportCount ?? 0, tone: 'text-violet-700 bg-violet-50' },
            { label: 'Luật Anti-Toxic', val: overview?.activeKeywordCount ?? keywords.length, tone: 'text-slate-700 bg-slate-100' },
          ].map((k) => (
            <div key={k.label} className="rounded-2xl border border-neutral-200/90 bg-white p-4 shadow-2xs">
              <div className="text-[11px] font-semibold text-neutral-500">{k.label}</div>
              <div className={`mt-1.5 inline-block rounded-xl px-2.5 py-0.5 text-2xl font-extrabold tabular-nums ${k.tone}`}>
                {k.val}
              </div>
            </div>
          ))}
        </div>

        {/* Navigation Pills */}
        <div className="flex flex-wrap gap-2">
          {(
            [
              { id: 'PENDING_POSTS', label: `Bài cộng đồng (${overview?.pendingPostCount ?? 0})` },
              { id: 'BANK_KYC', label: `Xác thực Bank Chủ sân (${pendingBankCount})` },
              { id: 'IDENTITY_KYC', label: `Xác thực Cá nhân & Đối tác (${pendingIdentityCount})` },
              { id: 'FLAGGED_COMMENTS', label: `Bình luận nghi ngại (${overview?.heldCommentCount ?? 0})` },
              { id: 'OPEN_REPORTS', label: `Báo cáo vi phạm (${overview?.openReportCount ?? 0})` },
              { id: 'KEYWORDS', label: `Từ khóa Anti-Toxic (${keywords.length})` },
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
                {(overview?.pendingPosts ?? []).length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-10 text-center text-xs text-neutral-500">
                    ✓ Không còn bài viết cộng đồng nào đang chờ duyệt!
                  </div>
                ) : (
                  overview!.pendingPosts.map((post, idx) => (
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
                            Risk Score: {post.riskScore}
                          </span>
                        </div>
                        <span className="text-[11px] text-neutral-400">
                          {new Date(post.createdAt).toLocaleString('vi-VN')}
                        </span>
                      </div>
                      {post.riskFlags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {post.riskFlags.map((flag) => (
                            <span
                              key={flag}
                              className="rounded-full bg-rose-50 border border-rose-200 px-2.5 py-0.5 text-[10.5px] font-semibold text-rose-700"
                            >
                              Cờ cảnh báo: {flag}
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
                          placeholder="Ghi chú kiểm duyệt gửi tác giả..."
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
                            Duyệt lên Bảng tin
                          </ActionButton>
                          <ActionButton
                            variant="outline"
                            size="sm"
                            disabled={busyId === post.id}
                            onClick={() => void handlePostDecision(post.id, 'REJECT')}
                          >
                            <EyeOff className="mr-1 h-3.5 w-3.5" />
                            Từ chối
                          </ActionButton>
                          <button
                            type="button"
                            disabled={busyId === post.authorId}
                            onClick={() => void handleMuteUser(post.authorId, post.authorName, 24)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            <VolumeX className="h-3.5 w-3.5" />
                            Khóa mõm 24h
                          </button>
                        </div>
                      </div>
                    </motion.div>
                  ))
                )}
              </div>
            )}

            {/* Tab: Lessor Bank KYC Verification */}
            {activeTab === 'BANK_KYC' && (
              <div className="space-y-3">
                {(kycOverview?.bankKycRequests ?? []).length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-10 text-center text-xs text-neutral-500">
                    ✓ Không có hồ sơ ngân hàng nào cần xác thực.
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
                            Khớp KYC: {req.holderMatchScore}/100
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
                          Gửi bởi {req.submittedByName} · {new Date(req.createdAt).toLocaleString('vi-VN')}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 gap-3 rounded-2xl bg-[#F8FAF9] p-4 text-xs sm:grid-cols-4 border border-neutral-200/70">
                        <div>
                          <div className="text-neutral-500">Ngân hàng</div>
                          <div className="font-bold text-[#0F172A]">
                            {req.bankName} ({req.bankCode})
                          </div>
                        </div>
                        <div>
                          <div className="text-neutral-500">Số Tài khoản</div>
                          <div className="font-mono font-bold text-[#16422C]">{req.bankAccountNumber}</div>
                        </div>
                        <div>
                          <div className="text-neutral-500">Chủ Tài khoản</div>
                          <div className="font-bold text-[#0F172A]">{req.bankAccountHolder}</div>
                        </div>
                        <div>
                          <div className="text-neutral-500">CCCD Đại diện &amp; MST</div>
                          <div className="font-semibold text-[#0F172A]">
                            {req.maskedRepresentativeCccd} ({req.representativeName}) · MST {req.taxCode || '—'}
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

                      {req.proofNote && <p className="text-xs text-neutral-600">Chứng từ / Ghi chú: {req.proofNote}</p>}

                      {req.status === 'PENDING_KYC_VERIFY' && (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-2 border-t border-neutral-100 pt-3">
                          <input
                            type="text"
                            value={noteById[req.id] ?? ''}
                            onChange={(e) => setNoteById((prev) => ({ ...prev, [req.id]: e.target.value }))}
                            placeholder="Ghi chú thẩm định ngân hàng (CCCD/MST khớp)..."
                            className="flex-1 rounded-xl border border-neutral-300 px-3 py-1.5 text-xs"
                          />
                          <ActionButton
                            variant="forest"
                            size="sm"
                            disabled={busyId === req.id}
                            onClick={() => void handleBankKycDecision(req.id, 'APPROVE')}
                          >
                            <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                            Xác thực &amp; Mở nhận tiền User
                          </ActionButton>
                          <ActionButton
                            variant="outline"
                            size="sm"
                            disabled={busyId === req.id}
                            onClick={() => void handleBankKycDecision(req.id, 'REJECT')}
                          >
                            Từ chối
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
                    Xác thực Danh tính Cá nhân CCCD ({kycOverview?.identityKycSubmissions.length ?? 0})
                  </div>
                  {(kycOverview?.identityKycSubmissions ?? []).length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-8 text-center text-xs text-neutral-500">
                      Chưa có yêu cầu xác thực CCCD cá nhân nào.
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
                          <span className="text-neutral-400">{new Date(sub.createdAt).toLocaleString('vi-VN')}</span>
                        </div>

                        <div className="grid grid-cols-1 gap-2 rounded-2xl bg-[#F8FAFC] p-3.5 text-xs sm:grid-cols-4 border border-neutral-200/70">
                          <div>
                            <span className="text-neutral-500">Số CCCD:</span>{' '}
                            <strong className="font-mono">{sub.maskedCccdNumber}</strong>
                          </div>
                          <div>
                            <span className="text-neutral-500">Ngày sinh:</span>{' '}
                            <strong>{sub.dateOfBirth || '—'}</strong>
                          </div>
                          <div>
                            <span className="text-neutral-500">Giới tính:</span> <strong>{sub.gender || '—'}</strong>
                          </div>
                          <div>
                            <span className="text-neutral-500">Địa chỉ:</span>{' '}
                            <strong>{sub.permanentAddress || '—'}</strong>
                          </div>
                        </div>

                        {sub.riskFlags.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {sub.riskFlags.map((flag) => (
                              <span
                                key={flag}
                                className="rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-700"
                              >
                                {flag}
                              </span>
                            ))}
                          </div>
                        )}

                        {sub.status === 'PENDING_KYC_VERIFY' && (
                          <div className="flex flex-col sm:flex-row sm:items-center gap-2 border-t border-neutral-100 pt-3">
                            <input
                              type="text"
                              value={noteById[sub.id] ?? ''}
                              onChange={(e) => setNoteById((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                              placeholder="Ghi chú xác thực CCCD..."
                              className="flex-1 rounded-xl border border-neutral-300 px-3 py-1.5 text-xs"
                            />
                            <ActionButton
                              variant="forest"
                              size="sm"
                              disabled={busyId === sub.id}
                              onClick={() => void handleIdentityKycDecision(sub.id, 'VERIFIED')}
                            >
                              Xác thực CCCD
                            </ActionButton>
                            <ActionButton
                              variant="outline"
                              size="sm"
                              disabled={busyId === sub.id}
                              onClick={() => void handleIdentityKycDecision(sub.id, 'REJECTED')}
                            >
                              Từ chối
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
                    Hồ sơ Đối tác Cho thuê Mới (KYC Pháp nhân &amp; Cơ sở: {kycQueue.length})
                  </div>
                  {kycQueue.length === 0 ? (
                    <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-8 text-center text-xs text-neutral-500">
                      Không có hồ sơ đối tác cho thuê mới nào.
                    </div>
                  ) : (
                    kycQueue.map((app) => (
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
                              MST {app.taxCode} · {app.bankCode} {app.maskedBankAccountNumber}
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
                          <span className="font-semibold text-neutral-500">Risk Score: {app.riskScore}</span>
                        </div>
                        <p className="text-neutral-600">
                          Đại diện: {app.representativeFullName} ({app.maskedCccdNumber}) · Chủ TK: {app.bankAccountHolder}
                        </p>
                        {app.status === 'PENDING_REVIEW' && onReviewPartnerApplication && (
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-neutral-100">
                            <input
                              type="text"
                              value={noteById[app.id] ?? ''}
                              onChange={(e) => setNoteById((prev) => ({ ...prev, [app.id]: e.target.value }))}
                              placeholder="Ghi chú duyệt hồ sơ KYC đối tác..."
                              className="flex-1 rounded-xl border border-neutral-300 px-3 py-1.5 text-xs"
                            />
                            <ActionButton
                              variant="forest"
                              size="sm"
                              disabled={reviewingId === app.id}
                              onClick={() => onReviewPartnerApplication(app.id, 'APPROVED', noteById[app.id])}
                            >
                              Phê duyệt &amp; Cấp Tenant
                            </ActionButton>
                            <ActionButton
                              variant="outline"
                              size="sm"
                              disabled={reviewingId === app.id}
                              onClick={() => onReviewPartnerApplication(app.id, 'REJECTED', noteById[app.id])}
                            >
                              Từ chối
                            </ActionButton>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Tab: Flagged Comments */}
            {activeTab === 'FLAGGED_COMMENTS' && (
              <div className="space-y-3">
                {(overview?.flaggedComments ?? []).length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-10 text-center text-xs text-neutral-500">
                    ✓ Không có bình luận nghi ngại hay bị tự ẩn.
                  </div>
                ) : (
                  overview!.flaggedComments.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-3xl border border-neutral-200/90 bg-white p-5 shadow-2xs space-y-2.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <MessageSquareWarning className="h-4 w-4 text-rose-600" />
                          <strong className="text-[#0F172A]">{c.authorName}</strong>
                          <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-800">
                            {c.status} · Risk {c.riskScore} · {c.reportCount} báo cáo
                          </span>
                        </div>
                        <span className="text-neutral-400">{new Date(c.createdAt).toLocaleString('vi-VN')}</span>
                      </div>
                      <p className="rounded-2xl bg-neutral-50 p-3 text-xs text-neutral-800">{c.body}</p>
                      <div className="flex flex-wrap justify-end gap-2">
                        <ActionButton
                          variant="forest"
                          size="sm"
                          disabled={busyId === c.id}
                          onClick={() => void handleCommentDecision(c.id, 'APPROVE')}
                        >
                          Duyệt hiển thị lại
                        </ActionButton>
                        <ActionButton
                          variant="outline"
                          size="sm"
                          disabled={busyId === c.id}
                          onClick={() => void handleCommentDecision(c.id, 'REJECT')}
                        >
                          Xóa vĩnh viễn
                        </ActionButton>
                        <button
                          type="button"
                          onClick={() => void handleMuteUser(c.authorId, c.authorName, 24)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700"
                        >
                          <VolumeX className="h-3.5 w-3.5" />
                          Khóa mõm 24h
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* Tab: Open Reports */}
            {activeTab === 'OPEN_REPORTS' && (
              <div className="space-y-3">
                {(overview?.openReports ?? []).length === 0 ? (
                  <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-10 text-center text-xs text-neutral-500">
                    ✓ Không có báo cáo vi phạm nào đang mở.
                  </div>
                ) : (
                  overview!.openReports.map((rep) => (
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
                            Người báo cáo: <strong>{rep.reporterName}</strong> · Tác giả:{' '}
                            <strong>{rep.targetAuthorName || '—'}</strong>
                          </span>
                        </div>
                        <span className="text-neutral-400">{new Date(rep.createdAt).toLocaleString('vi-VN')}</span>
                      </div>
                      {rep.targetExcerpt && (
                        <div className="rounded-2xl bg-neutral-50 px-3.5 py-2.5 text-xs text-neutral-800">
                          "{rep.targetExcerpt}"
                        </div>
                      )}
                      {rep.details && <p className="text-xs text-neutral-600">Chi tiết: {rep.details}</p>}
                      <div className="flex flex-wrap justify-end gap-2">
                        <ActionButton
                          variant="ink"
                          size="sm"
                          disabled={busyId === rep.id}
                          onClick={() => void handleResolveReport(rep.id, 'ACTION')}
                        >
                          <ShieldAlert className="mr-1 h-3.5 w-3.5" />
                          Ẩn nội dung vi phạm
                        </ActionButton>
                        <ActionButton
                          variant="outline"
                          size="sm"
                          disabled={busyId === rep.id}
                          onClick={() => void handleResolveReport(rep.id, 'DISMISS')}
                        >
                          Bác bỏ báo cáo
                        </ActionButton>
                      </div>
                    </div>
                  ))
                )}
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
                    placeholder="Nhập cụm từ cần chặn/cảnh báo..."
                    className="sm:col-span-5 rounded-xl border border-neutral-300 px-3.5 py-2 text-xs"
                  />
                  <select
                    value={newCategory}
                    onChange={(e) => setNewCategory(e.target.value)}
                    className="sm:col-span-3 rounded-xl border border-neutral-300 px-3 py-2 text-xs"
                  >
                    <option value="PROFANITY">Tục tĩu (PROFANITY)</option>
                    <option value="HARASSMENT">Xúc phạm / Toxic</option>
                    <option value="GAMBLING_SCAM">Cá độ / Lừa đảo</option>
                    <option value="SPAM_LINK">Spam Link</option>
                    <option value="HATE_SPEECH">Thù ghét</option>
                  </select>
                  <select
                    value={newSeverity}
                    onChange={(e) => setNewSeverity(e.target.value)}
                    className="sm:col-span-2 rounded-xl border border-neutral-300 px-3 py-2 text-xs"
                  >
                    <option value="BLOCK_IMMEDIATE">Chặn ngay (409)</option>
                    <option value="HOLD_FOR_REVIEW">Giữ chờ duyệt</option>
                  </select>
                  <ActionButton variant="forest" size="sm" type="submit" disabled={savingRule} className="sm:col-span-2">
                    <Plus className="mr-1 h-3.5 w-3.5" />
                    Thêm luật
                  </ActionButton>
                </form>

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
                        onClick={() => void handleDeleteRule(rule.id)}
                        className="cursor-pointer rounded-full p-1.5 text-neutral-400 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
};
