import i18n from '@shared/i18n';
import { marketplaceApi } from './marketplaceApi';
import { ApiRequestError, parseApiError } from '@shared/utils/systemMessages';
import type { CupEntry, CupRoster, CupStatus, NewsArticleItem, NewsPublishingContext, PublishNewsArticle } from '@shared/types/marketplace';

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
  following: (signal?: AbortSignal) => request<string[]>('/venues/following', undefined, 'GET', signal),
  follow: (id: string, enabled: boolean) => request<string[]>('/venues/' + encodeURIComponent(id) + '/follow?enabled=' + enabled, {}, 'PUT'),
  managed: (signal?: AbortSignal) => request<NewsArticleItem[]>('/tournaments/managed', undefined, 'GET', signal),
  roster: (slug: string, page: number, signal?: AbortSignal) => request<CupRoster>('/' + encodeURIComponent(slug) + '/entries?page=' + page, undefined, 'GET', signal),
  status: (slug: string, signal?: AbortSignal) => request<CupStatus>('/' + encodeURIComponent(slug) + '/entry', undefined, 'GET', signal),
  register: (slug: string, entry: CupEntry) => request<CupStatus>('/' + encodeURIComponent(slug) + '/entry', entry),
  withdraw: (slug: string) => request<CupStatus>('/' + encodeURIComponent(slug) + '/entry', undefined, 'DELETE'),
  publishingContext: (signal?: AbortSignal) => request<NewsPublishingContext>('/publishing-context', undefined, 'GET', signal),
  listMine: (signal?: AbortSignal) => request<NewsArticleItem[]>('/mine', undefined, 'GET', signal),
  listManaged: (signal?: AbortSignal) => request<NewsArticleItem[]>('/managed', undefined, 'GET', signal),
  update: (slug: string, body: PublishNewsArticle) => request<NewsArticleItem>(`/${encodeURIComponent(slug)}`, body, 'PUT'),
  cancel: (slug: string) => request<NewsArticleItem>(`/${encodeURIComponent(slug)}/cancel`, {}, 'POST'),
};

export async function openNewsNotification(articleId: string, navigate: () => void): Promise<void> {
  try {
    const article = await request<NewsArticleItem>('/by-id/' + encodeURIComponent(articleId));
    navigate();
    window.setTimeout(() => { window.location.hash = article.slug; }, 0);
  } catch {
    navigate();
  }
}
