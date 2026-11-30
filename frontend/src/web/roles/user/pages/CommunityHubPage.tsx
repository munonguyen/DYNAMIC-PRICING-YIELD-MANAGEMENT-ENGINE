import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Clock3,
  CornerDownRight,
  Flag,
  ImagePlus,
  MapPin,
  MessageCircle,
  Radio,
  RefreshCw,
  Search,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import {
  FacebookReactionSummary,
  FacebookReactionTrigger,
} from '@web/roles/user/components/FacebookReactionControl';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type {
  AppPageId,
  AuthSession,
  CommunityCommentItem,
  CommunityPostItem,
  CommunityPostType,
  CommunityReactionType,
  PublishedListing,
  SportTypeItem,
  UserCommunitySafety,
} from '@shared/types/marketplace';
import { useCommunitySocket } from '@shared/hooks/useCommunitySocket';
import { ActionButton } from '@shared/components/ui/FairwayControls';
import { EXPO_EASE, ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { describeSystemError } from '@shared/utils/systemMessages';

interface CommunityHubPageProps {
  session: AuthSession | null;
  sports: SportTypeItem[];
  listings: PublishedListing[];
  onNavigate: (page: AppPageId) => void;
  onInspectCourt: (listing: PublishedListing) => void;
}

const POST_TYPE_META: Record<
  CommunityPostType,
  { label: string; badge: string; placeholderTitle: string }
> = {
  FIND_OPPONENT: {
    label: 'Tìm đối giao lưu',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    placeholderTitle: 'VD: Tìm đối bóng đá 7v7 hoặc đánh đôi Pickleball tối nay...',
  },
  FIND_COURT: {
    label: 'Tìm sân trống',
    badge: 'bg-sky-50 text-sky-800 border-sky-200',
    placeholderTitle: 'VD: Cần tìm sân Cầu lông thảm Yonex khu Hai Bà Trưng...',
  },
  RECRUIT_PLAYERS: {
    label: 'Tuyển người ghép kèo',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    placeholderTitle: 'VD: Sân đã đặt sẵn, tuyển thêm 2 bạn trình 3.0 đánh tối nay...',
  },
  EXPERIENCE_SHARE: {
    label: 'Chia sẻ kinh nghiệm',
    badge: 'bg-purple-50 text-purple-800 border-purple-200',
    placeholderTitle: 'VD: Review mặt sân / kinh nghiệm chọn vợt cho người mới...',
  },
};

const SPORT_FALLBACK_OPTIONS = [
  { code: 'ALL', name: 'Tất cả bộ môn' },
  { code: 'PICKLEBALL', name: 'Pickleball' },
  { code: 'BADMINTON', name: 'Cầu lông' },
  { code: 'FOOTBALL', name: 'Bóng đá' },
  { code: 'TENNIS', name: 'Tennis' },
  { code: 'BASKETBALL', name: 'Bóng rổ' },
];

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return 'Vừa xong';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Vừa xong';
  const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60_000));
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  return new Date(ts).toLocaleDateString('vi-VN');
}

