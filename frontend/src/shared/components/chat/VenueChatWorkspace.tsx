import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Building2,
  CheckCheck,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  UserRound,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { getCurrentLanguage } from '@shared/i18n';
import {
  marketplaceApi,
  type VenueConversationSummary,
  type VenueMessage,
} from '@shared/api/marketplaceApi';
import type { AuthSession, PublishedListing, RoleCode } from '@shared/types/marketplace';
import { useChatSocket, type RealtimeChatMessage } from '@shared/hooks/useChatSocket';
import { EXPO_EASE, ScrollReveal } from '@shared/components/ui/motionPrimitives';

interface VenueChatWorkspaceProps {
  mode: 'PORTAL' | 'USER';
  session: AuthSession | null;
  activeRole: RoleCode;
  listings: PublishedListing[];
  tenantId?: string | null;
  onSelectTenantId?: (tenantId: string) => void;
  staffChatEnabled?: boolean;
  onToggleStaffChat?: () => void;
  onUnreadCountChange?: (unread: number) => void;
  onClose?: () => void;
}

function formatClock(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const locale = getCurrentLanguage() === 'en' ? 'en-US' : 'vi-VN';
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(d);
}

function formatChatTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const locale = getCurrentLanguage() === 'en' ? 'en-US' : 'vi-VN';
  const clock = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(d);
  const date = new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(d);
  return `${clock} · ${date}`;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AP';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

const STAFF_QUICK_REPLY_KEYS = [
  'sharedExtra.chat.quickReplies.staff1',
  'sharedExtra.chat.quickReplies.staff2',
  'sharedExtra.chat.quickReplies.staff3',
] as const;

const USER_QUICK_QUESTION_KEYS = [
  'sharedExtra.chat.quickQuestions.user1',
  'sharedExtra.chat.quickQuestions.user2',
  'sharedExtra.chat.quickQuestions.user3',
] as const;

