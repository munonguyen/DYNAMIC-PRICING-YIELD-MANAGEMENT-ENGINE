import i18n from '@shared/i18n';

export interface ApiProblemBody {
  status?: number;
  error?: string;
  code?: string;
  message?: string;
  path?: string;
  validationErrors?: Record<string, string> | null;
}

export class ApiRequestError extends Error {
  public readonly status: number;
  public readonly code?: string;
  public readonly fieldErrors?: Record<string, string>;
  public readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    status = 0,
    fieldErrors?: Record<string, string>,
    code?: string,
    retryAfterSeconds?: number
  ) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface SystemHttpEvent {
  type: 'error' | 'recovery';
  status: number;
  code?: string;
  message?: string;
  retryAfterSeconds?: number;
  timestamp: number;
}

type SystemHttpListener = (event: SystemHttpEvent) => void;
const httpListeners = new Set<SystemHttpListener>();

/** Subscribe to global HTTP infrastructure & auth telemetry events. */
export function subscribeSystemHttpEvents(listener: SystemHttpListener): () => void {
  httpListeners.add(listener);
  return () => {
    httpListeners.delete(listener);
  };
}

/** Emit a system HTTP error event (used by API parsers for 401/403/408/429/5xx). */
export function emitSystemHttpEvent(
  status: number,
  message?: string,
  code?: string,
  retryAfterSeconds?: number
): void {
  const event: SystemHttpEvent = {
    type: 'error',
    status,
    code,
    message,
    retryAfterSeconds,
    timestamp: Date.now(),
  };
  httpListeners.forEach((listener) => listener(event));
}

/** Notify listeners that backend/network connectivity recovered. */
export function emitSystemHttpRecovery(): void {
  const event: SystemHttpEvent = {
    type: 'recovery',
    status: 200,
    timestamp: Date.now(),
  };
  httpListeners.forEach((listener) => listener(event));
}

const KNOWN_ERROR_KEYS: Array<[RegExp, string]> = [
  [/an unexpected error occurred/i, 'notices.http503'],
  [/invalid credentials or account is not active/i, 'notices.http401'],
  [/authentication required/i, 'notices.http401'],
  [/insufficient platform privileges|access denied/i, 'notices.http403'],
  [/failed to fetch|networkerror|load failed/i, 'notices.networkError'],
];

const FIELD_KEYS = [
  'username',
  'password',
  'currentPassword',
  'newPassword',
  'email',
  'firstName',
  'lastName',
  'phone',
  'basePrice',
  'minPrice',
  'maxPrice',
  'depositPercent',
] as const;

const RAW_KEY_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+){1,4}$/i;
const GENERIC_NOISE_PATTERN =
  /^(internal server error|bad request|unauthorized|forbidden|not found|conflict|too many requests|service unavailable|bad gateway|gateway timeout|an unexpected error occurred|error \d+)$/i;

function isUnfriendlyRawMessage(text: string): boolean {
  if (!text) return true;
  if (RAW_KEY_PATTERN.test(text)) return true;
  if (GENERIC_NOISE_PATTERN.test(text)) return true;
  return /java\.(lang|sql)\.|sqlstate|org\.springframework|nested exception/i.test(text);
}

function resolveMessageByCode(code?: string | null): string | null {
  if (!code) return null;
  const key = `notices.codes.${code}`;
  if (i18n.exists(key)) {
    return i18n.t(key);
  }
  return null;
}

/** Human-readable category badge for standard HTTP status codes. */
export function getHttpStatusLabel(status?: number): string | null {
  if (status === undefined || status === null) return null;
  if (status === 0) return i18n.t('notices.httpLabels.offline');
  const key = `notices.httpLabels.${status}`;
  if (i18n.exists(key)) return i18n.t(key);
  if (status >= 500) return i18n.t('notices.httpLabels.500');
  return null;
}