export const CommunityHubPage: React.FC<CommunityHubPageProps> = ({
  session,
  sports,
  listings,
  onNavigate,
  onInspectCourt,
}) => {
  const prefersReduced = useReducedMotion();
  const isAuthenticated = Boolean(session?.accessToken);
  const viewerId = session?.userId ?? null;

  // Filters & Feed
  const [sportFilter, setSportFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [posts, setPosts] = useState<CommunityPostItem[]>([]);
  const [queuedNewPosts, setQueuedNewPosts] = useState<CommunityPostItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [safety, setSafety] = useState<UserCommunitySafety | null>(null);
  const [myPosts, setMyPosts] = useState<CommunityPostItem[]>([]);
  const [showMyPostsPanel, setShowMyPostsPanel] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Composer
  const [composerType, setComposerType] = useState<CommunityPostType>('FIND_OPPONENT');
  const [composerSport, setComposerSport] = useState('PICKLEBALL');
  const [composerTitle, setComposerTitle] = useState('');
  const [composerBody, setComposerBody] = useState('');
  const [composerDistrict, setComposerDistrict] = useState('');
  const [composerPlayTime, setComposerPlayTime] = useState('');
  const [composerSkill, setComposerSkill] = useState('');
  const [composerSlotsNeeded, setComposerSlotsNeeded] = useState(2);
  const [composerLinkedGroupId, setComposerLinkedGroupId] = useState('');
  const [composerImageUrl, setComposerImageUrl] = useState('');
  const [composerExpanded, setComposerExpanded] = useState(false);
  const [submittingPost, setSubmittingPost] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);

  // Comments Drawer per Post
  const [openCommentsPostIds, setOpenCommentsPostIds] = useState<string[]>([]);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, CommunityCommentItem[]>>({});
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [replyingToByPost, setReplyingToByPost] = useState<Record<string, CommunityCommentItem | null>>({});
  const [commentErrorByPost, setCommentErrorByPost] = useState<Record<string, string | null>>({});
  const [sendingCommentPostId, setSendingCommentPostId] = useState<string | null>(null);

  // Report Modal
  const [reportTarget, setReportTarget] = useState<{
    type: 'POST' | 'COMMENT';
    id: string;
    preview: string;
  } | null>(null);
  const [reportReason, setReportReason] = useState('TOXIC_HARASSMENT');
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);

  const typingThrottleRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(searchQuery.trim()), 260);
    return () => window.clearTimeout(t);
  }, [searchQuery]);

  const loadFeed = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setFeedError(null);
      try {
        const res = await marketplaceApi.getCommunityFeed(
          { sport: sportFilter, type: typeFilter, q: debouncedQuery, limit: 15 },
          signal
        );
        if (signal?.aborted) return;
        setPosts(res.items);
        setNextCursor(res.nextCursor);
        setSafety(res.viewerSafety ?? null);
        setQueuedNewPosts([]);
      } catch (err) {
        if (!signal?.aborted) {
          setFeedError(describeSystemError(err, 'Không thể tải bảng tin Cộng đồng.').message);
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [sportFilter, typeFilter, debouncedQuery]
  );

  const loadMyPosts = useCallback(async () => {
    if (!isAuthenticated) {
      setMyPosts([]);
      return;
    }
    try {
      const list = await marketplaceApi.listMyCommunityPosts();
      setMyPosts(list);
    } catch {
      // Ignore background fetch failures
    }
  }, [isAuthenticated]);

  useEffect(() => {
    const c = new AbortController();
    void loadFeed(c.signal);
    return () => c.abort();
  }, [loadFeed]);

  useEffect(() => {
    void loadMyPosts();
  }, [loadMyPosts]);

  // Realtime Socket.IO subscription
  const { connected, onlineCount, typingByPost, emitCommentTyping } = useCommunitySocket({
    token: session?.accessToken ?? null,
    enabled: true,
    joinedPostIds: openCommentsPostIds,
    onPostApproved: (approved) => {
      setQueuedNewPosts((prev) => {
        if (prev.some((p) => p.id === approved.id) || posts.some((p) => p.id === approved.id)) {
          return prev;
        }
        return [approved, ...prev];
      });
      if (viewerId && approved.authorId === viewerId) {
        setToast(`Bài viết "${approved.title || approved.sportCode}" của bạn đã được MODERATOR duyệt lên Bảng tin!`);
        void loadMyPosts();
      }
    },
    onPostUpdated: (updated) => {
      setPosts((prev) => prev.map((p) => (p.id === updated.id ? { ...updated, viewerReaction: p.viewerReaction } : p)));
    },
    onPostRemoved: ({ postId, status, note }) => {
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      setQueuedNewPosts((prev) => prev.filter((p) => p.id !== postId));
      if (status === 'REJECTED' || note) {
        void loadMyPosts();
      }
    },
    onCommentCreated: ({ postId, comment, commentCount }) => {
      setPosts((prev) => prev.map((p) => (p.id === postId ? { ...p, commentCount } : p)));
      setCommentsByPost((prev) => {
        const list = prev[postId] ?? [];
        if (list.some((c) => c.id === comment.id)) return prev;
        return { ...prev, [postId]: [...list, comment] };
      });
    },
    onCommentRemoved: ({ postId, commentId }) => {
      setCommentsByPost((prev) => {
        const list = prev[postId] ?? [];
        const next = list.filter((c) => c.id !== commentId);
        return { ...prev, [postId]: next };
      });
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, commentCount: Math.max(0, p.commentCount - 1) } : p))
      );
    },
    onReactionUpdated: ({ postId, likeCount, fireCount, loveCount, hahaCount, wowCount, sadCount, angryCount }) => {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                likeCount,
                fireCount,
                loveCount,
                hahaCount: hahaCount ?? p.hahaCount ?? 0,
                wowCount: wowCount ?? p.wowCount ?? 0,
                sadCount: sadCount ?? p.sadCount ?? 0,
                angryCount: angryCount ?? p.angryCount ?? 0,
              }
            : p
        )
      );
    },
    onSafetyUpdated: (nextSafety) => {
      setSafety(nextSafety);
    },
  });

  const toggleCommentsDrawer = async (postId: string) => {
    const isOpen = openCommentsPostIds.includes(postId);
    if (isOpen) {
      setOpenCommentsPostIds((prev) => prev.filter((id) => id !== postId));
      return;
    }
    setOpenCommentsPostIds((prev) => [...prev, postId]);
    if (!commentsByPost[postId]) {
      try {
        const list = await marketplaceApi.listPostComments(postId);
        setCommentsByPost((prev) => ({ ...prev, [postId]: list }));
      } catch {
        setCommentsByPost((prev) => ({ ...prev, [postId]: [] }));
      }
    }
  };

  const handleRevealQueuedPosts = () => {
    if (queuedNewPosts.length === 0) return;
    setPosts((prev) => {
      const seen = new Set(prev.map((p) => p.id));
      const fresh = queuedNewPosts.filter((p) => !seen.has(p.id));
      return [...fresh, ...prev];
    });
    setQueuedNewPosts([]);
  };

  const handleLoadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await marketplaceApi.getCommunityFeed({
        sport: sportFilter,
        type: typeFilter,
        q: debouncedQuery,
        cursor: nextCursor,
        limit: 15,
      });
      setPosts((prev) => [...prev, ...res.items]);
      setNextCursor(res.nextCursor);
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSubmitPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated) {
      onNavigate('login');
      return;
    }
    setComposerError(null);
    setSubmittingPost(true);
    try {
      const created = await marketplaceApi.createCommunityPost({
        postType: composerType,
        sportCode: composerSport,
        title: composerTitle.trim() || undefined,
        body: composerBody.trim(),
        districtArea: composerDistrict.trim() || undefined,
        playTimeText: composerPlayTime.trim() || undefined,
        skillLevel: composerSkill.trim() || undefined,
        slotsNeeded: composerType === 'EXPERIENCE_SHARE' ? 0 : composerSlotsNeeded,
        slotsFilled: 0,
        linkedGroupId: composerLinkedGroupId || null,
        mediaUrls: composerImageUrl.trim() ? [composerImageUrl.trim()] : [],
      });
      setComposerTitle('');
      setComposerBody('');
      setComposerDistrict('');
      setComposerPlayTime('');
      setComposerSkill('');
      setComposerImageUrl('');
      setComposerExpanded(false);
      setMyPosts((prev) => [created, ...prev]);
      setShowMyPostsPanel(true);
      setToast(
        'Bài viết đã vượt qua bộ lọc Anti-Toxic sơ cấp và được gửi tới Kiểm duyệt viên (MODERATOR) phê duyệt!'
      );
    } catch (err) {
      setComposerError(describeSystemError(err, 'Không thể đăng bài viết.').message);
    } finally {
      setSubmittingPost(false);
    }
  };

  const handleSendComment = async (postId: string) => {
    if (!isAuthenticated) {
      onNavigate('login');
      return;
    }
    const body = (commentDrafts[postId] ?? '').trim();
    if (!body) return;
    setCommentErrorByPost((prev) => ({ ...prev, [postId]: null }));
    setSendingCommentPostId(postId);
    try {
      const replyTarget = replyingToByPost[postId];
      const created = await marketplaceApi.createPostComment(postId, body, replyTarget?.id ?? null);
      setCommentDrafts((prev) => ({ ...prev, [postId]: '' }));
      setReplyingToByPost((prev) => ({ ...prev, [postId]: null }));
      emitCommentTyping(postId, false);

      if (created.status === 'PENDING_MODERATION') {
        setToast('Bình luận chứa từ khóa cần xem xét nên đang chờ Kiểm duyệt viên xác nhận.');
      } else {
        setCommentsByPost((prev) => {
          const list = prev[postId] ?? [];
          if (list.some((c) => c.id === created.id)) return prev;
          return { ...prev, [postId]: [...list, created] };
        });
      }
    } catch (err) {
      setCommentErrorByPost((prev) => ({
        ...prev,
        [postId]: describeSystemError(err, 'Không thể gửi bình luận.').message,
      }));
    } finally {
      setSendingCommentPostId(null);
    }
  };

  const handleReaction = async (postId: string, reaction: CommunityReactionType) => {
    if (!isAuthenticated) {
      onNavigate('login');
      return;
    }
    try {
      const res = await marketplaceApi.togglePostReaction(postId, reaction);
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                likeCount: res.likeCount,
                fireCount: res.fireCount,
                loveCount: res.loveCount,
                hahaCount: res.hahaCount,
                wowCount: res.wowCount,
                sadCount: res.sadCount,
                angryCount: res.angryCount,
                viewerReaction: res.viewerReaction ?? null,
              }
            : p
        )
      );
    } catch (err) {
      setToast(describeSystemError(err, 'Không thể thả cảm xúc.').message);
    }
  };

  const handleUpdateSlots = async (post: CommunityPostItem, nextFilled: number, nextOpen: boolean) => {
    try {
      const updated = await marketplaceApi.updateCommunityMatchStatus(post.id, {
        slotsFilled: nextFilled,
        matchOpen: nextOpen,
      });
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...updated, viewerReaction: p.viewerReaction } : p))
      );
    } catch (err) {
      setToast(describeSystemError(err, 'Không thể cập nhật trạng thái kèo.').message);
    }
  };

  const handleSubmitReport = async () => {
    if (!reportTarget) return;
    setReporting(true);
    try {
      const res = await marketplaceApi.submitContentReport({
        targetType: reportTarget.type,
        targetId: reportTarget.id,
        reasonCode: reportReason,
        details: reportDetails.trim() || undefined,
      });
      setReportTarget(null);
      setReportDetails('');
      setToast(
        res.autoHidden
          ? 'Nội dung đã tự động ẩn do có nhiều báo cáo và chuyển cho MODERATOR xử lý.'
          : 'Đã tiếp nhận báo cáo vi phạm tới đội ngũ Kiểm duyệt viên.'
      );
    } catch (err) {
      setToast(describeSystemError(err, 'Không thể gửi báo cáo.').message);
    } finally {
      setReporting(false);
    }
  };

  const sportChoices = useMemo(() => {
    if (!sports || sports.length === 0) return SPORT_FALLBACK_OPTIONS;
    return [
      { code: 'ALL', name: 'Tất cả bộ môn' },
      ...sports.map((s) => ({ code: s.code, name: s.name })),
    ];
  }, [sports]);

  const listingMap = useMemo(
    () => new Map(listings.map((l) => [l.groupId, l])),
    [listings]
  );

  return (
    <div className="min-h-screen bg-[#F3F6F4] pb-24 pt-20 sm:pt-24">
      <div className="mx-auto max-w-[1380px] px-3.5 sm:px-6 space-y-5">
        {/* Top Hero Banner */}
        <ScrollReveal className="relative overflow-hidden rounded-[28px] border border-[#16422C]/20 bg-gradient-to-br from-[#0B2519] via-[#133D29] to-[#194E35] p-6 sm:p-7 text-white shadow-[0_18px_44px_rgba(12,38,26,0.18)]">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-[#16422C]">
                  <Users className="h-3.5 w-3.5" />
                  Cộng Đồng Tìm Đối &amp; Ghép Sân ArenaPulse
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold text-emerald-100">
                  <Radio className={`h-3 w-3 ${connected ? 'text-emerald-300 animate-pulse' : 'text-amber-300'}`} />
                  {connected ? `${onlineCount.toLocaleString('vi-VN')} người đang trực tuyến` : 'Đang kết nối realtime...'}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/30 bg-emerald-400/15 px-3 py-1 text-[11px] font-semibold text-[#E7F7D4]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Duyệt 2 Lớp Chống Toxic &amp; Lừa Đảo
                </span>
              </div>
              <h1 className="text-2xl sm:text-[30px] font-bold tracking-tight text-white">
                Tìm Đối Thủ Văn Minh · Chia Kèo Ghép Sân Theo Giờ Thực
              </h1>
              <p className="max-w-2xl text-xs sm:text-sm text-emerald-100/85">
                Đăng nhu cầu tìm sân, tìm đối hoặc tuyển người chơi chung. Mọi bài viết đều được bộ lọc AI/Rule + Kiểm duyệt viên (MODERATOR) thẩm định kỹ càng; bình luận đồng bộ tức thì dưới 50ms qua WebSocket.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/60" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm khu vực, bộ môn, sân..."
                  className="w-56 rounded-full border border-white/25 bg-white/12 py-2 pl-8 pr-4 text-xs text-white placeholder:text-white/60 focus:border-[#E7F7D4] focus:outline-hidden"
                />
              </div>
              <button
                type="button"
                onClick={() => void loadFeed()}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Làm mới
              </button>
              {session?.roles?.some((r) => r.roleCode !== 'USER') && (
                <button
                  type="button"
                  onClick={() => onNavigate('governance')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3.5 py-2 text-xs font-bold text-[#16422C] hover:bg-white"
                >
                  Cổng Nội bộ →
                </button>
              )}
            </div>
          </div>
        </ScrollReveal>

        {toast && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 shadow-xs">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast(null)} className="text-emerald-700 hover:underline">
              Đóng
            </button>
          </div>
        )}

        {/* 3-Column Facebook Layout */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* LEFT SIDEBAR: Filters & My Post Moderation Status */}
          <aside className="space-y-4 lg:sticky lg:top-24 lg:col-span-3">
            <div className="rounded-[24px] border border-neutral-200/90 bg-white p-4 shadow-2xs space-y-4">
              <div>
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500">
                  Mục tiêu bài viết
                </div>
                <div className="space-y-1">
                  {[
                    { id: 'ALL', label: 'Tất cả Bảng tin' },
                    { id: 'FIND_OPPONENT', label: 'Tìm đối giao lưu' },
                    { id: 'RECRUIT_PLAYERS', label: 'Tuyển người ghép kèo' },
                    { id: 'FIND_COURT', label: 'Cần tìm sân trống' },
                    { id: 'EXPERIENCE_SHARE', label: 'Chia sẻ kinh nghiệm' },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTypeFilter(item.id)}
                      className={`w-full cursor-pointer rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${
                        typeFilter === item.id
                          ? 'bg-[#16422C] text-white shadow-2xs'
                          : 'text-neutral-700 hover:bg-[#F3F7F4]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-neutral-100 pt-3">
                <div className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500">
                  Lọc theo Bộ môn
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {sportChoices.map((s) => (
                    <button
                      key={s.code}
                      type="button"
                      onClick={() => setSportFilter(s.code)}
                      className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                        sportFilter === s.code
                          ? 'border-[#16422C] bg-[#E7F7D4] text-[#16422C]'
                          : 'border-neutral-200 bg-white text-neutral-600 hover:border-[#16422C]/40'
                      }`}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {isAuthenticated && (
              <div className="rounded-[24px] border border-neutral-200/90 bg-white p-4 shadow-2xs space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#0F172A]">Bài viết của tôi ({myPosts.length})</span>
                  <button
                    type="button"
                    onClick={() => setShowMyPostsPanel((v) => !v)}
                    className="cursor-pointer text-[11px] font-semibold text-[#16422C] hover:underline"
                  >
                    {showMyPostsPanel ? 'Thu gọn' : 'Xem trạng thái'}
                  </button>
                </div>
                {showMyPostsPanel && (
                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {myPosts.length === 0 ? (
                      <p className="text-[11px] text-neutral-500">Bạn chưa gửi bài viết nào.</p>
                    ) : (
                      myPosts.map((mp) => (
                        <div
                          key={mp.id}
                          className="rounded-xl border border-neutral-200/80 bg-[#F8FAF9] p-2.5 text-[11px] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-bold text-[#0F172A] truncate">
                              {mp.title || mp.body.slice(0, 32)}
                            </span>
                            <span
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                                mp.status === 'APPROVED'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : mp.status === 'PENDING_MODERATION'
                                    ? 'bg-amber-100 text-amber-800'
                                    : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {mp.status === 'APPROVED'
                                ? 'Đã lên feed'
                                : mp.status === 'PENDING_MODERATION'
                                  ? 'Chờ duyệt'
                                  : 'Từ chối/Ẩn'}
                            </span>
                          </div>
                          {mp.moderationNote && (
                            <p className="text-[10.5px] text-neutral-600">Ghi chú Mod: {mp.moderationNote}</p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </aside>

          {/* CENTER FEED */}
          <main className="space-y-5 lg:col-span-6">
            {/* Mute Warning Banner if muted */}
            {safety?.muted && (
              <div className="rounded-[22px] border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 space-y-1">
                <div className="flex items-center gap-2 font-bold">
                  <ShieldAlert className="h-4 w-4 text-rose-600" />
                  Tài khoản đang bị tạm hạn chế đăng bài / bình luận đến{' '}
                  {safety.mutedUntil ? new Date(safety.mutedUntil).toLocaleString('vi-VN') : ''}
                </div>
                {safety.muteReason && <p>Lý do: {safety.muteReason}</p>}
              </div>
            )}

            {/* Facebook-style Post Composer */}
            {!safety?.muted && (
              <div className="rounded-[24px] border border-neutral-200/90 bg-white p-4 sm:p-5 shadow-2xs space-y-3">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#16422C] text-xs font-bold text-[#E7F7D4]">
                    {(session?.fullName || session?.username || 'AP').slice(0, 2).toUpperCase()}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!isAuthenticated) {
                        onNavigate('login');
                        return;
                      }
                      setComposerExpanded(true);
                    }}
                    className="flex-1 cursor-pointer rounded-full border border-neutral-200 bg-[#F5F7F6] px-4 py-2.5 text-left text-xs sm:text-sm text-neutral-500 transition hover:bg-[#EDF3EF]"
                  >
                    {isAuthenticated
                      ? `${session?.fullName || session?.username}, bạn muốn tìm đối hay ghép sân hôm nay?`
                      : 'Đăng nhập để đăng bài tìm đối, ghép sân & bình luận realtime...'}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 border-t border-neutral-100 pt-3">
                  {(Object.keys(POST_TYPE_META) as CommunityPostType[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        if (!isAuthenticated) {
                          onNavigate('login');
                          return;
                        }
                        setComposerType(t);
                        setComposerExpanded(true);
                      }}
                      className={`cursor-pointer rounded-xl px-2.5 py-2 text-[11px] font-semibold transition ${
                        composerExpanded && composerType === t
                          ? 'bg-[#16422C] text-white'
                          : 'bg-[#F8FAF9] text-neutral-700 hover:bg-[#EDF3EF]'
                      }`}
                    >
                      {POST_TYPE_META[t].label}
                    </button>
                  ))}
                </div>

                <AnimatePresence>
                  {composerExpanded && (
                    <motion.form
                      onSubmit={handleSubmitPost}
                      initial={prefersReduced ? false : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden border-t border-neutral-100 pt-4 space-y-3"
                    >
                      {composerError && (
                        <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-semibold text-rose-800">
                          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                          <span>{composerError}</span>
                        </div>
                      )}

                      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                        <select
                          value={composerSport}
                          onChange={(e) => setComposerSport(e.target.value)}
                          className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs font-semibold text-[#0F172A]"
                        >
                          {sportChoices
                            .filter((s) => s.code !== 'ALL')
                            .map((s) => (
                              <option key={s.code} value={s.code}>
                                Bộ môn: {s.name}
                              </option>
                            ))}
                        </select>

                        {composerType !== 'EXPERIENCE_SHARE' && (
                          <div className="flex items-center justify-between rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs">
                            <span className="font-medium text-neutral-600">Số người / slot cần tìm:</span>
                            <input
                              type="number"
                              min={0}
                              max={30}
                              value={composerSlotsNeeded}
                              onChange={(e) => setComposerSlotsNeeded(Math.max(0, Number(e.target.value)))}
                              className="w-16 rounded-lg border border-neutral-200 px-2 py-1 text-center font-bold"
                            />
                          </div>
                        )}
                      </div>

                      <input
                        type="text"
                        value={composerTitle}
                        onChange={(e) => setComposerTitle(e.target.value)}
                        placeholder={POST_TYPE_META[composerType].placeholderTitle}
                        className="w-full rounded-xl border border-neutral-300 px-3.5 py-2 text-xs font-semibold text-[#0F172A]"
                      />

                      <textarea
                        rows={3}
                        required
                        minLength={10}
                        value={composerBody}
                        onChange={(e) => setComposerBody(e.target.value)}
                        placeholder="Mô tả chi tiết trình độ, khung giờ, hình thức chia tiền sân hoặc lưu ý giao lưu..."
                        className="w-full rounded-2xl border border-neutral-300 px-3.5 py-2.5 text-xs leading-relaxed text-[#0F172A]"
                      />

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          value={composerDistrict}
                          onChange={(e) => setComposerDistrict(e.target.value)}
                          placeholder="Khu vực (VD: Quận 7 / Cầu Giấy)"
                          className="rounded-xl border border-neutral-300 px-3 py-2 text-xs"
                        />
                        <input
                          type="text"
                          value={composerPlayTime}
                          onChange={(e) => setComposerPlayTime(e.target.value)}
                          placeholder="Giờ chơi (VD: Tối nay 19:30)"
                          className="rounded-xl border border-neutral-300 px-3 py-2 text-xs"
                        />
                        <input
                          type="text"
                          value={composerSkill}
                          onChange={(e) => setComposerSkill(e.target.value)}
                          placeholder="Trình độ (VD: DUPR 3.0)"
                          className="rounded-xl border border-neutral-300 px-3 py-2 text-xs"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <select
                          value={composerLinkedGroupId}
                          onChange={(e) => setComposerLinkedGroupId(e.target.value)}
                          className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs"
                        >
                          <option value="">Đính kèm cụm sân trên ArenaPulse (tùy chọn)</option>
                          {listings
                            .filter((l) => l.published !== false)
                            .map((l) => (
                              <option key={l.groupId} value={l.groupId}>
                                {l.groupName} — {l.venueName}
                              </option>
                            ))}
                        </select>

                        <div className="flex items-center gap-2 rounded-xl border border-neutral-300 px-3 py-1.5">
                          <ImagePlus className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                          <input
                            type="url"
                            value={composerImageUrl}
                            onChange={(e) => setComposerImageUrl(e.target.value)}
                            placeholder="Link ảnh sân (/images/... hoặc https://)"
                            className="w-full text-xs focus:outline-hidden"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F4F8F4] px-3.5 py-2 text-[11px] text-[#16422C]">
                        <span>
                          ✓ Hệ thống sẽ quét từ khóa toxic tự động &amp; gửi Kiểm duyệt viên (MODERATOR) duyệt trước khi công khai.
                        </span>
                        <div className="flex gap-2">
                          <ActionButton
                            variant="outline"
                            size="sm"
                            type="button"
                            onClick={() => setComposerExpanded(false)}
                          >
                            Hủy
                          </ActionButton>
                          <ActionButton variant="forest" size="sm" type="submit" disabled={submittingPost}>
                            {submittingPost ? 'Đang gửi duyệt...' : 'Gửi bài duyệt'}
                          </ActionButton>
                        </div>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>
              </div>
            )}

            {/* Realtime New Approved Posts Pill */}
            <AnimatePresence>
              {queuedNewPosts.length > 0 && (
                <motion.div
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -10 }}
                  className="sticky top-20 z-20 flex justify-center"
                >
                  <button
                    type="button"
                    onClick={handleRevealQueuedPosts}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#16422C] px-4 py-2 text-xs font-bold text-[#E7F7D4] shadow-lg transition hover:bg-[#0F172A]"
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Có {queuedNewPosts.length} bài viết mới đã được duyệt · Nhấn để xem
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Posts Feed */}
            {feedError && (
              <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                {feedError}
              </div>
            )}

            {loading ? (
              <div className="space-y-4">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="h-52 animate-pulse rounded-[24px] bg-white border border-neutral-200/80" />
                ))}
              </div>
            ) : posts.length === 0 ? (
              <div className="rounded-[24px] border border-dashed border-neutral-300 bg-white p-10 text-center text-xs text-neutral-500">
                Chưa có bài viết nào khớp bộ lọc. Hãy là người đầu tiên đăng bài tìm đối văn minh!
              </div>
            ) : (
              <div className="space-y-4">
                {posts.map((post, idx) => {
                  const typeMeta = POST_TYPE_META[post.postType] ?? POST_TYPE_META.FIND_OPPONENT;
                  const commentsOpen = openCommentsPostIds.includes(post.id);
                  const comments = commentsByPost[post.id] ?? [];
                  const rootComments = comments.filter((c) => !c.parentCommentId);
                  const repliesMap = new Map<string, CommunityCommentItem[]>();
                  for (const c of comments) {
                    if (c.parentCommentId) {
                      const arr = repliesMap.get(c.parentCommentId) ?? [];
                      arr.push(c);
                      repliesMap.set(c.parentCommentId, arr);
                    }
                  }
                  const linkedListing = post.linkedGroupId ? listingMap.get(post.linkedGroupId) : undefined;
                  const slotsPct =
                    post.slotsNeeded > 0
                      ? Math.min(100, Math.round((post.slotsFilled / post.slotsNeeded) * 100))
                      : 0;
                  const isAuthor = Boolean(viewerId && viewerId === post.authorId);

                  return (
                    <motion.article
                      id={`post-${post.id}`}
                      key={post.id}
                      initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, delay: Math.min(idx * 0.04, 0.2), ease: EXPO_EASE }}
                      className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-2xs space-y-3.5"
                    >
                      {/* Post Header */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#16422C] text-xs font-bold text-[#E7F7D4]">
                            {post.authorName.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold text-[#0F172A]">{post.authorName}</span>
                              {post.authorRole === 'MANAGER' && (
                                <span className="rounded-full bg-[#E7F7D4] px-2 py-0.5 text-[10px] font-bold text-[#16422C]">
                                  Chủ sân xác thực
                                </span>
                              )}
                              {post.authorRole === 'MODERATOR' && (
                                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                                  Kiểm duyệt &amp; KYC
                                </span>
                              )}
                              {post.authorRole === 'ADMIN' && (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                  Ban Quản Trị
                                </span>
                              )}
                              {(post.authorRole === 'STAFF' || post.authorRole === 'ACCOUNTANT') && (
                                <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                                  {post.authorRole === 'STAFF' ? 'Nhân viên sân' : 'Kế toán Sàn'}
                                </span>
                              )}
                              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${typeMeta.badge}`}>
                                {typeMeta.label}
                              </span>
                              <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-bold text-neutral-700">
                                {post.sportCode}
                              </span>
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-neutral-500">
                              <span className="inline-flex items-center gap-1">
                                <Clock3 className="h-3 w-3" />
                                {formatRelativeTime(post.publishedAt ?? post.createdAt)}
                              </span>
                              {post.districtArea && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-3 w-3" />
                                  {post.districtArea}
                                </span>
                              )}
                              {post.playTimeText && (
                                <span className="inline-flex items-center gap-1 text-[#16422C] font-semibold">
                                  <CalendarClock className="h-3 w-3" />
                                  {post.playTimeText}
                                </span>
                              )}
                              {post.skillLevel && (
                                <span className="inline-flex items-center gap-1">
                                  <Trophy className="h-3 w-3 text-amber-500" />
                                  {post.skillLevel}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {isAuthenticated && (
                          <button
                            type="button"
                            onClick={() =>
                              setReportTarget({
                                type: 'POST',
                                id: post.id,
                                preview: post.title || post.body.slice(0, 60),
                              })
                            }
                            title="Báo cáo bài viết vi phạm"
                            className="cursor-pointer rounded-full p-1.5 text-neutral-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Flag className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Title + Body */}
                      <div className="space-y-1.5">
                        {post.title && <h2 className="text-base font-bold text-[#0F172A]">{post.title}</h2>}
                        <p className="whitespace-pre-line text-sm leading-relaxed text-neutral-800">{post.body}</p>
                      </div>

                      {/* Match Slot Progress Card */}
                      {post.slotsNeeded > 0 && (
                        <div className="rounded-2xl border border-neutral-200/80 bg-[#F8FBF8] p-3.5 text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-[#0F172A]">
                              Tiến độ ghép kèo: {post.slotsFilled}/{post.slotsNeeded} vị trí
                            </span>
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                                  post.matchOpen
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-neutral-200 text-neutral-700'
                                }`}
                              >
                                {post.matchOpen ? `Còn tuyển ${Math.max(0, post.slotsNeeded - post.slotsFilled)} slot` : 'Đã đủ đội / Đóng kèo'}
                              </span>
                              {isAuthor && (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleUpdateSlots(
                                        post,
                                        Math.min(post.slotsNeeded, post.slotsFilled + 1),
                                        post.slotsFilled + 1 < post.slotsNeeded
                                      )
                                    }
                                    className="cursor-pointer rounded-full border border-[#16422C]/30 bg-white px-2.5 py-0.5 text-[10.5px] font-bold text-[#16422C] hover:bg-[#E7F7D4]"
                                  >
                                    +1 đã chốt
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleUpdateSlots(post, post.slotsFilled, !post.matchOpen)}
                                    className="cursor-pointer rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-neutral-600"
                                  >
                                    {post.matchOpen ? 'Đóng kèo' : 'Mở lại'}
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                          <div className="h-2 w-full overflow-hidden rounded-full bg-white border border-neutral-200/70">
                            <div
                              className="h-full rounded-full bg-[#16422C] transition-all duration-300"
                              style={{ width: `${slotsPct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {/* Media Gallery */}
                      {post.mediaUrls.length > 0 && (
                        <div className="overflow-hidden rounded-2xl border border-neutral-200/80">
                          <img
                            src={post.mediaUrls[0]}
                            alt={post.title || 'Ảnh cộng đồng thể thao'}
                            loading="lazy"
                            className="max-h-72 w-full object-cover"
                          />
                        </div>
                      )}

                      {/* Linked ArenaPulse Court Chip */}
                      {post.linkedGroupName && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#16422C]/15 bg-[#F4F8F4] px-3.5 py-2.5 text-xs">
                          <div>
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#16422C]">
                              Sân ArenaPulse đính kèm
                            </div>
                            <div className="font-bold text-[#0F172A]">
                              {post.linkedGroupName}
                              {post.linkedGroupVenueName ? ` · ${post.linkedGroupVenueName}` : ''}
                            </div>
                          </div>
                          {linkedListing && (
                            <ActionButton variant="forest" size="sm" onClick={() => onInspectCourt(linkedListing)}>
                              Xem sơ đồ &amp; Đặt sân →
                            </ActionButton>
                          )}
                        </div>
                      )}

                      {/* Reaction & Comment Counts Bar */}
                      <div className="flex items-center justify-between border-t border-neutral-100 pt-2.5 text-xs text-neutral-500">
                        <FacebookReactionSummary post={post} />
                        <button
                          type="button"
                          onClick={() => void toggleCommentsDrawer(post.id)}
                          className="cursor-pointer font-semibold text-neutral-600 hover:text-[#16422C]"
                        >
                          {post.commentCount} bình luận · {commentsOpen ? 'Thu gọn' : 'Mở thảo luận realtime'}
                        </button>
                      </div>

                      {/* Facebook-style Action Bar (Hover "Thích" to open multi-reaction bar) */}
                      <div className="grid grid-cols-3 gap-1.5 border-t border-neutral-100 pt-2">
                        <FacebookReactionTrigger
                          viewerReaction={post.viewerReaction}
                          onReact={(reaction) => void handleReaction(post.id, reaction)}
                        />

                        <button
                          type="button"
                          onClick={() => void toggleCommentsDrawer(post.id)}
                          className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
                            commentsOpen
                              ? 'bg-[#16422C] text-white'
                              : 'text-neutral-600 hover:bg-[#F4F7F5]'
                          }`}
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Bình luận
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const url = `${window.location.origin}/community#post-${post.id}`;
                            if (navigator.clipboard?.writeText) {
                              void navigator.clipboard.writeText(url);
                            }
                            setToast('Đã sao chép liên kết bài viết để chia sẻ!');
                          }}
                          className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-neutral-600 transition hover:bg-[#F4F7F5] hover:text-[#16422C]"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          Chia sẻ
                        </button>
                      </div>

                      {/* Realtime Comments Drawer */}
                      <AnimatePresence>
                        {commentsOpen && (
                          <motion.div
                            initial={prefersReduced ? false : { opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            className="overflow-hidden border-t border-neutral-100 pt-3 space-y-3"
                          >
                            {rootComments.length === 0 ? (
                              <div className="rounded-xl bg-[#F8FAF9] px-3.5 py-3 text-center text-xs text-neutral-500">
                                Chưa có bình luận nào. Hãy bình luận ngay để hẹn kèo trực tiếp!
                              </div>
                            ) : (
                              <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                                {rootComments.map((c) => {
                                  const childReplies = repliesMap.get(c.id) ?? [];
                                  return (
                                    <div key={c.id} className="space-y-1.5">
                                      <div className="rounded-2xl bg-[#F4F7F5] px-3.5 py-2.5 text-xs">
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="flex items-center gap-1.5">
                                            <span className="font-bold text-[#0F172A]">{c.authorName}</span>
                                            <span className="text-[10.5px] text-neutral-400">
                                              {formatRelativeTime(c.createdAt)}
                                            </span>
                                          </div>
                                          <div className="flex items-center gap-2">
                                            {isAuthenticated && (
                                              <>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setReplyingToByPost((prev) => ({ ...prev, [post.id]: c }))
                                                  }
                                                  className="cursor-pointer text-[11px] font-semibold text-[#16422C] hover:underline"
                                                >
                                                  Trả lời
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() =>
                                                    setReportTarget({
                                                      type: 'COMMENT',
                                                      id: c.id,
                                                      preview: c.body.slice(0, 60),
                                                    })
                                                  }
                                                  className="cursor-pointer text-neutral-400 hover:text-rose-600"
                                                >
                                                  <Flag className="h-3 w-3" />
                                                </button>
                                              </>
                                            )}
                                          </div>
                                        </div>
                                        <p className="mt-1 text-neutral-800">{c.body}</p>
                                      </div>

                                      {childReplies.map((rep) => (
                                        <div
                                          key={rep.id}
                                          className="ml-6 flex items-start gap-2 rounded-2xl bg-[#F8FAF9] border border-neutral-200/60 px-3 py-2 text-xs"
                                        >
                                          <CornerDownRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-neutral-400" />
                                          <div className="min-w-0 flex-1">
                                            <div className="flex items-center justify-between gap-2">
                                              <span className="font-bold text-[#0F172A]">{rep.authorName}</span>
                                              <span className="text-[10.5px] text-neutral-400">
                                                {formatRelativeTime(rep.createdAt)}
                                              </span>
                                            </div>
                                            <p className="mt-0.5 text-neutral-700">{rep.body}</p>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  );
                                })}
                              </div>
                            )}

                            {typingByPost[post.id] && (
                              <div className="px-2 text-[11px] font-medium italic text-[#16422C]">
                                ● {typingByPost[post.id]} đang nhập bình luận...
                              </div>
                            )}

                            {commentErrorByPost[post.id] && (
                              <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-800">
                                {commentErrorByPost[post.id]}
                              </div>
                            )}

                            {!safety?.muted && (
                              <div className="space-y-1.5">
                                {replyingToByPost[post.id] && (
                                  <div className="flex items-center justify-between rounded-lg bg-[#E7F7D4]/70 px-3 py-1 text-[11px] text-[#16422C]">
                                    <span>
                                      Đang trả lời <strong>{replyingToByPost[post.id]?.authorName}</strong>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setReplyingToByPost((prev) => ({ ...prev, [post.id]: null }))
                                      }
                                      className="font-bold hover:underline"
                                    >
                                      Hủy
                                    </button>
                                  </div>
                                )}

                                <div className="flex gap-2">
                                  <input
                                    type="text"
                                    value={commentDrafts[post.id] ?? ''}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      setCommentDrafts((prev) => ({ ...prev, [post.id]: val }));
                                      const now = Date.now();
                                      if (now - (typingThrottleRef.current[post.id] ?? 0) > 1500) {
                                        typingThrottleRef.current[post.id] = now;
                                        emitCommentTyping(post.id, val.trim().length > 0);
                                      }
                                    }}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter' && !e.shiftKey) {
                                        e.preventDefault();
                                        void handleSendComment(post.id);
                                      }
                                    }}
                                    placeholder={
                                      isAuthenticated
                                        ? 'Viết bình luận nhận kèo ngay (realtime < 50ms)...'
                                        : 'Đăng nhập để tham gia bình luận...'
                                    }
                                    className="flex-1 rounded-full border border-neutral-300 bg-white px-4 py-2 text-xs focus:border-[#16422C] focus:outline-hidden"
                                  />
                                  <button
                                    type="button"
                                    disabled={sendingCommentPostId === post.id}
                                    onClick={() => void handleSendComment(post.id)}
                                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#16422C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0F172A] disabled:opacity-50"
                                  >
                                    <Send className="h-3.5 w-3.5" />
                                    Gửi
                                  </button>
                                </div>
                              </div>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.article>
                  );
                })}
              </div>
            )}

            {nextCursor && (
              <div className="flex justify-center">
                <ActionButton variant="outline" size="sm" onClick={handleLoadMore} disabled={loadingMore}>
                  {loadingMore ? 'Đang tải thêm...' : 'Tải thêm bài viết cũ hơn'}
                </ActionButton>
              </div>
            )}
          </main>

          {/* RIGHT RAIL: Matchmaking Radar & Safety Charter */}
          <aside className="space-y-4 lg:sticky lg:top-24 lg:col-span-3">
            <div className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#16422C]">
                <CheckCircle2 className="h-4 w-4" />
                Kèo Sáng Giá Đang Mở
              </div>
              <div className="space-y-2.5 text-xs">
                {posts
                  .filter((p) => p.matchOpen && p.slotsNeeded > p.slotsFilled)
                  .slice(0, 4)
                  .map((p) => (
                    <div
                      key={p.id}
                      className="rounded-xl border border-neutral-200/80 bg-[#F8FAF9] p-3 space-y-1"
                    >
                      <div className="font-bold text-[#0F172A] line-clamp-1">
                        {p.title || `${p.sportCode} · ${p.districtArea || 'Hà Nội'}`}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-neutral-600">
                        <span>{p.playTimeText || 'Linh hoạt'}</span>
                        <strong className="text-[#16422C]">
                          Còn {p.slotsNeeded - p.slotsFilled} chỗ
                        </strong>
                      </div>
                    </div>
                  ))}
                {posts.filter((p) => p.matchOpen && p.slotsNeeded > p.slotsFilled).length === 0 && (
                  <p className="text-[11px] text-neutral-500">Các kèo hiện tại đã ghép đủ người.</p>
                )}
              </div>
              <ActionButton variant="outline" size="sm" className="w-full" onClick={() => onNavigate('courts')}>
                Đặt sân trống ngay trên Sàn →
              </ActionButton>
            </div>

            <div className="rounded-[24px] border border-[#16422C]/20 bg-[#F4F8F4] p-5 text-xs space-y-2.5">
              <div className="flex items-center gap-2 font-bold text-[#16422C]">
                <ShieldCheck className="h-4 w-4" />
                Bộ Quy tắc Cộng đồng Không Toxic
              </div>
              <ul className="space-y-1.5 text-[11.5px] leading-relaxed text-neutral-700">
                <li>1. Tôn trọng đối thủ, giữ tinh thần fair-play trên sân và khi trao đổi.</li>
                <li>2. Nghiêm cấm ngôn từ xúc phạm, cá độ, lừa đảo đặt cọc ngoài sàn.</li>
                <li>3. Mọi bài viết đều qua bộ lọc tự động + đội ngũ MODERATOR xét duyệt.</li>
                <li>4. Nội dung nhận ≥ 3 báo cáo sẽ tự động ẩn để bảo vệ cộng đồng.</li>
              </ul>
            </div>
          </aside>
        </div>
      </div>

      {/* Report Modal */}
      <AnimatePresence>
        {reportTarget && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setReportTarget(null)}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs"
          >
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between">
                <h4 className="text-base font-bold text-[#0F172A]">Báo cáo nội dung vi phạm</h4>
                <button type="button" onClick={() => setReportTarget(null)} className="text-neutral-400">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="rounded-xl bg-neutral-100 px-3 py-2 text-xs text-neutral-600">
                "{reportTarget.preview}..."
              </div>
              <select
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-xs"
              >
                <option value="TOXIC_HARASSMENT">Ngôn từ thô tục / Xúc phạm / Toxic</option>
                <option value="SCAM_GAMBLING">Lừa đảo tiền cọc / Cá độ</option>
                <option value="SPAM_ADVERTISING">Spam link / Quảng cáo trái phép</option>
              </select>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder="Mô tả thêm gửi Kiểm duyệt viên (MODERATOR)..."
                className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-xs"
              />
              <div className="flex justify-end gap-2">
                <ActionButton variant="outline" size="sm" onClick={() => setReportTarget(null)}>
                  Hủy
                </ActionButton>
                <ActionButton variant="ink" size="sm" disabled={reporting} onClick={handleSubmitReport}>
                  {reporting ? 'Đang gửi...' : 'Gửi báo cáo'}
                </ActionButton>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

