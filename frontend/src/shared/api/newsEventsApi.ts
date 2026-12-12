import i18n from '@shared/i18n';
import { marketplaceApi } from './marketplaceApi';
import { ApiRequestError, parseApiError } from '@shared/utils/systemMessages';
import type { NewsArticleItem, NewsPublishingContext, PublishNewsArticle } from '@shared/types/marketplace';

async function request<T>(path: string, body?: object, method = body ? 'POST' : 'GET', signal?: AbortSignal): Promise<T> {
  const token = marketplaceApi.getAccessToken();
  const controller = new AbortController();
  const abort = () => controller.abort(signal?.reason);
  signal?.addEventListener('abort', abort, { once: true });
  if (signal?.aborted) abort();
  const timeout = window.setTimeout(() => controller.abort(new DOMException('Timeout', 'TimeoutError')), 20000);
  try {
    const response = await fetch(`/api/v1/news${path}`, {
      method,
      headers: {
        'Accept-Language': i18n.language,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    if (!response.ok) throw await parseApiError(response);
    return response.json();
  } catch (error) {
    if (signal?.aborted || error instanceof ApiRequestError) throw error;
    throw new ApiRequestError(i18n.t(controller.signal.reason?.name === 'TimeoutError' ? 'notices.timeout' : 'notices.networkError'), 0);
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

export const newsEventsApi = {
  publishingContext: (signal?: AbortSignal) => request<NewsPublishingContext>('/publishing-context', undefined, 'GET', signal),
  listMine: (signal?: AbortSignal) => request<NewsArticleItem[]>('/mine', undefined, 'GET', signal),
  update: (slug: string, body: PublishNewsArticle) => request<NewsArticleItem>(`/${encodeURIComponent(slug)}`, body, 'PUT'),
  cancel: (slug: string) => request<NewsArticleItem>(`/${encodeURIComponent(slug)}/cancel`, {}, 'POST'),
};
