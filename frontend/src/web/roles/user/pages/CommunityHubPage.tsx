import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
import { useDynamicTranslatedLookup } from '@shared/i18n/dynamicTranslator';

interface CommunityHubPageProps {
  session: AuthSession | null;
  sports: SportTypeItem[];
  listings: PublishedListing[];
  onNavigate: (page: AppPageId) => void;
  onInspectCourt: (listing: PublishedListing) => void;
  onOpenUserProfile?: (userId: string) => void;
}

const POST_TYPE_BADGES: Record<CommunityPostType, string> = {
  FIND_OPPONENT: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  FIND_COURT: 'bg-sky-50 text-sky-800 border-sky-200',
  RECRUIT_PLAYERS: 'bg-amber-50 text-amber-800 border-amber-200',
  EXPERIENCE_SHARE: 'bg-purple-50 text-purple-800 border-purple-200',
};

const SPORT_CODES = ['PICKLEBALL', 'BADMINTON', 'FOOTBALL', 'TENNIS', 'BASKETBALL'] as const;

export const CommunityHubPage: React.FC<CommunityHubPageProps> = ({
  session,
  sports,
  listings,
  onNavigate,
  onInspectCourt,
  onOpenUserProfile,
}) => {
  const { t, i18n } = useTranslation();
  const currentLang = i18n.resolvedLanguage || i18n.language || 'vi';
  const dateLocale = currentLang.toLowerCase().startsWith('en') ? 'en-US' : 'vi-VN';

  const formatRelativeTime = useCallback(
    (iso?: string | null): string => {
      if (!iso) return t('community.time.justNow');
      const ts = Date.parse(iso);
      if (Number.isNaN(ts)) return t('community.time.justNow');
      const diffMin = Math.max(0, Math.round((Date.now() - ts) / 60_000));
      if (diffMin < 1) return t('community.time.justNow');
      if (diffMin < 60) return t('community.time.minsAgo', { n: diffMin });
      const diffHr = Math.round(diffMin / 60);
      if (diffHr < 24) return t('community.time.hoursAgo', { n: diffHr });
      return new Date(ts).toLocaleDateString(dateLocale);
    },
    [t, dateLocale]
  );

  const prefersReduced = useReducedMotion();
  const isAuthenticated = Boolean(session?.accessToken);
  const viewerId = session?.userId ?? null;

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

  const [openCommentsPostIds, setOpenCommentsPostIds] = useState<string[]>([]);
  const [commentsByPost, setCommentsByPost] = useState<Record<string, CommunityCommentItem[]>>({});
  const dynamicCommunityTexts = useMemo(() => {
    const out: Array<string | null | undefined> = [];
    for (const post of posts) {
      out.push(post.title, post.body, post.districtArea);
    }
    for (const list of Object.values(commentsByPost)) {
      for (const item of list) {
        out.push(item.body);
      }
    }
    return out;
  }, [posts, commentsByPost]);
  const dynTr = useDynamicTranslatedLookup(dynamicCommunityTexts);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [replyingToByPost, setReplyingToByPost] = useState<Record<string, CommunityCommentItem | null>>({});
  const [commentErrorByPost, setCommentErrorByPost] = useState<Record<string, string | null>>({});
  const [sendingCommentPostId, setSendingCommentPostId] = useState<string | null>(null);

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
    const timer = window.setTimeout(() => setDebouncedQuery(searchQuery.trim()), 260);
    return () => window.clearTimeout(timer);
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
          setFeedError(describeSystemError(err, t('community.loadFeedError')).message);
        }
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [sportFilter, typeFilter, debouncedQuery, currentLang, t]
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
  }, [isAuthenticated, currentLang]);

  useEffect(() => {
    const c = new AbortController();
    void loadFeed(c.signal);
    return () => c.abort();
  }, [loadFeed]);

  useEffect(() => {
    void loadMyPosts();
  }, [loadMyPosts]);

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
        setToast(t('community.toasts.postApproved', { title: approved.title || approved.sportCode }));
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
      setToast(t('community.toasts.postSubmitted'));
    } catch (err) {
      setComposerError(describeSystemError(err, t('community.toasts.postError')).message);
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
        setToast(t('community.toasts.commentPending'));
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
        [postId]: describeSystemError(err, t('community.toasts.commentError')).message,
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
      setToast(describeSystemError(err, t('community.toasts.reactionError')).message);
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
      setToast(describeSystemError(err, t('community.toasts.slotError')).message);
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
        res.autoHidden ? t('community.toasts.reportAutoHidden') : t('community.toasts.reportReceived')
      );
    } catch (err) {
      setToast(describeSystemError(err, t('community.toasts.reportError')).message);
    } finally {
      setReporting(false);
    }
  };

  const sportChoices = useMemo(() => {
    if (!sports || sports.length === 0) {
      return [
        { code: 'ALL', name: t('community.allSports') },
        ...SPORT_CODES.map((code) => ({ code, name: t(`community.sports.${code}`) })),
      ];
    }
    return [
      { code: 'ALL', name: t('community.allSports') },
      ...sports.map((s) => ({ code: s.code, name: s.name })),
    ];
  }, [sports, t]);

  const listingMap = useMemo(() => new Map(listings.map((l) => [l.groupId, l])), [listings]);

  return (
    <div className="min-h-screen bg-[#F3F6F4] pb-24 pt-18 sm:pt-24">
      <div className="mx-auto max-w-[1380px] px-3.5 sm:px-6 space-y-3 sm:space-y-5">
        <ScrollReveal className="relative overflow-hidden rounded-[22px] sm:rounded-[28px] border border-[#16422C]/20 bg-gradient-to-br from-[#0B2519] via-[#133D29] to-[#194E35] p-3.5 sm:p-7 text-white shadow-[0_18px_44px_rgba(12,38,26,0.18)]">
          <div className="flex flex-col gap-3 sm:gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 space-y-1.5 sm:space-y-2">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#E7F7D4] px-2.5 py-0.5 text-[10.5px] font-bold uppercase tracking-wider text-[#16422C] sm:px-3 sm:py-1 sm:text-[11px]">
                  <Users className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
                  {t('community.heroBadge')}
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[10.5px] font-semibold text-emerald-100 sm:px-3 sm:py-1 sm:text-[11px]">
                  <Radio className={`h-3 w-3 ${connected ? 'text-emerald-300 animate-pulse' : 'text-amber-300'}`} />
                  {connected
                    ? t('community.onlineCount', { count: onlineCount.toLocaleString(dateLocale) as unknown as number })
                    : t('community.connecting')}
                </span>
                <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-emerald-300/30 bg-emerald-400/15 px-3 py-1 text-[11px] font-semibold text-[#E7F7D4]">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {t('community.moderationBadge')}
                </span>
              </div>
              <h1 className="text-[19px] leading-snug sm:text-[30px] font-bold tracking-tight text-white">
                {t('community.heroHeading')}
              </h1>
              <p className="hidden max-w-2xl text-xs sm:block sm:text-sm text-emerald-100/85">
                {t('community.heroDesc')}
              </p>
            </div>

            <div className="flex w-full flex-wrap items-center gap-2 lg:w-auto lg:shrink-0">
              <div className="relative min-w-0 flex-1 basis-[calc(100%-3.25rem)] sm:basis-auto">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/60" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('community.searchPlaceholder')}
                  aria-label={t('community.searchPlaceholder')}
                  className="h-11 w-full min-w-0 rounded-xl border border-white/25 bg-white/12 pl-9 pr-3 text-sm sm:w-56 sm:rounded-full sm:text-xs text-white placeholder:text-white/60 focus:border-[#E7F7D4] focus:outline-hidden"
                />
              </div>
              <button
                type="button"
                onClick={() => void loadFeed()}
                aria-label={t('community.refreshBtn')}
                className="inline-flex h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/25 bg-white/10 px-2 sm:px-3.5 text-xs sm:rounded-full font-semibold text-white hover:bg-white/20"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{t('community.refreshBtn')}</span>
              </button>
              {session?.roles?.some((r) => r.roleCode !== 'USER') && (
                <button
                  type="button"
                  onClick={() => onNavigate('governance')}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#E7F7D4] px-3.5 py-2 text-xs font-bold text-[#16422C] hover:bg-white"
                >
                  {t('community.internalPortalBtn')}
                </button>
              )}
            </div>
          </div>
        </ScrollReveal>

        {toast && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 shadow-xs">
            <span>{toast}</span>
            <button type="button" onClick={() => setToast(null)} className="text-emerald-700 hover:underline">
              {t('community.closeBtn')}
            </button>
          </div>
        )}

        <div className="grid min-w-0 grid-cols-1 items-start gap-4 sm:gap-6 lg:grid-cols-12">
          <aside className="min-w-0 space-y-3 lg:sticky lg:top-24 lg:col-span-3 lg:space-y-4">
            <div className="min-w-0 rounded-[20px] sm:rounded-[24px] border border-neutral-200/90 bg-white p-3 shadow-2xs space-y-2.5 lg:p-4 lg:space-y-4">
              <div>
                <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-neutral-500 sm:mb-2 sm:text-xs">
                  {t('community.filterGoal')}
                </div>
                <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5 lg:block lg:space-y-1 lg:overflow-visible lg:pb-0">
                  {[
                    { id: 'ALL', label: t('community.filterAllFeed') },
                    { id: 'FIND_OPPONENT', label: t('community.postTypes.FIND_OPPONENT.label') },
                    { id: 'RECRUIT_PLAYERS', label: t('community.postTypes.RECRUIT_PLAYERS.label') },
                    { id: 'FIND_COURT', label: t('community.postTypes.FIND_COURT.label') },
                    { id: 'EXPERIENCE_SHARE', label: t('community.postTypes.EXPERIENCE_SHARE.label') },
                  ].map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTypeFilter(item.id)}
                      aria-pressed={typeFilter === item.id}
                      className={`min-h-9 shrink-0 cursor-pointer whitespace-nowrap rounded-full px-3 py-1.5 text-left text-xs font-semibold transition lg:min-h-11 lg:w-full lg:rounded-xl lg:whitespace-normal ${
                        typeFilter === item.id
                          ? 'bg-[#16422C] text-white shadow-2xs'
                          : 'bg-[#F4F7F4] text-neutral-700 hover:bg-[#EAF0EC] lg:bg-transparent lg:hover:bg-[#F3F7F4]'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="border-t border-neutral-100 pt-2.5 sm:pt-3">
                <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-neutral-500 sm:mb-2 sm:text-xs">
                  {t('community.filterSport')}
                </div>
                <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5 lg:flex-wrap lg:overflow-visible lg:pb-0">
                  {sportChoices.map((s) => (
                    <button
                      key={s.code}
                      type="button"
                      onClick={() => setSportFilter(s.code)}
                      aria-pressed={sportFilter === s.code}
                      className={`min-h-9 shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-3 py-1 text-xs lg:min-h-8 lg:text-[11px] font-semibold transition ${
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
                  <span className="text-xs font-bold text-[#0F172A]">
                    {t('community.myPostsTitle', { count: myPosts.length })}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowMyPostsPanel((v) => !v)}
                    className="cursor-pointer text-[11px] font-semibold text-[#16422C] hover:underline"
                  >
                    {showMyPostsPanel ? t('community.collapse') : t('community.viewStatus')}
                  </button>
                </div>
                {showMyPostsPanel && (
                  <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
                    {myPosts.length === 0 ? (
                      <p className="text-[11px] text-neutral-500">{t('community.noMyPosts')}</p>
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
                                ? t('community.statusApproved')
                                : mp.status === 'PENDING_MODERATION'
                                  ? t('community.statusPending')
                                  : t('community.statusRejected')}
                            </span>
                          </div>
                          {mp.moderationNote && (
                            <p className="text-[10.5px] text-neutral-600">
                              {t('community.modNotePrefix', { note: mp.moderationNote })}
                            </p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>
            )}
          </aside>

          <section className="min-w-0 space-y-4 sm:space-y-5 lg:col-span-6">
            {safety?.muted && (
              <div className="rounded-[22px] border border-rose-200 bg-rose-50 p-4 text-xs text-rose-900 space-y-1">
                <div className="flex items-center gap-2 font-bold">
                  <ShieldAlert className="h-4 w-4 text-rose-600" />
                  {t('community.mutedBanner', {
                    time: safety.mutedUntil ? new Date(safety.mutedUntil).toLocaleString(dateLocale) : '',
                  })}
                </div>
                {safety.muteReason && <p>{t('community.mutedReason', { reason: safety.muteReason })}</p>}
              </div>
            )}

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
                    className="min-h-11 min-w-0 flex-1 cursor-pointer rounded-full border border-neutral-200 bg-[#F5F7F6] px-4 py-2.5 text-left text-xs sm:text-sm text-neutral-500 transition hover:bg-[#EDF3EF]"
                  >
                    {isAuthenticated
                      ? t('community.composerPromptAuth', {
                          name: session?.fullName || session?.username,
                        })
                      : t('community.composerPromptGuest')}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 border-t border-neutral-100 pt-3">
                  {(Object.keys(POST_TYPE_BADGES) as CommunityPostType[]).map((pt) => (
                    <button
                      key={pt}
                      type="button"
                      onClick={() => {
                        if (!isAuthenticated) {
                          onNavigate('login');
                          return;
                        }
                        setComposerType(pt);
                        setComposerExpanded(true);
                      }}
                      className={`min-h-11 cursor-pointer rounded-xl px-2.5 py-2 text-xs sm:text-[11px] font-semibold transition ${
                        composerExpanded && composerType === pt
                          ? 'bg-[#16422C] text-white'
                          : 'bg-[#F8FAF9] text-neutral-700 hover:bg-[#EDF3EF]'
                      }`}
                    >
                      {t(`community.postTypes.${pt}.label`)}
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
                                {t('community.composerSportPrefix', { name: s.name })}
                              </option>
                            ))}
                        </select>

                        {composerType !== 'EXPERIENCE_SHARE' && (
                          <div className="flex items-center justify-between rounded-xl border border-neutral-300 bg-white px-3 py-1.5 text-xs">
                            <span className="font-medium text-neutral-600">
                              {t('community.slotsNeededLabel')}
                            </span>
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
                        placeholder={t(`community.postTypes.${composerType}.placeholderTitle`)}
                        className="w-full rounded-xl border border-neutral-300 px-3.5 py-2 text-xs font-semibold text-[#0F172A]"
                      />

                      <textarea
                        rows={3}
                        required
                        minLength={10}
                        value={composerBody}
                        onChange={(e) => setComposerBody(e.target.value)}
                        placeholder={t('community.composerBodyPlaceholder')}
                        className="w-full rounded-2xl border border-neutral-300 px-3.5 py-2.5 text-xs leading-relaxed text-[#0F172A]"
                      />

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <input
                          type="text"
                          value={composerDistrict}
                          onChange={(e) => setComposerDistrict(e.target.value)}
                          placeholder={t('community.districtPlaceholder')}
                          className="rounded-xl border border-neutral-300 px-3 py-2 text-xs"
                        />
                        <input
                          type="text"
                          value={composerPlayTime}
                          onChange={(e) => setComposerPlayTime(e.target.value)}
                          placeholder={t('community.playTimePlaceholder')}
                          className="rounded-xl border border-neutral-300 px-3 py-2 text-xs"
                        />
                        <input
                          type="text"
                          value={composerSkill}
                          onChange={(e) => setComposerSkill(e.target.value)}
                          placeholder={t('community.skillPlaceholder')}
                          className="rounded-xl border border-neutral-300 px-3 py-2 text-xs"
                        />
                      </div>

                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <select
                          value={composerLinkedGroupId}
                          onChange={(e) => setComposerLinkedGroupId(e.target.value)}
                          className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-xs"
                        >
                          <option value="">{t('community.linkedCourtOption')}</option>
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
                            placeholder={t('community.imageUrlPlaceholder')}
                            className="w-full text-xs focus:outline-hidden"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F4F8F4] px-3.5 py-2 text-[11px] text-[#16422C]">
                        <span>{t('community.antiToxicHint')}</span>
                        <div className="flex gap-2">
                          <ActionButton
                            variant="outline"
                            size="sm"
                            type="button"
                            onClick={() => setComposerExpanded(false)}
                          >
                            {t('community.cancelBtn')}
                          </ActionButton>
                          <ActionButton variant="forest" size="sm" type="submit" disabled={submittingPost}>
                            {submittingPost ? t('community.submittingPost') : t('community.submitPost')}
                          </ActionButton>
                        </div>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>
              </div>
            )}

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
                    {t('community.newPostsBanner', { count: queuedNewPosts.length })}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>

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
                {t('community.emptyFeed')}
              </div>
            ) : (
              <div className="space-y-4">
                {posts.map((post, idx) => {
                  const postTypeKey = POST_TYPE_BADGES[post.postType] ? post.postType : 'FIND_OPPONENT';
                  const typeBadge = POST_TYPE_BADGES[postTypeKey];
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
                      className="min-w-0 break-words rounded-[24px] border border-neutral-200/90 bg-white p-4 sm:p-5 shadow-2xs space-y-3.5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <a href={`/profile/${encodeURIComponent(post.authorId)}`}
                            onClick={(event) => { if (onOpenUserProfile && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); onOpenUserProfile(post.authorId); } }}
                            aria-label={post.authorName}
                            className="relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#16422C] text-xs font-bold text-[#E7F7D4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C]">
                            {post.authorName.slice(0, 2).toUpperCase()}
                            {post.authorAvatarUrl && <img key={post.authorAvatarUrl} src={post.authorAvatarUrl} alt="" loading="lazy" className="absolute inset-0 h-full w-full object-cover" onError={(event) => { event.currentTarget.style.display = 'none'; }} />}
                          </a>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <a href={`/profile/${encodeURIComponent(post.authorId)}`}
                                onClick={(event) => { if (onOpenUserProfile && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); onOpenUserProfile(post.authorId); } }}
                                className="text-sm font-bold text-[#0F172A] hover:underline">{post.authorName}</a>
                              {post.authorRole === 'MANAGER' && (
                                <span className="rounded-full bg-[#E7F7D4] px-2 py-0.5 text-[10px] font-bold text-[#16422C]">
                                  {t('community.roleManager')}
                                </span>
                              )}
                              {post.authorRole === 'MODERATOR' && (
                                <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-bold text-violet-800">
                                  {t('community.roleModerator')}
                                </span>
                              )}
                              {post.authorRole === 'ADMIN' && (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                                  {t('community.roleAdmin')}
                                </span>
                              )}
                              {(post.authorRole === 'STAFF' || post.authorRole === 'ACCOUNTANT') && (
                                <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-900">
                                  {post.authorRole === 'STAFF'
                                    ? t('community.roleStaff')
                                    : t('community.roleAccountant')}
                                </span>
                              )}
                              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${typeBadge}`}>
                                {t(`community.postTypes.${postTypeKey}.label`)}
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
                            title={t('community.reportPostTitle')}
                            className="cursor-pointer rounded-full p-1.5 text-neutral-400 hover:bg-rose-50 hover:text-rose-600"
                          >
                            <Flag className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>

                      <div className="space-y-1.5">
                        {post.title && <h2 className="text-base font-bold text-[#0F172A]">{dynTr(post.title)}</h2>}
                        <p className="whitespace-pre-line text-sm leading-relaxed text-neutral-800">{dynTr(post.body)}</p>
                      </div>

                      {post.slotsNeeded > 0 && (
                        <div className="rounded-2xl border border-neutral-200/80 bg-[#F8FBF8] p-3.5 text-xs space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-bold text-[#0F172A]">
                              {t('community.matchProgress', {
                                filled: post.slotsFilled,
                                needed: post.slotsNeeded,
                              })}
                            </span>
                            <div className="flex items-center gap-2">
                              <span
                                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                                  post.matchOpen
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-neutral-200 text-neutral-700'
                                }`}
                              >
                                {post.matchOpen
                                  ? t('community.slotsRemaining', {
                                      count: Math.max(0, post.slotsNeeded - post.slotsFilled),
                                    })
                                  : t('community.matchFull')}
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
                                    {t('community.plusOneSlot')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleUpdateSlots(post, post.slotsFilled, !post.matchOpen)}
                                    className="cursor-pointer rounded-full border border-neutral-200 bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-neutral-600"
                                  >
                                    {post.matchOpen ? t('community.closeMatch') : t('community.reopenMatch')}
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

                      {post.mediaUrls.length > 0 && (
                        <div className="overflow-hidden rounded-2xl border border-neutral-200/80">
                          <img
                            src={post.mediaUrls[0]}
                            alt={post.title || t('community.postPhotoAlt')}
                            loading="lazy"
                            className="max-h-72 w-full object-cover"
                          />
                        </div>
                      )}

                      {post.linkedGroupName && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#16422C]/15 bg-[#F4F8F4] px-3.5 py-2.5 text-xs">
                          <div>
                            <div className="text-[10px] font-bold uppercase tracking-wider text-[#16422C]">
                              {t('community.linkedCourtLabel')}
                            </div>
                            <div className="font-bold text-[#0F172A]">
                              {post.linkedGroupName}
                              {post.linkedGroupVenueName ? ` · ${post.linkedGroupVenueName}` : ''}
                            </div>
                          </div>
                          {linkedListing && (
                            <ActionButton variant="forest" size="sm" onClick={() => onInspectCourt(linkedListing)}>
                              {t('community.inspectCourtBtn')}
                            </ActionButton>
                          )}
                        </div>
                      )}

                      <div className="flex items-center justify-between border-t border-neutral-100 pt-2.5 text-xs text-neutral-500">
                        <FacebookReactionSummary post={post} />
                        <button
                          type="button"
                          onClick={() => void toggleCommentsDrawer(post.id)}
                          className="cursor-pointer font-semibold text-neutral-600 hover:text-[#16422C]"
                        >
                          {t('community.commentCount', { count: post.commentCount })} ·{' '}
                          {commentsOpen ? t('community.collapse') : t('community.openRealtimeComments')}
                        </button>
                      </div>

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
                          {t('community.commentBtn')}
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const url = `${window.location.origin}/community#post-${post.id}`;
                            if (navigator.clipboard?.writeText) {
                              void navigator.clipboard.writeText(url);
                            }
                            setToast(t('community.shareToast'));
                          }}
                          className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold text-neutral-600 transition hover:bg-[#F4F7F5] hover:text-[#16422C]"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                          {t('community.shareBtn')}
                        </button>
                      </div>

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
                                {t('community.noComments')}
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
                                                  {t('community.replyBtn')}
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
                                        <p className="mt-1 text-neutral-800">{dynTr(c.body)}</p>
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
                                            <p className="mt-0.5 text-neutral-700">{dynTr(rep.body)}</p>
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
                                {t('community.typingIndicator', { name: typingByPost[post.id] })}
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
                                      {t('community.replyingTo')}{' '}
                                      <strong>{replyingToByPost[post.id]?.authorName}</strong>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setReplyingToByPost((prev) => ({ ...prev, [post.id]: null }))
                                      }
                                      className="font-bold hover:underline"
                                    >
                                      {t('community.cancelBtn')}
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
                                        ? t('community.commentPlaceholderAuth')
                                        : t('community.commentPlaceholderGuest')
                                    }
                                    className="min-h-11 min-w-0 flex-1 rounded-full border border-neutral-300 bg-white px-4 py-2 text-sm sm:text-xs focus:border-[#16422C] focus:outline-hidden"
                                  />
                                  <button
                                    type="button"
                                    disabled={sendingCommentPostId === post.id}
                                    onClick={() => void handleSendComment(post.id)}
                                    className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#16422C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0F172A] disabled:opacity-50"
                                  >
                                    <Send className="h-3.5 w-3.5" />
                                    {t('community.sendBtn')}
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
                  {loadingMore ? t('community.loadingMore') : t('community.loadMore')}
                </ActionButton>
              </div>
            )}
          </section>

          <aside className="min-w-0 space-y-4 lg:sticky lg:top-24 lg:col-span-3">
            <div className="rounded-[24px] border border-neutral-200/90 bg-white p-5 shadow-2xs space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#16422C]">
                <CheckCircle2 className="h-4 w-4" />
                {t('community.radarTitle')}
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
                        {p.title || `${p.sportCode} · ${p.districtArea || t('community.defaultDistrict')}`}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-neutral-600">
                        <span>{p.playTimeText || t('community.flexibleTime')}</span>
                        <strong className="text-[#16422C]">
                          {t('community.radarSlotsLeft', { count: p.slotsNeeded - p.slotsFilled })}
                        </strong>
                      </div>
                    </div>
                  ))}
                {posts.filter((p) => p.matchOpen && p.slotsNeeded > p.slotsFilled).length === 0 && (
                  <p className="text-[11px] text-neutral-500">{t('community.radarEmpty')}</p>
                )}
              </div>
              <ActionButton variant="outline" size="sm" className="w-full" onClick={() => onNavigate('courts')}>
                {t('community.radarBookBtn')}
              </ActionButton>
            </div>

            <div className="rounded-[24px] border border-[#16422C]/20 bg-[#F4F8F4] p-5 text-xs space-y-2.5">
              <div className="flex items-center gap-2 font-bold text-[#16422C]">
                <ShieldCheck className="h-4 w-4" />
                {t('community.charterTitle')}
              </div>
              <ul className="space-y-1.5 text-[11.5px] leading-relaxed text-neutral-700">
                <li>{t('community.charter1')}</li>
                <li>{t('community.charter2')}</li>
                <li>{t('community.charter3')}</li>
                <li>{t('community.charter4')}</li>
              </ul>
            </div>
          </aside>
        </div>
      </div>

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
                <h4 className="text-base font-bold text-[#0F172A]">{t('community.reportModalTitle')}</h4>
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
                <option value="TOXIC_HARASSMENT">{t('community.reportReasons.TOXIC_HARASSMENT')}</option>
                <option value="SCAM_GAMBLING">{t('community.reportReasons.SCAM_GAMBLING')}</option>
                <option value="SPAM_ADVERTISING">{t('community.reportReasons.SPAM_ADVERTISING')}</option>
              </select>
              <textarea
                rows={3}
                value={reportDetails}
                onChange={(e) => setReportDetails(e.target.value)}
                placeholder={t('community.reportDetailsPlaceholder')}
                className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-xs"
              />
              <div className="flex justify-end gap-2">
                <ActionButton variant="outline" size="sm" onClick={() => setReportTarget(null)}>
                  {t('community.cancelBtn')}
                </ActionButton>
                <ActionButton variant="ink" size="sm" disabled={reporting} onClick={handleSubmitReport}>
                  {reporting ? t('community.reportingBtn') : t('community.submitReportBtn')}
                </ActionButton>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
