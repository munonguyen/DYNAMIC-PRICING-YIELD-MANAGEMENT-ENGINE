import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCheck,
  LoaderCircle,
  MessageCircle,
  Plus,
  RefreshCw,
  Search,
  Send,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getCurrentLanguage } from '@shared/i18n';
import { communityChatApi } from '@shared/api/communityChatApi';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import { useChatSocket, type RealtimeChatMessage } from '@shared/hooks/useChatSocket';
import type { AuthSession } from '@shared/types/marketplace';
import type {
  ChatContact,
  CommunityChatMessage,
  CommunityConversationSummary,
} from '@shared/types/communityChat';

interface CommunityChatWorkspaceProps {
  session: AuthSession | null;
}

function getInitials(name?: string | null): string {
  const cleaned = (name ?? '').trim();
  if (!cleaned) return 'AP';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function formatMessageClock(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const locale = getCurrentLanguage() === 'en' ? 'en-US' : 'vi-VN';
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}

function formatThreadTimestamp(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const locale = getCurrentLanguage() === 'en' ? 'en-US' : 'vi-VN';
  const now = new Date();
  const sameDay =
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(date) ===
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(now);
  if (sameDay) {
    return new Intl.DateTimeFormat(locale, {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: 'Asia/Ho_Chi_Minh',
    }).format(date);
  }
  return new Intl.DateTimeFormat(locale, {
    day: '2-digit',
    month: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(date);
}

function sortConversations(list: CommunityConversationSummary[]): CommunityConversationSummary[] {
  return [...list].sort((a, b) => {
    const timeA = Date.parse(a.lastMessageAt || a.createdAt || '') || 0;
    const timeB = Date.parse(b.lastMessageAt || b.createdAt || '') || 0;
    return timeB - timeA;
  });
}

function resolveDirectPeer(
  conv: CommunityConversationSummary,
  currentUserId: string | null
): ChatContact | null {
  if (conv.type !== 'DIRECT') return null;
  const other = conv.members.find((member) => member.id !== currentUserId);
  return other ?? conv.members[0] ?? null;
}

function resolveConversationTitle(
  conv: CommunityConversationSummary,
  currentUserId: string | null,
  fallbackGroupLabel: string
): string {
  if (conv.type === 'DIRECT') {
    const peer = resolveDirectPeer(conv, currentUserId);
    if (peer) return peer.fullName || peer.username;
    return conv.name?.trim() || fallbackGroupLabel;
  }
  if (conv.name?.trim()) return conv.name.trim();
  const others = conv.members
    .filter((member) => member.id !== currentUserId)
    .map((member) => member.fullName || member.username);
  return others.length > 0 ? others.join(', ') : fallbackGroupLabel;
}

function ContactAvatar({
  name,
  avatarUrl,
  size = 'md',
  online = false,
}: {
  name: string;
  avatarUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
  online?: boolean;
}) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [avatarUrl]);

  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 text-[11px]'
      : size === 'lg'
        ? 'h-11 w-11 text-xs'
        : 'h-10 w-10 text-xs';

  return (
    <div className="relative shrink-0">
      {avatarUrl && !broken ? (
        <img
          src={avatarUrl}
          alt={name}
          onError={() => setBroken(true)}
          className={`${sizeClass} rounded-full border border-[#16422C]/15 object-cover`}
        />
      ) : (
        <div
          className={`${sizeClass} grid place-items-center rounded-full bg-[#16422C] font-bold text-[#E7F7D4]`}
          aria-hidden="true"
        >
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span
          className="absolute right-0 bottom-0 h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-white"
          aria-hidden="true"
        />
      )}
    </div>
  );
}

export function CommunityChatWorkspace({ session }: CommunityChatWorkspaceProps) {
  const { t } = useTranslation();
  const userId = session?.userId ?? null;
  const token = session?.accessToken ?? marketplaceApi.getAccessToken();
  const isAuthenticated = Boolean(userId && token);

  const [following, setFollowing] = useState<ChatContact[]>([]);
  const [conversations, setConversations] = useState<CommunityConversationSummary[]>([]);
  const [selectedConvId, setSelectedConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<CommunityChatMessage[]>([]);
  const [mobileView, setMobileView] = useState<'INBOX' | 'THREAD'>('INBOX');

  const [loadingInbox, setLoadingInbox] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [inboxError, setInboxError] = useState<string | null>(null);
  const [threadError, setThreadError] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [inboxFilter, setInboxFilter] = useState<'ALL' | 'UNREAD'>('ALL');
  const [startingDirectUserId, setStartingDirectUserId] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showMembersDrawer, setShowMembersDrawer] = useState(false);

  // Create group state
  const [showCreateGroup, setShowCreateGroup] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupSearch, setGroupSearch] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState<string[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [createGroupError, setCreateGroupError] = useState<string | null>(null);

  // Browser network state
  const [isBrowserOnline, setIsBrowserOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;
  const selectedConvIdRef = useRef(selectedConvId);
  selectedConvIdRef.current = selectedConvId;
  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const sessionScopeRef = useRef('');
  sessionScopeRef.current = `${userId ?? ''}:${token ?? ''}`;
  const inboxAbortRef = useRef<AbortController | null>(null);
  const messagesAbortRef = useRef<AbortController | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const wasOfflineRef = useRef(false);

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

  const loadInboxAndFollowing = useCallback(
    async (background = false) => {
      if (!isAuthenticated) return;
      inboxAbortRef.current?.abort();
      const controller = new AbortController();
      inboxAbortRef.current = controller;
      const scope = sessionScopeRef.current;

      if (!background) {
        setLoadingInbox(true);
        setInboxError(null);
      }

      try {
        const [convRows, followingRows] = await Promise.all([
          communityChatApi.listConversations(controller.signal),
          communityChatApi.listFollowing(controller.signal),
        ]);
        if (controller.signal.aborted || scope !== sessionScopeRef.current) return;
        const sorted = sortConversations(convRows);
        setConversations(sorted);
        setFollowing(followingRows);
        setInboxError(null);
      } catch (err) {
        if (controller.signal.aborted || scope !== sessionScopeRef.current) return;
        if (!background) {
          setInboxError(
            err instanceof Error && err.message
              ? err.message
              : t('communityMessenger.loadErrorFallback')
          );
        }
      } finally {
        if (!controller.signal.aborted && scope === sessionScopeRef.current && !background) {
          setLoadingInbox(false);
        }
      }
    },
    [isAuthenticated, t]
  );

  const loadMessagesForConversation = useCallback(
    async (conversationId: string, background = false) => {
      if (!isAuthenticated || !conversationId) return;
      messagesAbortRef.current?.abort();
      const controller = new AbortController();
      messagesAbortRef.current = controller;
      const scope = sessionScopeRef.current;

      if (!background) {
        setLoadingMessages(true);
        setThreadError(null);
      }

      try {
        const rows = await communityChatApi.listMessages(conversationId, 50, controller.signal);
        if (
          controller.signal.aborted ||
          scope !== sessionScopeRef.current ||
          selectedConvIdRef.current !== conversationId
        ) {
          return;
        }
        for (const msg of rows) {
          if (msg?.id?.id) seenMessageIdsRef.current.add(msg.id.id);
        }
        setMessages(rows);
        setThreadError(null);
        // Clear local unread count for opened conversation after server fetch
        setConversations((prev) =>
          prev.map((conv) =>
            conv.id === conversationId && conv.unreadCount > 0 ? { ...conv, unreadCount: 0 } : conv
          )
        );
      } catch (err) {
        if (controller.signal.aborted || scope !== sessionScopeRef.current) return;
        if (!background) {
          setThreadError(
            err instanceof Error && err.message
              ? err.message
              : t('communityMessenger.loadErrorFallback')
          );
        }
      } finally {
        if (!controller.signal.aborted && scope === sessionScopeRef.current && !background) {
          setLoadingMessages(false);
        }
      }
    },
    [isAuthenticated, t]
  );

  const handleIncomingSocketMessage = useCallback(
    (raw: RealtimeChatMessage) => {
      if (!raw?.conversationId || !raw?.id?.id) return;
      const knownConversation = conversationsRef.current.some(
        (conv) => conv.id === raw.conversationId
      );

      // Ignore venue-staff room traffic that is not part of community chat
      if (!knownConversation) {
        if (raw.senderRole === 'USER' && !raw.tenantId) {
          void loadInboxAndFollowing(true);
        }
        return;
      }

      if (seenMessageIdsRef.current.has(raw.id.id)) return;
      seenMessageIdsRef.current.add(raw.id.id);
      if (seenMessageIdsRef.current.size > 600) {
        const oldest = seenMessageIdsRef.current.values().next().value;
        if (oldest) seenMessageIdsRef.current.delete(oldest);
      }

      const communityFields = raw as RealtimeChatMessage & {
        senderName?: string;
        senderAvatarUrl?: string | null;
      };
      const normalized: CommunityChatMessage = {
        id: raw.id,
        conversationId: raw.conversationId,
        senderUserId: raw.senderUserId,
        senderName: communityFields.senderName || raw.senderUserId,
        senderAvatarUrl: communityFields.senderAvatarUrl || null,
        senderRole: 'USER',
        body: raw.body,
      };

      const isCurrentlyOpen = selectedConvIdRef.current === normalized.conversationId;
      if (isCurrentlyOpen) {
        setMessages((prev) => {
          if (prev.some((m) => m.id.id === normalized.id.id)) return prev;
          return [...prev, normalized];
        });
      }

      setConversations((prev) => {
        const existing = prev.find((c) => c.id === normalized.conversationId);
        if (!existing) return prev;
        const incomingTs = Date.parse(normalized.id.createdAt || '') || Date.now();
        const existingTs = Date.parse(existing.lastMessageAt || '') || 0;
        const isUnreadIncrement =
          normalized.senderUserId !== userId && !isCurrentlyOpen ? 1 : 0;
        const updated: CommunityConversationSummary = {
          ...existing,
          lastMessageAt:
            incomingTs >= existingTs ? normalized.id.createdAt : existing.lastMessageAt,
          lastMessageBody: incomingTs >= existingTs ? normalized.body : existing.lastMessageBody,
          unreadCount: isCurrentlyOpen
            ? 0
            : (existing.unreadCount || 0) + isUnreadIncrement,
        };
        return sortConversations([updated, ...prev.filter((c) => c.id !== updated.id)]);
      });
    },
    [loadInboxAndFollowing, userId]
  );

  const handleCommunityInboxRefresh = useCallback(() => {
    void loadInboxAndFollowing(true);
  }, [loadInboxAndFollowing]);

  const { connected, onlineUserIds, typingByConv, emitTyping } = useChatSocket({
    token,
    activeConversationId: selectedConvId,
    enabled: isAuthenticated,
    onMessage: handleIncomingSocketMessage,
    onCommunityInboxRefresh: handleCommunityInboxRefresh,
  });

  // Strict Online/Offline rule: Online ONLY when BOTH browser network AND socket are connected
  const isFullyOnline = isBrowserOnline && connected;

  // Reset all component state on session change and load fresh server data
  useEffect(() => {
    inboxAbortRef.current?.abort();
    messagesAbortRef.current?.abort();
    seenMessageIdsRef.current.clear();
    wasOfflineRef.current = false;

    setFollowing([]);
    setConversations([]);
    setSelectedConvId(null);
    setMessages([]);
    setMobileView('INBOX');
    setInboxError(null);
    setThreadError(null);
    setSearchQuery('');
    setInboxFilter('ALL');
    setDraft('');
    setShowCreateGroup(false);
    setShowMembersDrawer(false);
    setGroupName('');
    setGroupSearch('');
    setSelectedMemberIds([]);
    setCreateGroupError(null);

    if (isAuthenticated) {
      void loadInboxAndFollowing(false);
    }

    return () => {
      inboxAbortRef.current?.abort();
      messagesAbortRef.current?.abort();
      if (typingTimerRef.current) {
        window.clearTimeout(typingTimerRef.current);
        typingTimerRef.current = null;
      }
    };
  }, [isAuthenticated, userId, token, loadInboxAndFollowing]);

  // Reload inbox and active thread messages automatically after reconnect
  useEffect(() => {
    if (!isAuthenticated) {
      wasOfflineRef.current = false;
      return;
    }
    if (!isFullyOnline) {
      wasOfflineRef.current = true;
      return;
    }
    if (wasOfflineRef.current) {
      wasOfflineRef.current = false;
      void loadInboxAndFollowing(true);
      if (selectedConvIdRef.current) {
        void loadMessagesForConversation(selectedConvIdRef.current, true);
      }
    }
  }, [isAuthenticated, isFullyOnline, loadInboxAndFollowing, loadMessagesForConversation]);

  // Load messages when active conversation changes
  useEffect(() => {
    if (!isAuthenticated || !selectedConvId) {
      setMessages([]);
      setShowMembersDrawer(false);
      return;
    }
    setShowMembersDrawer(false);
    void loadMessagesForConversation(selectedConvId, false);
  }, [isAuthenticated, selectedConvId, loadMessagesForConversation]);

  // Keep newest message in view
  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, selectedConvId]);

  const activeConversation = useMemo(
    () => conversations.find((conv) => conv.id === selectedConvId) ?? null,
    [conversations, selectedConvId]
  );

  const totalUnread = useMemo(
    () => conversations.reduce((sum, conv) => sum + (conv.unreadCount > 0 ? conv.unreadCount : 0), 0),
    [conversations]
  );

  const filteredConversations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (inboxFilter === 'UNREAD' && conv.unreadCount <= 0) return false;
      if (!query) return true;
      const title = resolveConversationTitle(
        conv,
        userId,
        t('communityMessenger.groupBadge')
      ).toLowerCase();
      if (title.includes(query)) return true;
      if ((conv.lastMessageBody ?? '').toLowerCase().includes(query)) return true;
      return conv.members.some(
        (member) =>
          member.fullName.toLowerCase().includes(query) ||
          member.username.toLowerCase().includes(query)
      );
    });
  }, [conversations, inboxFilter, searchQuery, t, userId]);

  const inviteableContacts = useMemo(() => {
    const query = groupSearch.trim().toLowerCase();
    return following
      .filter((contact) => contact.id !== userId)
      .filter((contact) => {
        if (!query) return true;
        return (
          contact.fullName.toLowerCase().includes(query) ||
          contact.username.toLowerCase().includes(query) ||
          (contact.city ?? '').toLowerCase().includes(query)
        );
      });
  }, [following, groupSearch, userId]);

  const upsertAndSelectConversation = useCallback((conv: CommunityConversationSummary) => {
    setConversations((prev) =>
      sortConversations([conv, ...prev.filter((item) => item.id !== conv.id)])
    );
    setSelectedConvId(conv.id);
    setMobileView('THREAD');
    setShowCreateGroup(false);
  }, []);

  const handleSelectConversation = useCallback((convId: string) => {
    setSelectedConvId(convId);
    setMobileView('THREAD');
    setShowCreateGroup(false);
    setThreadError(null);
  }, []);

  const handleStartDirectChat = useCallback(
    async (contact: ChatContact) => {
      if (!isAuthenticated || startingDirectUserId) return;
      const existingDirect = conversations.find(
        (conv) =>
          conv.type === 'DIRECT' && conv.members.some((member) => member.id === contact.id)
      );
      if (existingDirect) {
        handleSelectConversation(existingDirect.id);
        return;
      }
      if (!isFullyOnline) {
        setInboxError(
          isBrowserOnline
            ? t('communityMessenger.offlineSocketNotice')
            : t('communityMessenger.offlineNetworkNotice')
        );
        return;
      }

      setStartingDirectUserId(contact.id);
      setInboxError(null);
      try {
        const created = await communityChatApi.startDirectConversation({
          recipientUserId: contact.id,
        });
        upsertAndSelectConversation(created);
      } catch (err) {
        setInboxError(
          err instanceof Error && err.message
            ? err.message
            : t('communityMessenger.startDirectErrorFallback')
        );
      } finally {
        setStartingDirectUserId(null);
      }
    },
    [
      conversations,
      handleSelectConversation,
      isAuthenticated,
      isBrowserOnline,
      isFullyOnline,
      startingDirectUserId,
      t,
      upsertAndSelectConversation,
    ]
  );

  const handleToggleGroupMember = useCallback((contactId: string) => {
    setSelectedMemberIds((prev) =>
      prev.includes(contactId) ? prev.filter((id) => id !== contactId) : [...prev, contactId]
    );
    setCreateGroupError(null);
  }, []);

  const handleCreateGroupSubmit = useCallback(
    async (event: FormEvent) => {
      event.preventDefault();
      if (!isAuthenticated || creatingGroup) return;
      if (!isFullyOnline) {
        setCreateGroupError(
          isBrowserOnline
            ? t('communityMessenger.offlineSocketNotice')
            : t('communityMessenger.offlineNetworkNotice')
        );
        return;
      }
      const trimmedName = groupName.trim();
      const memberUserIds = selectedMemberIds.filter((id) => id !== userId);
      if (!trimmedName) {
        setCreateGroupError(t('communityMessenger.createGroup.nameRequired'));
        return;
      }
      if (memberUserIds.length < 2) {
        setCreateGroupError(t('communityMessenger.createGroup.membersRequired'));
        return;
      }

      setCreatingGroup(true);
      setCreateGroupError(null);
      try {
        const created = await communityChatApi.createGroupConversation({
          name: trimmedName,
          memberUserIds,
        });
        setGroupName('');
        setGroupSearch('');
        setSelectedMemberIds([]);
        upsertAndSelectConversation(created);
      } catch (err) {
        setCreateGroupError(
          err instanceof Error && err.message
            ? err.message
            : t('communityMessenger.createGroup.errorFallback')
        );
      } finally {
        setCreatingGroup(false);
      }
    },
    [
      creatingGroup,
      groupName,
      isAuthenticated,
      isBrowserOnline,
      isFullyOnline,
      selectedMemberIds,
      t,
      upsertAndSelectConversation,
      userId,
    ]
  );

  const handleDraftChange = useCallback(
    (value: string) => {
      setDraft(value);
      if (!selectedConvId || !isFullyOnline) return;
      emitTyping(selectedConvId, value.trim().length > 0);
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      if (value.trim().length > 0) {
        typingTimerRef.current = window.setTimeout(() => {
          emitTyping(selectedConvId, false);
        }, 2200);
      }
    },
    [emitTyping, isFullyOnline, selectedConvId]
  );

  const submitMessage = useCallback(async () => {
    if (!isAuthenticated || !selectedConvId || !isFullyOnline || sending) return;
    const body = draft.trim();
    if (!body) return;

    setSending(true);
    setThreadError(null);
    emitTyping(selectedConvId, false);

    try {
      const sent = await communityChatApi.sendMessage(selectedConvId, { body });
      if (sent?.id?.id) seenMessageIdsRef.current.add(sent.id.id);
      setMessages((prev) => {
        if (prev.some((m) => m.id.id === sent.id.id)) return prev;
        return [...prev, sent];
      });
      setConversations((prev) => {
        const existing = prev.find((c) => c.id === selectedConvId);
        if (!existing) return prev;
        const updated: CommunityConversationSummary = {
          ...existing,
          lastMessageAt: sent.id.createdAt,
          lastMessageBody: sent.body,
          unreadCount: 0,
        };
        return sortConversations([updated, ...prev.filter((c) => c.id !== selectedConvId)]);
      });
      setDraft('');
    } catch (err) {
      setThreadError(
        err instanceof Error && err.message
          ? err.message
          : t('communityMessenger.sendErrorFallback')
      );
    } finally {
      setSending(false);
    }
  }, [draft, emitTyping, isAuthenticated, isFullyOnline, selectedConvId, sending, t]);

  const handleComposerSubmit = useCallback(
    (event: FormEvent) => {
      event.preventDefault();
      void submitMessage();
    },
    [submitMessage]
  );

  const handleComposerKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        void submitMessage();
      }
    },
    [submitMessage]
  );

  // Guest / signed-out state
  if (!isAuthenticated) {
    return (
      <div className="flex min-h-[420px] flex-col items-center justify-center bg-[#F4F8F4]/70 px-6 py-12 text-center">
        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-[#16422C] text-[#E7F7D4] shadow-sm">
          <Users className="h-6 w-6" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-base font-bold text-[#0F172A]">
          {t('communityMessenger.guestTitle')}
        </h2>
        <p className="mt-2 max-w-md text-xs leading-relaxed text-neutral-600">
          {t('communityMessenger.guestBody')}
        </p>
      </div>
    );
  }

  const activePeer = activeConversation
    ? resolveDirectPeer(activeConversation, userId)
    : null;
  const activeTitle = activeConversation
    ? resolveConversationTitle(activeConversation, userId, t('communityMessenger.groupBadge'))
    : '';
  const activePeerOnline = Boolean(
    isFullyOnline && activePeer && onlineUserIds.has(activePeer.id)
  );
  const activeTyping =
    selectedConvId && isFullyOnline ? typingByConv[selectedConvId] : null;
  const showTypingIndicator = Boolean(activeTyping && activeTyping.userId !== userId);

  return (
    <div className="flex h-[min(76dvh,640px)] min-h-[460px] flex-col bg-white text-[#0F172A]">
      {/* Top Status & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200/80 bg-[#F4F8F4] px-3.5 py-2.5 sm:px-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="truncate text-sm font-bold text-[#0F172A]">
              {t('communityMessenger.title')}
            </h2>
            <span
              role="status"
              aria-live="polite"
              aria-label={
                isFullyOnline
                  ? t('communityMessenger.statusOnlineAria')
                  : t('communityMessenger.statusOfflineAria')
              }
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                isFullyOnline
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border border-amber-200 bg-amber-50 text-amber-800'
              }`}
            >
              {isFullyOnline ? (
                <>
                  <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
                  <Wifi className="h-3 w-3" aria-hidden="true" />
                  <span>{t('communityMessenger.statusOnline')}</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  <span>{t('communityMessenger.statusOffline')}</span>
                </>
              )}
            </span>
          </div>
          <p className="hidden truncate text-[11px] text-neutral-600 sm:block">
            {t('communityMessenger.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!isFullyOnline}
            onClick={() => {
              setCreateGroupError(null);
              setShowCreateGroup((prev) => !prev);
            }}
            className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#16422C] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1E583B] disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C]"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t('communityMessenger.newGroupBtn')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              void loadInboxAndFollowing(false);
              if (selectedConvId) {
                void loadMessagesForConversation(selectedConvId, false);
              }
            }}
            aria-label={t('communityMessenger.refreshAria')}
            className="grid h-9 w-9 cursor-pointer place-items-center rounded-full border border-neutral-200 bg-white text-[#16422C] transition hover:bg-[#E7F7D4]/60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C]"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${loadingInbox || loadingMessages ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Offline Reconnect Banner (never claims messages queue offline) */}
      {!isFullyOnline && (
        <div
          role="status"
          aria-live="polite"
          className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-3.5 py-2 text-xs text-amber-900 sm:px-5"
        >
          <WifiOff className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
          <p className="leading-snug">
            {isBrowserOnline
              ? t('communityMessenger.offlineSocketNotice')
              : t('communityMessenger.offlineNetworkNotice')}
          </p>
        </div>
      )}

      {/* Create Group Flow Overlay / Panel */}
      {showCreateGroup ? (
        <form
          onSubmit={handleCreateGroupSubmit}
          className="flex min-h-0 flex-1 flex-col bg-white p-4 sm:p-5"
        >
          <div className="flex items-start justify-between gap-3 border-b border-neutral-200/80 pb-3">
            <div>
              <h3 className="text-sm font-bold text-[#0F172A]">
                {t('communityMessenger.createGroup.title')}
              </h3>
              <p className="mt-0.5 text-xs text-neutral-500">
                {t('communityMessenger.createGroup.subtitle')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreateGroup(false)}
              aria-label={t('communityMessenger.createGroup.closeAria')}
              className="grid h-8 w-8 cursor-pointer place-items-center rounded-full border border-neutral-200 text-neutral-600 hover:bg-neutral-100"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 space-y-3 overflow-y-auto pr-0.5 flex-1">
            <div>
              <label
                htmlFor="community-group-name"
                className="block text-xs font-semibold text-[#0F172A]"
              >
                {t('communityMessenger.createGroup.nameLabel')}
              </label>
              <input
                id="community-group-name"
                type="text"
                maxLength={80}
                value={groupName}
                onChange={(e) => {
                  setGroupName(e.target.value);
                  setCreateGroupError(null);
                }}
                placeholder={t('communityMessenger.createGroup.namePlaceholder')}
                className="mt-1.5 w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-[#0F172A] placeholder:text-neutral-400 focus:border-[#16422C] focus:outline-none"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#0F172A]">
                  {t('communityMessenger.createGroup.membersLabel', {
                    count: selectedMemberIds.length,
                  })}
                </span>
              </div>

              {selectedMemberIds.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {selectedMemberIds.map((memberId) => {
                    const contact = following.find((c) => c.id === memberId);
                    if (!contact) return null;
                    return (
                      <span
                        key={memberId}
                        className="inline-flex items-center gap-1 rounded-full bg-[#E7F7D4] px-2.5 py-1 text-[11px] font-semibold text-[#0B2217]"
                      >
                        <span className="max-w-[140px] truncate">
                          {contact.fullName || contact.username}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleGroupMember(memberId)}
                          className="cursor-pointer rounded-full p-0.5 hover:bg-[#16422C]/15"
                          aria-label={contact.fullName || contact.username}
                        >
                          <X className="h-3 w-3" aria-hidden="true" />
                        </button>
                      </span>
                    );
                  })}
                </div>
              )}

              {following.filter((c) => c.id !== userId).length === 0 ? (
                <div className="mt-2 rounded-2xl border border-dashed border-neutral-200 bg-[#F4F8F4]/70 p-4 text-xs text-neutral-600">
                  {t('communityMessenger.createGroup.noFollowing')}
                </div>
              ) : (
                <>
                  <div className="relative mt-2">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={groupSearch}
                      onChange={(e) => setGroupSearch(e.target.value)}
                      placeholder={t('communityMessenger.createGroup.searchPlaceholder')}
                      className="w-full rounded-xl border border-neutral-200 bg-[#F8FAF8] py-2 pr-3 pl-8 text-xs text-[#0F172A] placeholder:text-neutral-400 focus:border-[#16422C] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="mt-2 max-h-52 space-y-1 overflow-y-auto rounded-2xl border border-neutral-200/80 p-1.5">
                    {inviteableContacts.length === 0 ? (
                      <p className="p-3 text-center text-xs text-neutral-500">
                        {t('communityMessenger.createGroup.noMatches')}
                      </p>
                    ) : (
                      inviteableContacts.map((contact) => {
                        const checked = selectedMemberIds.includes(contact.id);
                        return (
                          <label
                            key={contact.id}
                            className={`flex cursor-pointer items-center justify-between gap-2.5 rounded-xl px-2.5 py-2 transition ${
                              checked
                                ? 'bg-[#E7F7D4]/70 text-[#0B2217]'
                                : 'hover:bg-neutral-50'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2.5">
                              <ContactAvatar
                                name={contact.fullName || contact.username}
                                avatarUrl={contact.avatarUrl}
                                size="sm"
                                online={isFullyOnline && onlineUserIds.has(contact.id)}
                              />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-semibold text-[#0F172A]">
                                  {contact.fullName || contact.username}
                                </p>
                                <p className="truncate text-[11px] text-neutral-500">
                                  @{contact.username}
                                  {contact.city ? ` · ${contact.city}` : ''}
                                </p>
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => handleToggleGroupMember(contact.id)}
                              className="sr-only"
                            />
                            <span
                              aria-hidden="true"
                              className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border transition ${
                                checked
                                  ? 'border-[#16422C] bg-[#16422C] text-white'
                                  : 'border-neutral-300 bg-white'
                              }`}
                            >
                              {checked && <Check className="h-3 w-3" />}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </>
              )}
            </div>

            {createGroupError && (
              <p
                role="alert"
                className="flex items-center gap-1.5 rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700"
              >
                <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{createGroupError}</span>
              </p>
            )}
          </div>

          <div className="mt-3 flex items-center justify-end gap-2 border-t border-neutral-200/80 pt-3">
            <button
              type="button"
              onClick={() => setShowCreateGroup(false)}
              className="min-h-9 cursor-pointer rounded-full border border-neutral-200 bg-white px-4 py-1.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              {t('communityMessenger.createGroup.cancelBtn')}
            </button>
            <button
              type="submit"
              disabled={
                !isFullyOnline ||
                creatingGroup ||
                !groupName.trim() ||
                selectedMemberIds.length < 2
              }
              className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#16422C] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1E583B] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {creatingGroup && (
                <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              )}
              <span>
                {creatingGroup
                  ? t('communityMessenger.createGroup.creatingBtn')
                  : t('communityMessenger.createGroup.submitBtn')}
              </span>
            </button>
          </div>
        </form>
      ) : (
        /* Main 2-Pane Responsive Messenger Layout */
        <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[310px_minmax(0,1fr)]">
          {/* Left Rail: Following Strip + Compact Inbox */}
          <aside
            className={`min-h-0 flex-col border-r border-neutral-200/80 bg-[#FAFDF9] ${
              mobileView === 'THREAD' ? 'hidden md:flex' : 'flex'
            }`}
          >
            {/* Following Contacts Horizontal Strip */}
            <div className="border-b border-neutral-200/80 px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold tracking-wide text-[#16422C] uppercase">
                  {t('communityMessenger.followingHeading')}
                </span>
                <span className="rounded-full bg-[#E7F7D4] px-2 py-0.5 text-[10px] font-bold text-[#0B2217] tabular-nums">
                  {following.length}
                </span>
              </div>

              {following.length === 0 ? (
                <p className="mt-2 text-[11px] leading-relaxed text-neutral-500">
                  {t('communityMessenger.followingEmpty')}
                </p>
              ) : (
                <div className="mt-2 flex gap-2.5 overflow-x-auto pb-1">
                  {following.map((contact) => {
                    const displayName = contact.fullName || contact.username;
                    const busy = startingDirectUserId === contact.id;
                    return (
                      <button
                        key={contact.id}
                        type="button"
                        disabled={Boolean(startingDirectUserId)}
                        onClick={() => void handleStartDirectChat(contact)}
                        aria-label={t('communityMessenger.startDirectAria', { name: displayName })}
                        className="group flex w-14 shrink-0 cursor-pointer flex-col items-center gap-1 text-center disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C]"
                      >
                        <div className="relative rounded-full p-0.5 ring-2 ring-[#16422C]/20 transition group-hover:ring-[#16422C]">
                          <ContactAvatar
                            name={displayName}
                            avatarUrl={contact.avatarUrl}
                            size="md"
                            online={isFullyOnline && onlineUserIds.has(contact.id)}
                          />
                          {busy && (
                            <span className="absolute inset-0 grid place-items-center rounded-full bg-white/75">
                              <LoaderCircle
                                className="h-4 w-4 animate-spin text-[#16422C]"
                                aria-hidden="true"
                              />
                            </span>
                          )}
                        </div>
                        <span className="w-full truncate text-[10.5px] font-medium text-[#0F172A]">
                          {displayName}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Search & Unread Filter */}
            <div className="space-y-2 border-b border-neutral-200/80 px-3 py-2.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label={t('communityMessenger.searchAria')}
                  placeholder={t('communityMessenger.searchPlaceholder')}
                  className="w-full rounded-full border border-neutral-200 bg-white py-1.5 pr-3 pl-8 text-xs text-[#0F172A] placeholder:text-neutral-400 focus:border-[#16422C] focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setInboxFilter('ALL')}
                  className={`cursor-pointer rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    inboxFilter === 'ALL'
                      ? 'bg-[#16422C] text-white'
                      : 'border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50'
                  }`}
                >
                  {t('communityMessenger.filterAll')}
                </button>
                <button
                  type="button"
                  onClick={() => setInboxFilter('UNREAD')}
                  className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                    inboxFilter === 'UNREAD'
                      ? 'bg-[#16422C] text-white'
                      : 'border border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50'
                  }`}
                >
                  <span>{t('communityMessenger.filterUnread')}</span>
                  {totalUnread > 0 && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                        inboxFilter === 'UNREAD'
                          ? 'bg-[#E7F7D4] text-[#0B2217]'
                          : 'bg-[#16422C] text-white'
                      }`}
                    >
                      {totalUnread > 99 ? '99+' : totalUnread}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Inbox Error */}
            {inboxError && (
              <div
                role="alert"
                className="mx-3 mt-2 flex items-start gap-1.5 rounded-xl bg-rose-50 px-2.5 py-2 text-[11px] font-medium text-rose-700"
              >
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{inboxError}</span>
              </div>
            )}

            {/* Conversations List */}
            <div className="min-h-0 flex-1 overflow-y-auto p-2 space-y-1">
              {loadingInbox && conversations.length === 0 ? (
                <div
                  role="status"
                  className="flex items-center justify-center gap-2 py-10 text-xs text-neutral-500"
                >
                  <LoaderCircle className="h-4 w-4 animate-spin text-[#16422C]" aria-hidden="true" />
                  <span>{t('communityMessenger.inboxLoading')}</span>
                </div>
              ) : filteredConversations.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-neutral-200 bg-white/80 p-4 text-center text-xs leading-relaxed text-neutral-500">
                  {conversations.length === 0
                    ? t('communityMessenger.inboxEmpty')
                    : t('communityMessenger.inboxFilterEmpty')}
                </div>
              ) : (
                filteredConversations.map((conv) => {
                  const selected = conv.id === selectedConvId;
                  const peer = resolveDirectPeer(conv, userId);
                  const title = resolveConversationTitle(
                    conv,
                    userId,
                    t('communityMessenger.groupBadge')
                  );
                  const hasUnread = conv.unreadCount > 0;
                  const peerOnline = Boolean(
                    isFullyOnline && peer && onlineUserIds.has(peer.id)
                  );
                  const timestamp = formatThreadTimestamp(conv.lastMessageAt || conv.createdAt);

                  return (
                    <button
                      key={conv.id}
                      type="button"
                      onClick={() => handleSelectConversation(conv.id)}
                      className={`flex w-full cursor-pointer items-center gap-2.5 rounded-2xl px-2.5 py-2.5 text-left transition focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#16422C] ${
                        selected
                          ? 'bg-[#E7F7D4]/85 ring-1 ring-[#16422C]/25'
                          : 'hover:bg-white'
                      }`}
                    >
                      {conv.type === 'GROUP' ? (
                        <div
                          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#16422C] text-[#E7F7D4]"
                          aria-hidden="true"
                        >
                          <Users className="h-4 w-4" />
                        </div>
                      ) : (
                        <ContactAvatar
                          name={title}
                          avatarUrl={peer?.avatarUrl}
                          size="md"
                          online={peerOnline}
                        />
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={`truncate text-xs ${
                                hasUnread ? 'font-bold text-[#0F172A]' : 'font-semibold text-[#0F172A]'
                              }`}
                            >
                              {title}
                            </span>
                            {conv.type === 'GROUP' && (
                              <span className="shrink-0 rounded-full bg-[#16422C]/10 px-1.5 py-0.5 text-[9.5px] font-bold text-[#16422C]">
                                {t('communityMessenger.groupBadge')}
                              </span>
                            )}
                          </div>
                          {timestamp && (
                            <span className="shrink-0 text-[10px] text-neutral-400 tabular-nums">
                              {timestamp}
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          <p
                            className={`truncate text-[11px] ${
                              hasUnread
                                ? 'font-semibold text-[#16422C]'
                                : 'text-neutral-500'
                            }`}
                          >
                            {conv.lastMessageBody?.trim()
                              ? conv.lastMessageBody
                              : t('communityMessenger.noMessagesYet')}
                          </p>
                          {hasUnread && (
                            <span
                              aria-label={t('communityMessenger.unreadAria', {
                                count: conv.unreadCount,
                              })}
                              className="grid min-w-5 shrink-0 place-items-center rounded-full bg-[#16422C] px-1.5 py-0.5 text-[10px] font-bold text-[#E7F7D4] tabular-nums"
                            >
                              {conv.unreadCount > 99 ? '99+' : conv.unreadCount}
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

          {/* Right Pane: Selected Thread View */}
          <section
            className={`min-h-0 flex-col bg-white ${
              mobileView === 'INBOX' ? 'hidden md:flex' : 'flex'
            }`}
          >
            {!activeConversation ? (
              <div className="flex flex-1 flex-col items-center justify-center bg-[#F4F8F4]/35 px-6 text-center">
                <div className="grid h-12 w-12 place-items-center rounded-2xl bg-[#E7F7D4] text-[#16422C]">
                  <MessageCircle className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="mt-3 max-w-xs text-xs leading-relaxed text-neutral-600">
                  {t('communityMessenger.selectThreadPrompt')}
                </p>
              </div>
            ) : (
              <>
                {/* Thread Header */}
                <div className="flex items-center justify-between gap-2 border-b border-neutral-200/80 bg-white px-3.5 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setMobileView('INBOX')}
                      className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-neutral-200 px-2.5 text-xs font-semibold text-[#16422C] hover:bg-[#F4F8F4] md:hidden"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('communityMessenger.backToInbox')}</span>
                    </button>

                    {activeConversation.type === 'GROUP' ? (
                      <div
                        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#16422C] text-[#E7F7D4]"
                        aria-hidden="true"
                      >
                        <Users className="h-4 w-4" />
                      </div>
                    ) : (
                      <ContactAvatar
                        name={activeTitle}
                        avatarUrl={activePeer?.avatarUrl}
                        size="sm"
                        online={activePeerOnline}
                      />
                    )}

                    <div className="min-w-0">
                      <h3 className="truncate text-xs font-bold text-[#0F172A] sm:text-sm">
                        {activeTitle}
                      </h3>
                      <p className="truncate text-[11px] text-neutral-500">
                        {activeConversation.type === 'GROUP'
                          ? t('communityMessenger.memberCount', {
                              count: activeConversation.members.length,
                            })
                          : activePeerOnline
                            ? t('communityMessenger.peerOnline')
                            : activePeer?.username
                              ? `@${activePeer.username}`
                              : t('communityMessenger.directSubtitle')}
                      </p>
                    </div>
                  </div>

                  {activeConversation.type === 'GROUP' && (
                    <button
                      type="button"
                      aria-expanded={showMembersDrawer}
                      onClick={() => setShowMembersDrawer((prev) => !prev)}
                      className="shrink-0 cursor-pointer rounded-full border border-[#16422C]/20 bg-[#F4F8F4] px-2.5 py-1 text-[11px] font-semibold text-[#16422C] hover:bg-[#E7F7D4]"
                    >
                      {t('communityMessenger.membersBtn', {
                        count: activeConversation.members.length,
                      })}
                    </button>
                  )}
                </div>

                {/* Optional Group Members Strip */}
                {activeConversation.type === 'GROUP' && showMembersDrawer && (
                  <div className="flex flex-wrap gap-1.5 border-b border-neutral-200/80 bg-[#F4F8F4]/70 px-3.5 py-2">
                    {activeConversation.members.map((member) => (
                      <span
                        key={member.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-medium text-[#0F172A]"
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            isFullyOnline && onlineUserIds.has(member.id)
                              ? 'bg-emerald-500'
                              : 'bg-neutral-300'
                          }`}
                          aria-hidden="true"
                        />
                        <span>
                          {member.id === userId
                            ? t('communityMessenger.youLabel')
                            : member.fullName || member.username}
                        </span>
                      </span>
                    ))}
                  </div>
                )}

                {/* Messages Feed */}
                <div
                  role="log"
                  aria-live="polite"
                  className="min-h-0 flex-1 space-y-2.5 overflow-y-auto bg-[#F8FAF8] px-3.5 py-3.5"
                >
                  {loadingMessages && messages.length === 0 ? (
                    <div
                      role="status"
                      className="flex items-center justify-center gap-2 py-12 text-xs text-neutral-500"
                    >
                      <LoaderCircle
                        className="h-4 w-4 animate-spin text-[#16422C]"
                        aria-hidden="true"
                      />
                      <span>{t('communityMessenger.messagesLoading')}</span>
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="mx-auto my-10 max-w-xs rounded-2xl border border-dashed border-neutral-200 bg-white p-4 text-center text-xs leading-relaxed text-neutral-500">
                      {t('communityMessenger.messagesEmpty')}
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const mine = msg.senderUserId === userId;
                      return (
                        <div
                          key={msg.id.id}
                          className={`flex items-end gap-2 ${
                            mine ? 'justify-end' : 'justify-start'
                          }`}
                        >
                          {!mine && (
                            <ContactAvatar
                              name={msg.senderName}
                              avatarUrl={msg.senderAvatarUrl}
                              size="sm"
                            />
                          )}

                          <div
                            className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-xs leading-relaxed shadow-2xs ${
                              mine
                                ? 'rounded-br-sm bg-[#16422C] text-white'
                                : 'rounded-bl-sm border border-neutral-200/90 bg-white text-[#0F172A]'
                            }`}
                          >
                            {!mine && activeConversation.type === 'GROUP' && (
                              <p className="mb-0.5 text-[10.5px] font-bold text-[#16422C]">
                                {msg.senderName}
                              </p>
                            )}
                            <p className="whitespace-pre-wrap break-words">{msg.body}</p>
                            <div
                              className={`mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                                mine ? 'text-[#E7F7D4]/85' : 'text-neutral-400'
                              }`}
                            >
                              <span>{formatMessageClock(msg.id.createdAt)}</span>
                              {mine && (
                                <>
                                  <CheckCheck className="h-3 w-3" aria-hidden="true" />
                                  <span className="sr-only">
                                    {t('communityMessenger.sentLabel')}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}

                  {showTypingIndicator && activeTyping && (
                    <div className="flex items-center gap-2 text-[11px] font-medium text-[#16422C]">
                      <span>
                        {t('communityMessenger.typingIndicator', { name: activeTyping.fullName })}
                      </span>
                    </div>
                  )}

                  <div ref={feedEndRef} />
                </div>

                {/* Thread Error Alert */}
                {threadError && (
                  <div
                    role="alert"
                    className="flex items-center gap-1.5 border-t border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700"
                  >
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>{threadError}</span>
                  </div>
                )}

                {/* Composer */}
                <form
                  onSubmit={handleComposerSubmit}
                  className="border-t border-neutral-200/80 bg-white p-2.5 sm:p-3"
                >
                  {!isFullyOnline && (
                    <p className="mb-1.5 text-[11px] font-medium text-amber-800">
                      {t('communityMessenger.sendDisabledOfflineHint')}
                    </p>
                  )}
                  <div className="flex items-end gap-2">
                    <label htmlFor="community-messenger-input" className="sr-only">
                      {t('communityMessenger.composerLabel')}
                    </label>
                    <textarea
                      id="community-messenger-input"
                      rows={1}
                      maxLength={2000}
                      value={draft}
                      disabled={!isFullyOnline || sending}
                      onChange={(e) => handleDraftChange(e.target.value)}
                      onKeyDown={handleComposerKeyDown}
                      placeholder={
                        isFullyOnline
                          ? t('communityMessenger.composerPlaceholder')
                          : t('communityMessenger.composerOfflinePlaceholder')
                      }
                      className="max-h-28 min-h-10 flex-1 resize-none rounded-2xl border border-neutral-200 bg-[#F8FAF8] px-3.5 py-2.5 text-xs text-[#0F172A] placeholder:text-neutral-400 focus:border-[#16422C] focus:bg-white focus:outline-none disabled:cursor-not-allowed disabled:bg-neutral-100 disabled:text-neutral-500"
                    />
                    <button
                      type="submit"
                      disabled={!isFullyOnline || sending || !draft.trim()}
                      className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#16422C] px-4 text-xs font-semibold text-white transition hover:bg-[#1E583B] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#16422C]"
                    >
                      {sending ? (
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span className="hidden sm:inline">
                        {sending
                          ? t('communityMessenger.sendingBtn')
                          : t('communityMessenger.sendBtn')}
                      </span>
                    </button>
                  </div>
                </form>
              </>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