export function VenueChatWorkspace({
  mode,
  session,
  activeRole,
  listings,
  tenantId: preferredTenantId,
  onSelectTenantId,
  staffChatEnabled = true,
  onToggleStaffChat,
  onUnreadCountChange,
  onClose,
}: VenueChatWorkspaceProps) {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const isVenueOperator = activeRole === 'STAFF' || activeRole === 'MANAGER';
  const userId = session?.userId ?? null;
  const token = session?.accessToken ?? marketplaceApi.getAccessToken();

  const hostedTenants = useMemo(
    () =>
      new Set(
        session?.roles
          .filter((grant) => grant.roleCode === activeRole && grant.scope === 'TENANT')
          .map((grant) => grant.tenantId) ?? []
      ),
    [session, activeRole]
  );

  const availableVenues = useMemo(() => {
    const entries = new Map<string, string>();
    for (const l of listings) {
      if (isVenueOperator ? hostedTenants.has(l.tenantId) : l.published !== false) {
        if (!entries.has(l.tenantId)) entries.set(l.tenantId, l.venueName);
      }
    }
    return [...entries.entries()];
  }, [listings, isVenueOperator, hostedTenants]);

  const effectiveTenantId =
    preferredTenantId && (!isVenueOperator || hostedTenants.has(preferredTenantId) || availableVenues.length === 0)
      ? preferredTenantId
      : availableVenues[0]?.[0] ?? (isVenueOperator ? [...hostedTenants][0] : undefined);

  const [threads, setThreads] = useState<VenueConversationSummary[]>([]);
  const threadsRef = useRef(threads);
  threadsRef.current = threads;
  const [selectedThreadId, setSelectedThreadId] = useState<string>('');
  const [messages, setMessages] = useState<VenueMessage[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [threadFilter, setThreadFilter] = useState<'ALL' | 'UNREAD'>('ALL');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [newVenuePickerId, setNewVenuePickerId] = useState<string>(effectiveTenantId ?? '');

  const feedContainerRef = useRef<HTMLDivElement>(null);
  const typingTimerRef = useRef<number | null>(null);

  const activeThread = useMemo(() => {
    if (selectedThreadId) {
      const exact = threads.find((t) => t.id === selectedThreadId);
      if (exact) return exact;
    }
    if (!isVenueOperator && effectiveTenantId) {
      return threads.find((t) => t.tenantId === effectiveTenantId) ?? threads[0] ?? null;
    }
    return threads[0] ?? null;
  }, [threads, selectedThreadId, isVenueOperator, effectiveTenantId]);

  const activeThreadId = activeThread?.id ?? null;
  const activeThreadRef = useRef(activeThreadId);
  activeThreadRef.current = activeThreadId;
  const seenMessages = useRef(new Set<string>());
  const threadScopeRef = useRef('');
  threadScopeRef.current = `${userId ?? ''}:${isVenueOperator ? effectiveTenantId ?? '' : 'customer'}`;

  const refreshThreads = useCallback(async (background = false) => {
    if (!userId) return;
    if (isVenueOperator && !effectiveTenantId) return;
    const scope = threadScopeRef.current;
    if (!background) setLoadingThreads(true);
    try {
      const rows = await marketplaceApi.listConversationSummaries(
        isVenueOperator ? effectiveTenantId : undefined
      );
      if (scope !== threadScopeRef.current) return;
      setThreads(rows);
      if (!background) setError('');
    } catch (err) {
      if (!background && scope === threadScopeRef.current) {
        setError(err instanceof Error ? err.message : t('sharedExtra.chat.errors.loadThreads'));
      }
    } finally {
      if (!background && scope === threadScopeRef.current) setLoadingThreads(false);
    }
  }, [userId, isVenueOperator, effectiveTenantId, t]);

  useEffect(() => {
    onUnreadCountChange?.(threads.reduce((sum, thread) => sum + (thread.unreadCount || 0), 0));
  }, [threads, onUnreadCountChange]);

  const refreshMessages = useCallback(async (convId: string, background = false) => {
    if (!background) setLoadingMessages(true);
    try {
      const rows = await marketplaceApi.listMessages(convId);
      if (activeThreadRef.current !== convId) return;
      const ids = new Set(rows.map((row) => row.id.id));
      setMessages((previous) =>
        [...rows, ...previous.filter((row) => row.conversationId === convId && !ids.has(row.id.id))]
          .sort((a, b) => a.id.createdAt.localeCompare(b.id.createdAt) || a.id.id.localeCompare(b.id.id))
          .slice(-100)
      );
      setThreads((prev) =>
        prev.map((t) => (t.id === convId ? { ...t, unreadCount: 0 } : t))
      );
      if (!background) setError('');
    } catch (err) {
      if (!background && activeThreadRef.current === convId) {
        setError(err instanceof Error ? err.message : t('sharedExtra.chat.errors.loadMessages'));
      }
    } finally {
      if (!background && activeThreadRef.current === convId) setLoadingMessages(false);
    }
  }, [t]);

  useEffect(() => {
    void refreshThreads();
  }, [refreshThreads]);

  useEffect(() => {
    if (!activeThreadId || !userId) {
      setMessages([]);
      return;
    }
    setMessages([]);
    void refreshMessages(activeThreadId);
  }, [activeThreadId, userId, refreshMessages]);

  // Keep page scroll position untouched; only scroll inside the internal message feed container
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      const container = feedContainerRef.current;
      if (container) {
        container.scrollTop = container.scrollHeight;
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [messages.length, activeThreadId]);

  // Socket.IO realtime subscription across the whole chat system
  const handleIncomingSocketMessage = useCallback(
    (incoming: RealtimeChatMessage) => {
      if (!incoming?.conversationId || !incoming?.id?.id || seenMessages.current.has(incoming.id.id)) return;
      seenMessages.current.add(incoming.id.id);
      if (seenMessages.current.size > 500) {
        const oldest = seenMessages.current.values().next().value;
        if (oldest) seenMessages.current.delete(oldest);
      }

      if (incoming.conversationId === activeThreadId) {
        setMessages((prev) => {
          if (prev.some((m) => m.id.id === incoming.id.id)) return prev;
          return [...prev, incoming];
        });
      }

      if (!threadsRef.current.some((thread) => thread.id === incoming.conversationId)) {
        void refreshThreads(true);
        return;
      }

      setThreads((prev) => {
        const exists = prev.find((t) => t.id === incoming.conversationId);
        if (!exists || (exists.lastMessageAt && Date.parse(exists.lastMessageAt) > Date.parse(incoming.id.createdAt))) {
          return prev;
        }
        const isUnreadIncrement =
          incoming.senderUserId !== userId && incoming.conversationId !== activeThreadId ? 1 : 0;
        const updated: VenueConversationSummary = {
          ...exists,
          lastMessageAt: incoming.id.createdAt,
          lastMessageBody: incoming.body,
          lastSenderRole: incoming.senderRole,
          unreadCount: isUnreadIncrement > 0 ? (exists.unreadCount || 0) + 1 : exists.unreadCount,
        };
        const rest = prev.filter((t) => t.id !== incoming.conversationId);
        return [updated, ...rest];
      });
    },
    [activeThreadId, userId, refreshThreads]
  );

  const { connected, onlineUserIds, typingByConv, emitTyping } = useChatSocket({
    token,
    activeConversationId: activeThreadId,
    enabled: Boolean(userId && token),
    onMessage: handleIncomingSocketMessage,
  });

  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsBrowserOnline(true);
    const handleOffline = () => setIsBrowserOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!userId) return;
    let pending = false;
    async function synchronize() {
      if (document.hidden || pending) return;
      pending = true;
      try {
        await Promise.all([refreshThreads(true), activeThreadId ? refreshMessages(activeThreadId, true) : undefined]);
      } finally {
        pending = false;
      }
    }
    if (connected) void synchronize();
    const timer = window.setInterval(synchronize, activeThreadId ? 5_000 : 15_000);
    document.addEventListener('visibilitychange', synchronize);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', synchronize);
    };
  }, [connected, userId, activeThreadId, refreshThreads, refreshMessages]);

  const handleDraftChange = (val: string) => {
    setDraft(val);
    if (!activeThreadId) return;
    emitTyping(activeThreadId, Boolean(val.trim()));
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    typingTimerRef.current = window.setTimeout(() => {
      emitTyping(activeThreadId, false);
    }, 2400);
  };

  async function handleStartOrSelectVenueThread(targetTenantId: string) {
    if (!targetTenantId || !userId || isVenueOperator) return;
    setNewVenuePickerId(targetTenantId);
    onSelectTenantId?.(targetTenantId);
    const existing = threads.find((t) => t.tenantId === targetTenantId);
    if (existing) {
      setSelectedThreadId(existing.id);
      return;
    }
    try {
      const created = await marketplaceApi.openConversation(targetTenantId);
      await refreshThreads();
      setSelectedThreadId(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('sharedExtra.chat.errors.openThread'));
    }
  }

  async function handleSend(e?: FormEvent) {
    e?.preventDefault();
    const body = draft.trim();
    if (!body || sending || !userId) return;
    const targetTenant = activeThread?.tenantId ?? newVenuePickerId ?? effectiveTenantId;
    if (!targetTenant) return;
    if (isVenueOperator && !activeThread) return;

    setSending(true);
    setError('');
    emitTyping(activeThreadId, false);
    try {
      const convId = activeThread?.id ?? (await marketplaceApi.openConversation(targetTenant)).id;
      const saved = await marketplaceApi.sendMessage(convId, body);
      setDraft('');
      setMessages((prev) => (prev.some((m) => m.id.id === saved.id.id) ? prev : [...prev, saved]));
      setSelectedThreadId(convId);
      await refreshThreads();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('sharedExtra.chat.errors.sendMessage'));
    } finally {
      setSending(false);
    }
  }

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase(getCurrentLanguage());
    return threads.filter((t) => {
      if (threadFilter === 'UNREAD' && (t.unreadCount || 0) <= 0) return false;
      if (!q) return true;
      const text = `${t.customerName} ${t.venueName} ${t.lastMessageBody ?? ''}`.toLocaleLowerCase(getCurrentLanguage());
      return text.includes(q);
    });
  }, [threads, searchQuery, threadFilter]);

  const totalUnread = useMemo(
    () => threads.reduce((sum, t) => sum + (t.unreadCount || 0), 0),
    [threads]
  );

  const activeTyping = activeThreadId ? typingByConv[activeThreadId] : null;
  const showTypingBubble = Boolean(activeTyping && activeTyping.userId !== userId);

  const quickTemplates = (isVenueOperator ? STAFF_QUICK_REPLY_KEYS : USER_QUICK_QUESTION_KEYS).map((key) =>
    t(key)
  );
  const peerDisplayName = activeThread
    ? isVenueOperator
      ? activeThread.customerName
      : activeThread.venueName
    : availableVenues.find(([id]) => id === (newVenuePickerId || effectiveTenantId))?.[1] ??
      t('sharedExtra.chat.defaultVenueSupport');

  const containerHeightClass = mode === 'PORTAL' ? 'h-[min(74vh,640px)] min-h-[520px]' : 'h-[min(76vh,620px)] min-h-[460px]';

  return (
    <ScrollReveal yOffset={12}>
      <section
        aria-label={t('sharedExtra.chat.workspaceAriaLabel')}
        className="overflow-hidden rounded-[26px] border border-[#DCEAE7] bg-white shadow-[0_14px_44px_rgba(15,44,35,0.1)]"
      >
        {/* Messenger Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#16422C]/15 bg-gradient-to-r from-[#0F2C23] via-[#16422C] to-[#1D543D] px-5 py-4 text-white sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-white/15 text-[#E7F7D4]">
              <MessageSquare className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold tracking-tight sm:text-lg">
                  {isVenueOperator
                    ? t('sharedExtra.chat.headerTitleOperator')
                    : t('sharedExtra.chat.headerTitleCustomer')}
                </h2>
                {!isVenueOperator && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/12 px-2.5 py-0.5 text-[10.5px] font-bold text-white">
                    <UserRound className="h-3 w-3 text-[#E7F7D4]" aria-hidden="true" />
                    <span>{t('sharedExtra.chat.humanBadge')}</span>
                  </span>
                )}
                <span
                  role="status"
                  aria-live="polite"
                  aria-label={
                    isBrowserOnline
                      ? t('sharedExtra.chat.networkStatusAriaOnline')
                      : t('sharedExtra.chat.networkStatusAriaOffline')
                  }
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                    isBrowserOnline
                      ? 'bg-[#E7F7D4]/20 text-[#E7F7D4]'
                      : 'bg-rose-500/25 text-rose-100 ring-1 ring-rose-300/40'
                  }`}
                >
                  {isBrowserOnline ? (
                    <Wifi className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <WifiOff className="h-3 w-3" aria-hidden="true" />
                  )}
                  <span>
                    {isBrowserOnline
                      ? t('sharedExtra.chat.networkOnline')
                      : t('sharedExtra.chat.networkOffline')}
                  </span>
                </span>
              </div>
              <p className="truncate text-xs text-emerald-100/80">
                {isVenueOperator
                  ? t('sharedExtra.chat.subtitleOperator')
                  : t('sharedExtra.chat.subtitleCustomer')}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isVenueOperator && (
              <span
                className={`rounded-full px-3 py-1 text-[11px] font-bold ${
                  staffChatEnabled
                    ? 'bg-[#E7F7D4] text-[#16422C]'
                    : 'bg-rose-100 text-rose-800'
                }`}
              >
                {staffChatEnabled ? t('sharedExtra.chat.staffChannelOn') : t('sharedExtra.chat.staffChannelOff')}
              </span>
            )}
            {isVenueOperator && activeRole !== 'STAFF' && onToggleStaffChat && (
              <button
                type="button"
                onClick={onToggleStaffChat}
                className="cursor-pointer rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
              >
                {staffChatEnabled ? t('sharedExtra.chat.lockStaffChat') : t('sharedExtra.chat.unlockStaffChat')}
              </button>
            )}
            <button
              type="button"
              onClick={() => void refreshThreads()}
              aria-label={t('sharedExtra.chat.refreshAria')}
              className="grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-white/12 text-white transition hover:bg-white/25"
            >
              <RefreshCw className={`h-4 w-4 ${loadingThreads ? 'animate-spin' : ''}`} />
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label={t('sharedExtra.chat.closeAria')}
                className="grid h-8 w-8 cursor-pointer place-items-center rounded-full bg-white/15 text-white transition hover:bg-white/25"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>

        {!isBrowserOnline && (
          <div
            role="status"
            className="flex items-center gap-2 border-b border-rose-200 bg-rose-50 px-5 py-2 text-xs font-medium text-rose-900"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0 text-rose-700" aria-hidden="true" />
            <span>{t('sharedExtra.chat.offlineBanner')}</span>
          </div>
        )}

        {!userId ? (
          <div className="px-6 py-16 text-center space-y-2">
            <p className="text-base font-bold text-[#152938]">{t('sharedExtra.chat.loginTitle')}</p>
            <p className="text-xs text-[#526674]">
              {t('sharedExtra.chat.loginSubtitle')}
            </p>
          </div>
        ) : (
          <div className={`grid grid-cols-1 md:grid-cols-[310px_minmax(0,1fr)] ${containerHeightClass}`}>
            {/* LEFT COLUMN: THREAD INBOX LIST */}
            <aside className="flex min-h-0 flex-col border-b border-[#E6EFEC] bg-[#FAFDFC] md:border-b-0 md:border-r">
              <div className="space-y-2.5 border-b border-[#E6EFEC] p-3.5">
                {!isVenueOperator && availableVenues.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label={t('sharedExtra.chat.selectVenueAria')}
                      value={newVenuePickerId || effectiveTenantId || ''}
                      onChange={(e) => void handleStartOrSelectVenueThread(e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-[#D8E5DF] bg-white px-2.5 py-2 text-xs font-semibold text-[#152938] focus:border-[#16422C] focus:outline-none"
                    >
                      {availableVenues.map(([id, name]) => (
                        <option key={id} value={id}>
                          {name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleStartOrSelectVenueThread(newVenuePickerId || effectiveTenantId || '')}
                      title={t('sharedExtra.chat.newThreadTitle')}
                      className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[#16422C] text-white hover:bg-[#23563C]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                )}

                <label className="relative block">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={
                      isVenueOperator
                        ? t('sharedExtra.chat.searchPlaceholderOperator')
                        : t('sharedExtra.chat.searchPlaceholderCustomer')
                    }
                    className="w-full rounded-xl border border-[#D8E5DF] bg-white py-2 pl-9 pr-3 text-xs text-[#0F172A] placeholder:text-slate-400 focus:border-[#16422C] focus:outline-none"
                  />
                </label>

                <div className="flex gap-1.5 text-[11px] font-semibold">
                  {[
                    { id: 'ALL' as const, label: t('sharedExtra.chat.filterAll', { count: threads.length }) },
                    { id: 'UNREAD' as const, label: t('sharedExtra.chat.filterUnread', { count: totalUnread }) },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setThreadFilter(f.id)}
                      className={`flex-1 cursor-pointer rounded-full border py-1 transition ${
                        threadFilter === f.id
                          ? 'border-[#16422C] bg-[#16422C] text-white'
                          : 'border-[#DCEAE7] bg-white text-[#355246] hover:bg-[#EAF4EF]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-[#EDF3F0]">
                {filteredThreads.length === 0 ? (
                  <div className="px-4 py-10 text-center text-xs text-[#526674]">
                    {loadingThreads
                      ? t('sharedExtra.chat.loadingThreads')
                      : isVenueOperator
                        ? t('sharedExtra.chat.emptyThreadsOperator')
                        : t('sharedExtra.chat.emptyThreadsCustomer')}
                  </div>
                ) : (
                  filteredThreads.map((item) => {
                    const isSelected = item.id === activeThreadId;
                    const title = isVenueOperator ? item.customerName : item.venueName;
                    const isOnline = isVenueOperator ? onlineUserIds.has(item.userId) : false;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => setSelectedThreadId(item.id)}
                        className={`flex w-full cursor-pointer items-start gap-3 px-3.5 py-3 text-left transition ${
                          isSelected
                            ? 'bg-[#E7F3ED] border-l-4 border-l-[#16422C]'
                            : 'hover:bg-[#F2F8F5]'
                        }`}
                      >
                        <div className="relative shrink-0">
                          <span
                            className={`grid h-10 w-10 place-items-center rounded-full text-xs font-bold ${
                              isSelected
                                ? 'bg-[#16422C] text-[#E7F7D4]'
                                : 'bg-[#DDECE5] text-[#145D4A]'
                            }`}
                          >
                            {initialsOf(title)}
                          </span>
                          {isOnline && (
                            <span
                              title={t('sharedExtra.chat.onlineTitle')}
                              className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-white bg-emerald-500"
                            />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="truncate text-xs font-bold text-[#152938]">
                              {title}
                            </span>
                            <span className="shrink-0 text-[10px] tabular-nums text-[#637683]">
                              {item.lastMessageAt ? formatClock(item.lastMessageAt) : ''}
                            </span>
                          </div>
                          <div className="mt-0.5 flex items-center justify-between gap-2">
                            <p className="truncate text-[11px] text-[#526674]">
                              {item.lastMessageBody
                                ? `${item.lastSenderRole && item.lastSenderRole !== 'USER' && isVenueOperator ? t('sharedExtra.chat.youPrefix') : ''}${item.lastMessageBody}`
                                : t('sharedExtra.chat.startConversationSnippet')}
                            </p>
                            {item.unreadCount > 0 && (
                              <span className="shrink-0 rounded-full bg-[#16422C] px-1.5 py-0.2 text-[10px] font-bold text-white tabular-nums">
                                {item.unreadCount}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </aside>

            {/* RIGHT COLUMN: ACTIVE MESSENGER THREAD */}
            <div className="flex min-h-0 flex-col bg-[#F6FAF8]">
              {/* Thread Sub-Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E6EFEC] bg-white px-5 py-3">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#E8F4EF] text-xs font-bold text-[#145D4A]">
                    {initialsOf(peerDisplayName)}
                  </span>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-bold text-[#152938]">{peerDisplayName}</h3>
                    <p className="flex items-center gap-1.5 text-[11px] text-[#526674]">
                      <Building2 className="h-3 w-3 shrink-0 text-[#148162]" />
                      <span className="truncate">
                        {activeThread
                          ? isVenueOperator
                            ? `${activeThread.venueName}${activeThread.customerPhoneLast4 ? ` · •••• ${activeThread.customerPhoneLast4}` : ''}`
                            : t('sharedExtra.chat.onlineSupportLabel')
                          : t('sharedExtra.chat.selectOrStartThread')}
                      </span>
                    </p>
                  </div>
                </div>
                {activeThread && (
                  <span className="rounded-full border border-[#DCEAE7] bg-[#FAFDFC] px-2.5 py-1 text-[10.5px] font-semibold text-[#145D4A]">
                    {isVenueOperator
                      ? onlineUserIds.has(activeThread.userId)
                        ? t('sharedExtra.chat.customerOnline')
                        : t('sharedExtra.chat.threadOpen')
                      : t('sharedExtra.chat.directReply')}
                  </span>
                )}
              </div>

              {/* Message Feed */}
              <div
                ref={feedContainerRef}
                style={{ overflowAnchor: 'none' }}
                className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6 space-y-3"
              >
                {!activeThread && isVenueOperator ? (
                  <div className="grid h-full place-items-center text-center">
                    <div className="max-w-sm space-y-2">
                      <MessageSquare className="mx-auto h-9 w-9 text-[#84A899]" />
                      <p className="text-sm font-bold text-[#152938]">{t('sharedExtra.chat.noThreadTitle')}</p>
                      <p className="text-xs text-[#526674]">
                        {t('sharedExtra.chat.noThreadDesc')}
                      </p>
                    </div>
                  </div>
                ) : loadingMessages && messages.length === 0 ? (
                  <p className="py-10 text-center text-xs text-[#526674]">{t('sharedExtra.chat.loadingMessages')}</p>
                ) : messages.length === 0 ? (
                  <div className="grid h-full place-items-center text-center">
                    <div className="max-w-sm space-y-2 rounded-2xl border border-dashed border-[#CBE0D6] bg-white/80 p-5">
                      <Sparkles className="mx-auto h-6 w-6 text-[#148162]" />
                      <p className="text-sm font-bold text-[#152938]">
                        {t('sharedExtra.chat.emptyMessagesTitle', { name: peerDisplayName })}
                      </p>
                      <p className="text-xs text-[#526674]">
                        {t('sharedExtra.chat.emptyMessagesDesc')}
                      </p>
                    </div>
                  </div>
                ) : (
                  <ul aria-live="polite" className="space-y-3">
                    {messages.map((m) => {
                      const isMine = m.senderUserId === userId;
                      const senderTag = isMine
                        ? t('sharedExtra.chat.senderYou')
                        : m.senderRole === 'USER'
                          ? t('sharedExtra.chat.senderPlayer')
                          : m.senderRole === 'MANAGER'
                            ? t('sharedExtra.chat.senderManager')
                            : t('sharedExtra.chat.senderStaff');
                      return (
                        <motion.li
                          key={m.id.id}
                          initial={prefersReduced ? false : { opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ duration: 0.18, ease: EXPO_EASE }}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <span className="mb-1 px-1 text-[10px] font-semibold text-[#637683]">
                            {senderTag} · {formatChatTime(m.id.createdAt)}
                          </span>
                          <div
                            className={`max-w-[82%] sm:max-w-[74%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed shadow-2xs break-words ${
                              isMine
                                ? 'rounded-br-sm bg-[#16422C] text-white'
                                : 'rounded-bl-sm border border-[#DCEAE7] bg-white text-[#152938]'
                            }`}
                          >
                            {m.body}
                          </div>
                          {isMine && (
                            <span className="mt-0.5 inline-flex items-center gap-1 px-1 text-[10px] text-[#526674]">
                              <CheckCheck className="h-3 w-3 text-[#148162]" /> {t('sharedExtra.chat.sentStatus')}
                            </span>
                          )}
                        </motion.li>
                      );
                    })}
                    {showTypingBubble && (
                      <li className="flex items-center gap-2 text-xs text-[#145D4A]">
                        <span className="rounded-2xl border border-[#DCEAE7] bg-white px-3.5 py-2 text-[11px] font-semibold shadow-2xs">
                          {t('sharedExtra.chat.typingIndicator', { name: activeTyping?.fullName })}
                        </span>
                      </li>
                    )}
                  </ul>
                )}
              </div>

              {/* Quick Suggestions & Composer */}
              {(!isVenueOperator || activeThread) && (
                <div className="border-t border-[#E6EFEC] bg-white px-4 py-3 sm:px-5 space-y-2.5">
                  {error && (
                    <p role="alert" className="rounded-xl bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700">
                      {error}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {quickTemplates.map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        onClick={() => handleDraftChange(sample)}
                        className="cursor-pointer rounded-full border border-[#DCEAE7] bg-[#F7FBFA] px-2.5 py-1 text-[11px] font-medium text-[#355246] transition hover:border-[#16422C]/40 hover:bg-[#EAF4EF]"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>

                  <form onSubmit={handleSend} className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label={t('sharedExtra.chat.inputAria')}
                      value={draft}
                      maxLength={4000}
                      disabled={sending}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      placeholder={t('sharedExtra.chat.inputPlaceholder')}
                      className="min-w-0 flex-1 rounded-2xl border border-[#D4E2DC] bg-[#F8FBF9] px-4 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 focus:border-[#16422C] focus:bg-white focus:outline-none"
                    />
                    <button
                      type="submit"
                      disabled={sending || !draft.trim()}
                      className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-2xl bg-[#16422C] px-4 text-xs font-bold text-white shadow-xs transition hover:bg-[#23563C] disabled:cursor-not-allowed disabled:opacity-45"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>{sending ? t('sharedExtra.chat.sending') : t('sharedExtra.chat.send')}</span>
                    </button>
                  </form>
                </div>
              )}
            </div>
          </div>
        )}
      </section>
    </ScrollReveal>
  );
}

