import i18n from '@shared/i18n';
import type {
  LessorApplicationPayload,
  LessorApplicationReceipt,
} from '@shared/types/marketplace';
import { ApiRequestError, parseApiError } from '@shared/utils/systemMessages';
import { marketplaceApi } from './marketplaceApi';

export interface LessorKycUploadFiles {
  cccdFront: File;
  cccdBack: File;
  selfieWithCccd?: File | null;
  businessDoc: File;
  facadePhoto?: File | null;
  courtPhoto: File;
}

/**
 * Computes a SHA-256 hex digest in the browser so duplicate/recycled KYC documents
 * are flagged immediately before upload (mirroring backend SHA-256 deduplication).
 */
export async function computeFileSha256(file: File): Promise<string> {
  if (typeof crypto === 'undefined' || !crypto.subtle) {
    return `${file.name}:${file.size}:${file.lastModified}`;
  }
  const buffer = await file.arrayBuffer();
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Submits a partner KYC registration multipart request, attaching optional
 * Selfie-with-CCCD and venue facade photos alongside the 4 core required files.
 */
export async function submitLessorKycApplication(
  payload: LessorApplicationPayload,
  files: LessorKycUploadFiles
): Promise<{ receipt: LessorApplicationReceipt; live: boolean }> {
  const token = marketplaceApi.getAccessToken();
  const form = new FormData();
  form.append('payload', new Blob([JSON.stringify(payload)], { type: 'application/json' }));
  form.append('cccdFront', files.cccdFront);
  form.append('cccdBack', files.cccdBack);
  form.append('businessDoc', files.businessDoc);
  form.append('courtPhoto', files.courtPhoto);
  if (files.selfieWithCccd) {
    form.append('selfieWithCccd', files.selfieWithCccd);
  }
  if (files.facadePhoto) {
    form.append('facadePhoto', files.facadePhoto);
  }

  let response: Response;
  try {
    response = await fetch('/api/v1/lessor-applications', {
      method: 'POST',
      headers: {
        'Accept-Language': i18n.language || 'vi',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    throw new ApiRequestError(
      i18n.t(
        error instanceof DOMException && error.name === 'TimeoutError'
          ? 'notices.timeout'
          : 'notices.networkError'
      ),
      0
    );
  }

  if (!response.ok) {
    throw await parseApiError(response);
  }
  const receipt = (await response.json()) as LessorApplicationReceipt;
  return { receipt, live: true };
}
