import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { io, type Socket } from 'socket.io-client';
import type { VenueMessage } from '@/types/domain';

function resolveSocketUrl(): string {
  const configured = process.env.EXPO_PUBLIC_SOCKET_URL;
  if (configured?.trim() && (__DEV__ || /^(wss|https):\/\//.test(configured.trim()))) {
    return configured.trim().replace(/\/$/, '');
  }
  if (!__DEV__) return 'https://arenapulse.online';
  const host = Platform.OS === 'android' ? '10.0.2.2' : '127.0.0.1';
  return `http://${host}:18125`;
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
    socket.on('chat:typing', (payload: { conversationId?: string; fullName?: string; isTyping?: boolean }) => {
      if (payload?.conversationId && payload.conversationId === activeConversationId) {
        setTypingUser(payload.isTyping ? payload.fullName || 'Đang nhập…' : null);
      }
    });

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

