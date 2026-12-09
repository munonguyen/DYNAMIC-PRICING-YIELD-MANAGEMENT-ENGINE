import { useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import i18n from '@/i18n';
import type { VenueMessage } from '@/types/domain';
import { API_BASE_URL } from './apiClient';

function resolveSocketUrl(): string {
  const configured = process.env.EXPO_PUBLIC_SOCKET_URL;
  if (configured && configured.trim().length > 0) {
    return configured.trim().replace(/\/$/, '');
  }
  return new URL(API_BASE_URL).origin;
}

export const SOCKET_SERVER_URL = resolveSocketUrl();

export function useMobileChatSocket(
  accessToken: string | null,
  activeConversationId: string | null,
  onIncomingMessage: (msg: VenueMessage) => void
) {
  const socketRef = useRef<Socket | null>(null);
  const onMessageRef = useRef(onIncomingMessage);
  onMessageRef.current = onIncomingMessage;

  const [connected, setConnected] = useState(false);
  const [typingUser, setTypingUser] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) {
      socketRef.current?.disconnect();
      socketRef.current = null;
      setConnected(false);
      return;
    }

    const socket = io(SOCKET_SERVER_URL, {
      auth: { token: accessToken },
      transports: ['websocket', 'polling'],
      tryAllTransports: true,
      reconnectionAttempts: 5,
    });
    socketRef.current = socket;

    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));
    socket.on('chat:message', (msg: VenueMessage) => {
      onMessageRef.current(msg);
    });
    socket.on(
      'chat:typing',
      (payload: { conversationId?: string; fullName?: string; isTyping?: boolean }) => {
        if (payload?.conversationId && payload.conversationId === activeConversationId) {
          setTypingUser(payload.isTyping ? payload.fullName || i18n.t('chatSocket.typing') : null);
        }
      }
    );

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [accessToken, activeConversationId]);

  useEffect(() => {
    const socket = socketRef.current;
    if (!socket || !connected || !activeConversationId) return;
    socket.emit('chat:join', { conversationId: activeConversationId });
    return () => {
      socket.emit('chat:leave', { conversationId: activeConversationId });
    };
  }, [connected, activeConversationId]);

  const emitTyping = (isTyping: boolean) => {
    if (!socketRef.current || !connected || !activeConversationId) return;
    socketRef.current.emit('chat:typing', { conversationId: activeConversationId, isTyping });
  };

  return { connected, typingUser, emitTyping };
}
