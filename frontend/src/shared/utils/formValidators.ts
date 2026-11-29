import i18n from '@shared/i18n';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ValidationOutcome {
  valid: boolean;
  fieldErrors: Record<string, string>;
  summaryError: string | null;
}

export function isValidEmail(email: string): boolean {
  return EMAIL_REGEX.test(email.trim());
}

export function validateAuthForm(input: {
  mode: 'LOGIN' | 'REGISTER';
  username: string;
  password: string;
  fullName?: string;
  email?: string;
}): ValidationOutcome {
  const cleanUsername = input.username.trim();
  const cleanFullName = (input.fullName ?? '').trim();
  const cleanEmail = (input.email ?? '').trim();
  const fieldErrors: Record<string, string> = {};

  if (input.mode === 'REGISTER') {
    if (cleanFullName.length < 2) {
      fieldErrors.fullName = i18n.t('auth.validation.fullNameMin');
    }
    if (!isValidEmail(cleanEmail)) {
      fieldErrors.email = i18n.t('auth.validation.emailInvalid');
    }
    if (cleanUsername.length < 3 || /\s/.test(cleanUsername)) {
      fieldErrors.username = i18n.t('auth.validation.usernameMin');
    }
    if (input.password.length < 8) {
      fieldErrors.password = i18n.t('auth.validation.passwordMin');
    }
  } else {
    if (!cleanUsername) {
      fieldErrors.username = i18n.t('auth.validation.usernameRequired');
    }
    if (!input.password.trim()) {
      fieldErrors.password = i18n.t('auth.validation.passwordRequired');
    }
  }

  const hasErrors = Object.keys(fieldErrors).length > 0;
  return {
    valid: !hasErrors,
    fieldErrors,
    summaryError: hasErrors
      ? i18n.t(
          input.mode === 'REGISTER'
            ? 'auth.validation.registerSummary'
            : 'auth.validation.loginSummary'
        )
      : null,
  };
}

