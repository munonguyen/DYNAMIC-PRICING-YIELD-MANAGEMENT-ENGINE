import i18n from '@shared/i18n';
import { marketplaceApi } from './marketplaceApi';
import type { ComplaintCase, ComplaintDecision, ComplaintDetail, CreateComplaint } from '@shared/types/complaints';
import { ApiRequestError, parseApiError } from '@shared/utils/systemMessages';

async function request<T>(path: string, body?: object | FormData, method = body ? 'POST' : 'GET'): Promise<T> {
  const token = marketplaceApi.getAccessToken();
  const headers: Record<string, string> = { 'Accept-Language': i18n.language, ...(token ? { Authorization: `Bearer ${token}` } : {}) };
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  let response: Response;
  try {
    response = await fetch(`/api/v1${path}`, {
      method, headers, body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    throw new ApiRequestError(i18n.t(error instanceof DOMException && error.name === 'TimeoutError' ? 'notices.timeout' : 'notices.networkError'), 0);
  }
  if (!response.ok) throw await parseApiError(response);
  if (response.status === 204) return undefined as T;
  return response.json();
}

export const complaintsApi = {
  listMine: (reservationId?: string) => request<ComplaintCase[]>(`/complaints${reservationId ? `?reservationId=${encodeURIComponent(reservationId)}` : ''}`),
  listFinance: (status = '', page = 0) => request<ComplaintCase[]>(`/finance/complaints?page=${page}&status=${encodeURIComponent(status)}`),
  detail: (id: string) => request<ComplaintDetail>(`/complaints/${id}`),
  create: (body: CreateComplaint) => request<ComplaintDetail>('/complaints', body),
  message: (id: string, message: string) => request<ComplaintDetail>(`/complaints/${id}/messages`, { message }),
  decide: (id: string, body: ComplaintDecision) => request<ComplaintDetail>(`/finance/complaints/${id}/decisions`, body),
  upload: (id: string, file: File) => { const data = new FormData(); data.append('file', file); return request<ComplaintDetail>(`/complaints/${id}/evidence`, data); },
  async download(id: string, evidenceId: string, filename: string) {
    const token = marketplaceApi.getAccessToken();
    const result = await fetch(`/api/v1/complaints/${id}/evidence/${evidenceId}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!result.ok) throw await parseApiError(result);
    const url = URL.createObjectURL(await result.blob()); const anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};
