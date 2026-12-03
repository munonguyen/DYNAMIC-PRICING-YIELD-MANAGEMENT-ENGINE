import i18n from '@/i18n';

export interface MobileProblemBody {
  status?: number;
  error?: string;
  code?: string;
  message?: string;
  validationErrors?: Record<string, string>;
}

export class MobileApiError extends Error {
  status?: number;
  code?: string;
  fieldErrors?: Record<string, string>;

  constructor(message: string, status?: number, fieldErrors?: Record<string, string>, code?: string) {
    super(message);
    this.name = 'MobileApiError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

const EXACT_TRANSLATION_KEYS: Array<[RegExp, string]> = [
  [/an unexpected error occurred|database connection|unable to acquire jdbc/i, 'notices.http503'],
  [/invalid username or password|authentication required|full authentication is required/i, 'notices.http401'],
  [/access is denied|insufficient role/i, 'notices.http403'],
  [/failed to fetch|network request failed/i, 'notices.http503'],
];

const RAW_KEY_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+){1,4}$/i;
const TECH_NOISE_PATTERN =
  /^(internal server error|bad request|unauthorized|forbidden|not found|conflict|an unexpected error occurred)$/i;

function isRawOrUnfriendly(msg: string): boolean {
  if (!msg) return true;
  if (RAW_KEY_PATTERN.test(msg)) return true;
  if (TECH_NOISE_PATTERN.test(msg)) return true;
  return /java\.(lang|sql)\.|sqlstate|org\.springframework|nested exception/i.test(msg);
}

export function localizeMobileError(
  rawMessage?: string | null,
  status?: number,
  code?: string | null
): string {
  const trimmed = typeof rawMessage === 'string' ? rawMessage.trim() : '';
  if (trimmed && !isRawOrUnfriendly(trimmed)) {
    for (const [pattern, key] of EXACT_TRANSLATION_KEYS) {
      if (pattern.test(trimmed)) return i18n.t(key);
    }
    return trimmed;
  }
  if (code && i18n.exists(`notices.codes.${code}`)) {
    return i18n.t(`notices.codes.${code}`);
  }
  if (status === 401) return i18n.t('notices.http401');
  if (status === 403) return i18n.t('notices.http403');
  if (status === 404) return i18n.t('notices.http404');
  if (status === 409) return i18n.t('notices.http409');
  if (status === 503) return i18n.t('notices.http503');
  if (status !== undefined && status >= 500) {
    return i18n.t('notices.http5xx');
  }
  return i18n.t('notices.httpDefault');
}

export async function parseMobileApiError(response: Response, fallback?: string): Promise<MobileApiError> {
  let body: MobileProblemBody | null = null;
  try {
    body = (await response.json()) as MobileProblemBody;
  } catch {
    body = null;
  }

  const fieldErrors =
    body?.validationErrors && typeof body.validationErrors === 'object'
      ? body.validationErrors
      : undefined;

  let message = localizeMobileError(body?.message || fallback, response.status, body?.code);
  if (fieldErrors) {
    const firstFieldMessage = Object.values(fieldErrors).find(
      (v) => typeof v === 'string' && v.trim().length > 0
    );
    const normalizedBodyMsg = (body?.message ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/\u0111/gi, 'd');
    if (
      firstFieldMessage &&
      (!body?.message || /validation failed|chua hop le|invalid input|kiem tra lai/i.test(normalizedBodyMsg))
    ) {
      message = firstFieldMessage;
    }
  }

  return new MobileApiError(message, response.status, fieldErrors, body?.code);
}

export function formatMobileErrorTitle(err: unknown): string {
  if (err instanceof MobileApiError) {
    if (err.code === 'AUTH_ACCOUNT_LOCKED') return i18n.t('notices.alertTitles.authLocked');
    if (err.code?.startsWith('AUTH_') || err.status === 401) return i18n.t('notices.alertTitles.authFailed');
  }
  return i18n.t('notices.alertTitles.actionFailed');
}

