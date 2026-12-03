import i18n from '@/i18n';

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PHONE_REGEX = /^[0-9+\-\s]{8,20}$/;

export interface MobileValidationOutcome {
  valid: boolean;
  fieldErrors: Record<string, string>;
  summaryError: string | null;
}

export function validateMobileAuthForm(input: {
  mode: 'LOGIN' | 'REGISTER';
  username: string;
  password: string;
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
  acceptedTerms?: boolean;
}): MobileValidationOutcome {
  const cleanUser = input.username.trim();
  const cleanEmail = (input.email ?? '').trim();
  const cleanFirst = (input.firstName ?? '').trim();
  const cleanLast = (input.lastName ?? '').trim();
  const cleanPhone = (input.phone ?? '').trim();
  const fieldErrors: Record<string, string> = {};

  if (input.mode === 'REGISTER') {
    if (!cleanLast) fieldErrors.lastName = i18n.t('auth.validation.lastNameRequired');
    if (!cleanFirst) fieldErrors.firstName = i18n.t('auth.validation.firstNameRequired');
    if (!EMAIL_REGEX.test(cleanEmail)) {
      fieldErrors.email = i18n.t('auth.validation.emailInvalid');
    }
    if (cleanPhone && !PHONE_REGEX.test(cleanPhone)) {
      fieldErrors.phone = i18n.t('auth.validation.phoneInvalid');
    }
    if (cleanUser.length < 3 || /\s/.test(cleanUser)) {
      fieldErrors.username = i18n.t('auth.validation.usernameMin');
    }
    if (input.password.length < 8) {
      fieldErrors.password = i18n.t('auth.validation.passwordMin');
    }
  } else {
    if (!cleanUser) fieldErrors.username = i18n.t('auth.validation.usernameRequired');
    if (!input.password.trim()) fieldErrors.password = i18n.t('auth.validation.passwordRequired');
  }

  if (input.acceptedTerms === false) {
    fieldErrors.terms = i18n.t('auth.validation.termsRequired');
  }

  const hasErrors = Object.keys(fieldErrors).length > 0;
  return {
    valid: !hasErrors,
    fieldErrors,
    summaryError: hasErrors
      ? Object.keys(fieldErrors).length === 1 && fieldErrors.terms
        ? fieldErrors.terms
        : i18n.t(
            input.mode === 'REGISTER'
              ? 'auth.validation.registerSummary'
              : 'auth.validation.loginSummary'
          )
      : null,
  };
}

