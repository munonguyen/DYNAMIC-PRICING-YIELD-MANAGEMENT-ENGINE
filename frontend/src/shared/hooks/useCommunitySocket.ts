import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import i18n from '@shared/i18n';
import type {
  CommunityCommentItem,
  CommunityPostItem,
  CommunityReactionType,
  UserCommunitySafety,
} from '@shared/types/marketplace';

export interface ReactionUpdateEvent {
  postId: string;
  likeCount: number;
  fireCount: number;
  loveCount: number;
  hahaCount?: number;
  wowCount?: number;
  sadCount?: number;
  angryCount?: number;
  viewerReaction?: CommunityReactionType | null;
}

export interface CommentCreatedEvent {
  postId: string;
  comment: CommunityCommentItem;
  commentCount: number;
}

interface UseCommunitySocketOptions {
  token?: string | null;
  enabled?: boolean;
  joinedPostIds?: string[];
  onPostApproved?: (post: CommunityPostItem) => void;
  onPostUpdated?: (post: CommunityPostItem) => void;
  onPostRemoved?: (payload: { postId: string; status?: string; note?: string }) => void;
  onCommentCreated?: (event: CommentCreatedEvent) => void;
  onCommentRemoved?: (payload: { postId: string; commentId: string }) => void;
  onReactionUpdated?: (event: ReactionUpdateEvent) => void;
  onModQueueUpdated?: (payload: { type?: string }) => void;
  onSafetyUpdated?: (safety: UserCommunitySafety) => void;
}

export function useCommunitySocket({
  token,
  enabled = true,
  joinedPostIds = [],
  onPostApproved,
  onPostUpdated,
  onPostRemoved,
  onCommentCreated,
  onCommentRemoved,
  onReactionUpdated,
  onModQueueUpdated,
  onSafetyUpdated,
}: UseCommunitySocketOptions) {
  const socketRef = useRef<Socket | null>(null);
  const joinedSetRef = useRef<Set<string>>(new Set());

  const callbacksRef = useRef({
    onPostApproved,
    onPostUpdated,
    onPostRemoved,
    onCommentCreated,
    onCommentRemoved,
    onReactionUpdated,
    onModQueueUpdated,
    onSafetyUpdated,
  });
  callbacksRef.current = {
    onPostApproved,
    onPostUpdated,
    onPostRemoved,
    onCommentCreated,
    onCommentRemoved,
    onReactionUpdated,
    onModQueueUpdated,
    onSafetyUpdated,
  };

  const [connected, setConnected] = useState(false);
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [typingByPost, setTypingByPost] = useState<Record<string, string | null>>({});
  const typingTimersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    if (!enabled) {
      setConnected(false);
      return;
    }

    const socket = io({
      path: '/socket.io',
      auth: token ? { token } : { guestCommunity: true },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelay: 1200,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      socket.emit('community:join_feed');
      for (const pid of joinedSetRef.current) {
        socket.emit('community:join_post', { postId: pid });
      }
    });

    socket.on('disconnect', () => setConnected(false));
    socket.on('connect_error', () => setConnected(false));

    socket.on('community:online_count', (payload: { onlineCount?: number }) => {
      if (typeof payload?.onlineCount === 'number' && payload.onlineCount > 0) {
        setOnlineCount(payload.onlineCount);
      }
    });

    socket.on('community:post_approved', (payload: { post?: CommunityPostItem }) => {
      if (payload?.post) callbacksRef.current.onPostApproved?.(payload.post);
    });

    socket.on('community:post_updated', (payload: { post?: CommunityPostItem }) => {
      if (payload?.post) callbacksRef.current.onPostUpdated?.(payload.post);
    });

    socket.on('community:post_removed', (payload: { postId: string; status?: string; note?: string }) => {
      if (payload?.postId) callbacksRef.current.onPostRemoved?.(payload);
    });

    socket.on('community:comment_created', (payload: CommentCreatedEvent) => {
      if (payload?.postId) {
        setTypingByPost((prev) => ({ ...prev, [payload.postId]: null }));
        callbacksRef.current.onCommentCreated?.(payload);
      }
    });

    socket.on('community:comment_removed', (payload: { postId: string; commentId: string }) => {
      if (payload?.postId && payload?.commentId) {
        callbacksRef.current.onCommentRemoved?.(payload);
      }
    });

    socket.on('community:reaction_updated', (payload: ReactionUpdateEvent) => {
      if (payload?.postId) callbacksRef.current.onReactionUpdated?.(payload);
    });

    socket.on('mod:queue_updated', (payload: { type?: string }) => {
      callbacksRef.current.onModQueueUpdated?.(payload ?? {});
    });

    socket.on('community:safety_updated', (payload: UserCommunitySafety) => {
      callbacksRef.current.onSafetyUpdated?.(payload);
    });

    socket.on(
      'community:typing',
      (payload: { postId?: string; fullName?: string; isTyping?: boolean }) => {
        const postId = payload?.postId;
        if (!postId) return;
        if (typingTimersRef.current[postId]) {
          window.clearTimeout(typingTimersRef.current[postId]);
        }
        if (!payload.isTyping) {
          setTypingByPost((prev) => ({ ...prev, [postId]: null }));
          return;
        }
        setTypingByPost((prev) => ({
          ...prev,
          [postId]: payload.fullName || i18n.t('common.typingCommentIndicator'),
        }));
        typingTimersRef.current[postId] = window.setTimeout(() => {
          setTypingByPost((prev) => ({ ...prev, [postId]: null }));
        }, 3200);
      }
    );

    return () => {
      Object.values(typingTimersRef.current).forEach((t) => window.clearTimeout(t));
      typingTimersRef.current = {};
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [enabled, token]);

  useEffect(() => {
    const nextSet = new Set(joinedPostIds);
    const socket = socketRef.current;

    for (const oldId of joinedSetRef.current) {
      if (!nextSet.has(oldId) && socket?.connected) {
        socket.emit('community:leave_post', { postId: oldId });
      }
    }
    for (const newId of nextSet) {
      if (!joinedSetRef.current.has(newId) && socket?.connected) {
        socket.emit('community:join_post', { postId: newId });
      }
    }
    joinedSetRef.current = nextSet;
  }, [joinedPostIds, connected]);

  const emitCommentTyping = useCallback((postId: string, isTyping: boolean) => {
    const socket = socketRef.current;
    if (!socket || !socket.connected || !postId) return;
    socket.emit('community:typing', { postId, isTyping });
  }, []);

  return {
    connected,
    onlineCount,
    typingByPost,
    emitCommentTyping,
  };
}