export function localizeSystemMessage(
  raw?: string | null,
  status?: number,
  code?: string | null
): string {
  const clean = (raw ?? '').trim();
  if (clean && !isUnfriendlyRawMessage(clean)) {
    for (const [pattern, key] of KNOWN_ERROR_KEYS) {
      if (pattern.test(clean)) return i18n.t(key);
    }
    return clean;
  }

  const byCode = resolveMessageByCode(code);
  if (byCode) {
    return byCode;
  }

  switch (status) {
    case 400:
      return i18n.t('notices.http400');
    case 401:
      return i18n.t('notices.http401');
    case 403:
      return i18n.t('notices.http403');
    case 404:
      return i18n.t('notices.http404');
    case 408:
      return i18n.t('notices.http408');
    case 409:
      return i18n.t('notices.http409');
    case 413:
      return i18n.t('notices.http413');
    case 422:
      return i18n.t('notices.http422');
    case 429:
      return i18n.t('notices.http429');
    case 500:
      return i18n.t('notices.http500');
    case 502:
      return i18n.t('notices.http502');
    case 503:
      return i18n.t('notices.http503');
    case 504:
      return i18n.t('notices.http504');
    default:
      return status && status >= 500
        ? i18n.t('notices.http5xx')
        : status === 0
          ? i18n.t('notices.networkError')
          : i18n.t('notices.httpDefault');
  }
}

function parseRetryAfterHeader(rawHeader: string | null): number | undefined {
  if (!rawHeader) return undefined;
  const parsed = Number.parseInt(rawHeader.trim(), 10);
  if (Number.isFinite(parsed) && parsed > 0 && parsed <= 3600) {
    return parsed;
  }
  return undefined;
}

export async function parseApiError(response: Response, fallback?: string): Promise<ApiRequestError> {
  const problem = (await response.json().catch(() => null)) as ApiProblemBody | null;
  const fieldErrors = problem?.validationErrors ?? undefined;
  const retryAfterSeconds = parseRetryAfterHeader(response.headers?.get?.('Retry-After') ?? null);
  let message = localizeSystemMessage(problem?.message, response.status, problem?.code);

  if (
    fieldErrors &&
    Object.keys(fieldErrors).length > 0 &&
    (!problem?.message || /validation failed|ch\u01b0a h\u1ee3p l\u1ec7|invalid input|ki\u1ec3m tra l\u1ea1i/i.test(problem.message))
  ) {
    const details = Object.entries(fieldErrors)
      .slice(0, 2)
      .map(([k, v]) => `${(FIELD_KEYS as readonly string[]).includes(k) ? i18n.t(`notices.fields.${k}`) : k}: ${v}`)
      .join(' • ');
    message = i18n.t('notices.checkEntries', { details });
  } else if ((!problem?.message || isUnfriendlyRawMessage(problem.message)) && !problem?.code && fallback) {
    message = localizeSystemMessage(fallback, response.status);
  }

  if (
    response.status === 401 ||
    response.status === 403 ||
    response.status === 408 ||
    response.status === 429 ||
    response.status >= 500
  ) {
    emitSystemHttpEvent(response.status, message, problem?.code, retryAfterSeconds);
  }

  return new ApiRequestError(message, response.status, fieldErrors, problem?.code, retryAfterSeconds);
}

export interface DescribedError {
  title: string;
  message: string;
  hint?: string;
  kind: 'error' | 'warning';
  httpStatus?: number;
  errorCode?: string;
  retryAfterSeconds?: number;
}

