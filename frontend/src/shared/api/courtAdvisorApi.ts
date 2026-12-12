import i18n from '@shared/i18n';
import { marketplaceApi } from './marketplaceApi';
import { ApiRequestError, parseApiError } from '@shared/utils/systemMessages';
import type { AdvisorMessage, AdvisorReply } from '@shared/types/courtAdvisor';

async function request<T>(path: string, body?: object, signal?: AbortSignal): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timeout = window.setTimeout(() => controller.abort(), 30000);
  const token = marketplaceApi.getAccessToken();
  try {
    const response = await fetch(`/api/v1/advisor/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Accept-Language': i18n.language,
        ...(body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (!response.ok) throw await parseApiError(response);
    return response.json();
  } catch (error) {
    if (signal?.aborted || error instanceof ApiRequestError) throw error;
    throw new ApiRequestError(i18n.t('notices.networkError'), 0);
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

export const courtAdvisorApi = {
  config: (signal?: AbortSignal) => request<{ enabled: boolean }>('config', undefined, signal),
  chat: (body: AdvisorMessage, signal?: AbortSignal) => request<AdvisorReply>('chat', body, signal),
};
