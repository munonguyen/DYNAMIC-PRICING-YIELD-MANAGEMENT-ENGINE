import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import i18n from '@shared/i18n';
import type { VenueMessage } from '@shared/api/marketplaceApi';

export interface RealtimeChatMessage extends VenueMessage {
  conversationId: string;
  tenantId?: string;
}

export interface ChatTypingState {
  userId: string;
  fullName: string;
}

interface UseChatSocketOptions {
  token: string | null | undefined;
  activeConversationId?: string | null;
  enabled?: boolean;
  onMessage?: (msg: RealtimeChatMessage) => void;
  onCommunityInboxRefresh?: (conversationId?: string) => void;
}

export function useChatSocket({
  token,
  activeConversationId,
  enabled = true,
  onMessage,
  onCommunityInboxRefresh,
}: UseChatSocketOptions) {
  const socketRef = useRef<Socket | null>(null);
  const onMessageRef = useRef(onMessage);
  onMessageRef.current = onMessage;
  const onCommunityInboxRefreshRef = useRef(onCommunityInboxRefresh);
  onCommunityInboxRefreshRef.current = onCommunityInboxRefresh;

  const [connected, setConnected] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(() => new Set());
  const [typingByConv, setTypingByConv] = useState<Record<string, ChatTypingState | null>>({});
  const typingTimeoutsRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!enabled || !token) {
      setConnected(false);
      return;
    }

    const socket = io({
      path: '/socket.io',
      auth: { token },
      transports: ['websocket', 'polling'],
      tryAllTransports: true,
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1200,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
    });

    socket.on('disconnect', () => {
      setConnected(false);
    });

    socket.on('connect_error', () => {
      setConnected(false);
    });

    socket.on('chat:presence', (payload: { onlineUserIds?: string[] }) => {
      setOnlineUserIds(new Set(payload?.onlineUserIds ?? []));
    });

    socket.on('chat:message', (msg: RealtimeChatMessage) => {
      if (msg?.conversationId) {
        setTypingByConv((prev) => ({ ...prev, [msg.conversationId]: null }));
      }
      onMessageRef.current?.(msg);
    });

    socket.on('community:inbox-refresh', (payload: { conversationId?: string }) => {
      onCommunityInboxRefreshRef.current?.(payload?.conversationId);
    });

    socket.on('chat:typing', (payload: { conversationId?: string; userId?: string; fullName?: string; isTyping?: boolean }) => {
      const convId = payload?.conversationId;
      if (!convId || !payload?.userId) return;
      if (typingTimeoutsRef.current[convId]) {
        window.clearTimeout(typingTimeoutsRef.current[convId]);
      }
      if (!payload.isTyping) {
        setTypingByConv((prev) => ({ ...prev, [convId]: null }));
        return;
      }
      setTypingByConv((prev) => ({
        ...prev,
        [convId]: { userId: payload.userId!, fullName: payload.fullName || i18n.t('common.typingIndicator') },
      }));
      typingTimeoutsRef.current[convId] = window.setTimeout(() => {
        setTypingByConv((prev) => ({ ...prev, [convId]: null }));
      }, 3600);
    });

    return () => {
      Object.values(typingTimeoutsRef.current).forEach((id) => window.clearTimeout(id));
      typingTimeoutsRef.current = {};
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [enabled, token]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !socket.connected || !activeConversationId) return;
    socket.emit('chat:join', { conversationId: activeConversationId });
    return () => {
      socket.emit('chat:leave', { conversationId: activeConversationId });
    };
  }, [activeConversationId, connected]);

  const emitTyping = useCallback((conversationId: string | null | undefined, isTyping: boolean) => {
    const socket = socketRef.current;
    if (!socket || !socket.connected || !conversationId) return;
    socket.emit('chat:typing', { conversationId, isTyping });
  }, []);

  return {
    connected,
    onlineUserIds,
    typingByConv,
    emitTyping,
  };
}