export function describeSystemError(
  err: unknown,
  fallbackMessage?: string,
  fallbackTitle?: string
): DescribedError {
  if (err instanceof ApiRequestError) {
    const code = err.code ?? '';
    const message = localizeSystemMessage(err.message || fallbackMessage, err.status, err.code);
    if (code === 'AUTH_ACCOUNT_LOCKED') {
      return {
        title: i18n.t('notices.alertTitles.authLocked'),
        message,
        hint: i18n.t('notices.alertHints.authLockedWait'),
        kind: 'warning',
        httpStatus: err.status,
        errorCode: code,
      };
    }
    if (
      code.startsWith('AUTH_INVALID_CREDENTIALS') ||
      code === 'AUTH_ACCOUNT_INACTIVE' ||
      (err.status === 401 && !code.includes('SESSION'))
    ) {
      return {
        title: fallbackTitle || i18n.t('notices.alertTitles.authFailed'),
        message,
        hint:
          code === 'AUTH_ACCOUNT_INACTIVE'
            ? i18n.t('notices.alertHints.authLockedWait')
            : i18n.t('notices.alertHints.authCheckCaps'),
        kind: code === 'AUTH_INVALID_CREDENTIALS_ATTEMPTS_LEFT' ? 'warning' : 'error',
        httpStatus: err.status,
        errorCode: code || undefined,
      };
    }
    if (err.status === 401) {
      return {
        title: fallbackTitle || i18n.t('notices.sessionExpiredTitle'),
        message,
        hint: i18n.t('notices.alertHints.relogin', { defaultValue: i18n.t('notices.sessionExpiredMessage') }),
        kind: 'warning',
        httpStatus: 401,
        errorCode: code || undefined,
      };
    }
    if (code === 'VALIDATION_FAILED' || err.status === 400 || err.status === 422) {
      return {
        title: fallbackTitle || i18n.t('notices.alertTitles.validationFailed'),
        message,
        kind: 'warning',
        httpStatus: err.status,
        errorCode: code || undefined,
      };
    }
    if (err.status === 403 || code.includes('FORBIDDEN')) {
      return {
        title: fallbackTitle || i18n.t('notices.alertTitles.forbidden'),
        message,
        kind: 'error',
        httpStatus: err.status || 403,
        errorCode: code || undefined,
      };
    }
    if (err.status === 404) {
      return {
        title: fallbackTitle || i18n.t('notices.alertTitles.notFound', { defaultValue: i18n.t('notices.httpLabels.404') }),
        message,
        kind: 'warning',
        httpStatus: 404,
        errorCode: code || undefined,
      };
    }
    if (err.status === 408) {
      return {
        title: fallbackTitle || i18n.t('notices.alertTitles.timeout', { defaultValue: i18n.t('notices.httpLabels.408') }),
        message,
        hint: i18n.t('notices.alertHints.retryLater', { defaultValue: i18n.t('notices.alertHints.reloadLatest') }),
        kind: 'warning',
        httpStatus: 408,
        errorCode: code || undefined,
      };
    }
    if (err.status === 409 || code.includes('CONFLICT')) {
      return {
        title: fallbackTitle || i18n.t('notices.alertTitles.conflict'),
        message,
        hint: i18n.t('notices.alertHints.reloadLatest'),
        kind: 'warning',
        httpStatus: err.status || 409,
        errorCode: code || undefined,
      };
    }
    if (err.status === 429) {
      return {
        title: fallbackTitle || i18n.t('notices.connectivity.rateLimitTitle'),
        message:
          err.retryAfterSeconds != null
            ? i18n.t('notices.connectivity.rateLimitMessage', { seconds: err.retryAfterSeconds })
            : message,
        kind: 'warning',
        httpStatus: 429,
        errorCode: code || undefined,
        retryAfterSeconds: err.retryAfterSeconds,
      };
    }
    if (err.status === 0 || err.status >= 500) {
      return {
        title: fallbackTitle || i18n.t('notices.alertTitles.network'),
        message,
        hint:
          err.status === 0
            ? i18n.t('notices.connectivity.offlineMessage')
            : i18n.t('notices.connectivity.degradedMessage'),
        kind: 'error',
        httpStatus: err.status,
        errorCode: code || undefined,
        retryAfterSeconds: err.retryAfterSeconds,
      };
    }
    return {
      title: fallbackTitle || i18n.t('notices.alertTitles.actionFailed'),
      message,
      kind: 'error',
      httpStatus: err.status,
      errorCode: code || undefined,
    };
  }

  const raw = err instanceof Error ? err.message : fallbackMessage;
  return {
    title: fallbackTitle || i18n.t('notices.alertTitles.actionFailed'),
    message: localizeSystemMessage(raw || fallbackMessage),
    kind: 'error',
  };
}

export function splitVietnameseFullName(fullName: string): { lastName: string; firstName: string } {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) {
    return { lastName: i18n.t('common.defaultUserLastName'), firstName: 'ArenaPulse' };
  }
  if (parts.length === 1) {
    return { lastName: parts[0], firstName: parts[0] };
  }
  return {
    lastName: parts[0],
    firstName: parts.slice(1).join(' '),
  };
}
