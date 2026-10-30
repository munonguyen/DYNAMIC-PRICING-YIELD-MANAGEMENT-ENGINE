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

  constructor(message: string, status = 0, fieldErrors?: Record<string, string>, code?: string) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

const KNOWN_ERROR_KEYS: Array<[RegExp, string]> = [
  [/an unexpected error occurred/i, 'notices.http503'],
  [/invalid credentials or account is not active/i, 'notices.http401'],
  [/authentication required/i, 'notices.http401'],
  [/insufficient platform privileges|access denied/i, 'notices.http403'],
  [/failed to fetch|networkerror|load failed/i, 'notices.networkError'],
];

const FIELD_LABELS_VI: Record<string, string> = {
  username: 'Tên đăng nhập',
  password: 'Mật khẩu',
  currentPassword: 'Mật khẩu hiện tại',
  newPassword: 'Mật khẩu mới',
  email: 'Email',
  firstName: 'Tên',
  lastName: 'Họ',
  phone: 'Số điện thoại',
  basePrice: 'Giá gốc',
  minPrice: 'Giá sàn',
  maxPrice: 'Giá trần',
  depositPercent: 'Tỷ lệ cọc',
};

const FIELD_LABELS_EN: Record<string, string> = {
  username: 'Username',
  password: 'Password',
  currentPassword: 'Current password',
  newPassword: 'New password',
  email: 'Email',
  firstName: 'First name',
  lastName: 'Last name',
  phone: 'Phone number',
  basePrice: 'Base price',
  minPrice: 'Min price',
  maxPrice: 'Max price',
  depositPercent: 'Deposit %',
};

const RAW_KEY_PATTERN = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+){1,4}$/i;
const GENERIC_NOISE_PATTERN =
  /^(internal server error|bad request|unauthorized|forbidden|not found|conflict|an unexpected error occurred|error \d+)$/i;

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
    case 401:
      return i18n.t('notices.http401');
    case 403:
      return i18n.t('notices.http403');
    case 404:
      return i18n.t('notices.http404');
    case 409:
      return i18n.t('notices.http409');
    case 502:
    case 503:
    case 504:
      return i18n.t('notices.http503');
    default:
      return status && status >= 500
        ? i18n.t('notices.http5xx')
        : i18n.t('notices.httpDefault');
  }
}

export async function parseApiError(response: Response, fallback?: string): Promise<ApiRequestError> {
  const problem = (await response.json().catch(() => null)) as ApiProblemBody | null;
  const fieldErrors = problem?.validationErrors ?? undefined;
  let message = localizeSystemMessage(problem?.message, response.status, problem?.code);

  if (fieldErrors && Object.keys(fieldErrors).length > 0 && (!problem?.message || /validation failed|chưa hợp lệ|invalid input|kiểm tra lại/i.test(problem.message))) {
    const labels = i18n.resolvedLanguage?.startsWith('en') ? FIELD_LABELS_EN : FIELD_LABELS_VI;
    const details = Object.entries(fieldErrors)
      .slice(0, 2)
      .map(([k, v]) => `${labels[k] ?? k}: ${v}`)
      .join(' • ');
    message = i18n.resolvedLanguage?.startsWith('en')
      ? `Please review your entries (${details}).`
      : `Vui lòng kiểm tra lại thông tin (${details}).`;
  } else if ((!problem?.message || isUnfriendlyRawMessage(problem.message)) && !problem?.code && fallback) {
    message = localizeSystemMessage(fallback, response.status);
  }

  return new ApiRequestError(message, response.status, fieldErrors, problem?.code);
}

export interface DescribedError {
  title: string;
  message: string;
  hint?: string;
  kind: 'error' | 'warning';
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
      };
    }
    if (code === 'VALIDATION_FAILED' || err.status === 400) {
      return {
        title: fallbackTitle || i18n.t('notices.alertTitles.validationFailed'),
        message,
        kind: 'warning',
      };
    }
    if (err.status === 403 || code.includes('FORBIDDEN')) {
      return {
        title: fallbackTitle || i18n.t('notices.alertTitles.forbidden'),
        message,
        kind: 'error',
      };
    }
    if (err.status === 409 || code.includes('CONFLICT')) {
      return {
        title: fallbackTitle || i18n.t('notices.alertTitles.conflict'),
        message,
        hint: i18n.t('notices.alertHints.reloadLatest'),
        kind: 'warning',
      };
    }
    if (err.status === 0 || err.status >= 500) {
      return {
        title: fallbackTitle || i18n.t('notices.alertTitles.network'),
        message,
        kind: 'error',
      };
    }
    return {
      title: fallbackTitle || i18n.t('notices.alertTitles.actionFailed'),
      message,
      kind: 'error',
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
    return { lastName: 'Người dùng', firstName: 'ArenaPulse' };
  }
  if (parts.length === 1) {
    return { lastName: parts[0], firstName: parts[0] };
  }
  return {
    lastName: parts[0],
    firstName: parts.slice(1).join(' '),
  };
}

