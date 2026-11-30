import { useEffect } from 'react';
import { io } from 'socket.io-client';

export const NOTIFICATIONS_UPDATED_EVENT = 'arenapulse:notifications-updated';

export function emitNotificationsUpdated(detail?: Record<string, unknown>) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(NOTIFICATIONS_UPDATED_EVENT, { detail }));
}

/**
 * Subscribes authenticated users to MongoDB notification & announcement pushes over Socket.IO,
 * updating the header badge and notification inbox without polling.
 */
export function useNotificationSocket(token?: string | null) {
  useEffect(() => {
    if (!token) return;

    const socket = io({
      path: '/socket.io',
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionDelay: 1500,
    });

    const handleNotificationPush = (payload: Record<string, unknown>) => {
      emitNotificationsUpdated(payload);
    };

    socket.on('notification:new', handleNotificationPush);
    socket.on('announcement:new', handleNotificationPush);
    socket.on('chat:message', handleNotificationPush);

    return () => {
      socket.off('notification:new', handleNotificationPush);
      socket.off('announcement:new', handleNotificationPush);
      socket.off('chat:message', handleNotificationPush);
      socket.disconnect();
    };
  }, [token]);
}

