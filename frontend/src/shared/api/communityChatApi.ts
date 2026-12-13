import i18n from '@shared/i18n';
import { marketplaceApi } from './marketplaceApi';
import { ApiRequestError, parseApiError } from '@shared/utils/systemMessages';
import type {
  ChatContact,
  CommunityChatMessage,
  CommunityConversationSummary,
  CreateDirectChatPayload,
  CreateGroupChatPayload,
  FollowToggleResponse,
  SendCommunityMessagePayload,
} from '@shared/types/communityChat';

async function request<T>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'DELETE'; body?: object; signal?: AbortSignal } = {}
): Promise<T> {
  const { method = 'GET', body, signal } = options;
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timeout = window.setTimeout(() => controller.abort(), 20000);
  const token = marketplaceApi.getAccessToken();

  try {
    const response = await fetch(`/api/v1/community/${path}`, {
      method,
      headers: {
        'Accept-Language': i18n.language,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (!response.ok) throw await parseApiError(response);
    return (await response.json()) as T;
  } catch (error) {
    if (signal?.aborted || error instanceof ApiRequestError) throw error;
    throw new ApiRequestError(i18n.t('notices.networkError'), 0);
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

export const communityChatApi = {
  listFollowing: (signal?: AbortSignal) =>
    request<ChatContact[]>('chat/following', { method: 'GET', signal }),

  followProfile: (userId: string, signal?: AbortSignal) =>
    request<FollowToggleResponse>(`profiles/${encodeURIComponent(userId)}/follow`, {
      method: 'POST',
      signal,
    }),

  unfollowProfile: (userId: string, signal?: AbortSignal) =>
    request<FollowToggleResponse>(`profiles/${encodeURIComponent(userId)}/follow`, {
      method: 'DELETE',
      signal,
    }),

  listConversations: (signal?: AbortSignal) =>
    request<CommunityConversationSummary[]>('chat/conversations', { method: 'GET', signal }),

  startDirectConversation: (payload: CreateDirectChatPayload, signal?: AbortSignal) =>
    request<CommunityConversationSummary>('chat/direct', {
      method: 'POST',
      body: payload,
      signal,
    }),

  createGroupConversation: (payload: CreateGroupChatPayload, signal?: AbortSignal) =>
    request<CommunityConversationSummary>('chat/groups', {
      method: 'POST',
      body: payload,
      signal,
    }),

  listMessages: (conversationId: string, limit = 50, signal?: AbortSignal) => {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    return request<CommunityChatMessage[]>(
      `chat/conversations/${encodeURIComponent(conversationId)}/messages?limit=${safeLimit}`,
      { method: 'GET', signal }
    );
  },

  sendMessage: (
    conversationId: string,
    payload: SendCommunityMessagePayload,
    signal?: AbortSignal
  ) =>
    request<CommunityChatMessage>(
      `chat/conversations/${encodeURIComponent(conversationId)}/messages`,
      {
        method: 'POST',
        body: payload,
        signal,
      }
    ),
};
