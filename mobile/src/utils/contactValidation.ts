import i18n, { getCurrentMobileLanguage } from '@/i18n';

export interface PhoneCountryOption {
  iso: string;
  dial: string;
  labelKey: string;
  readonly label: string;
  minDigits: number;
  maxDigits: number;
}

function makeCountryOption(
  iso: string,
  dial: string,
  minDigits: number,
  maxDigits: number
): PhoneCountryOption {
  const labelKey = `countries.${iso}`;
  return {
    iso,
    dial,
    labelKey,
    get label() {
      return i18n.t(labelKey);
    },
    minDigits,
    maxDigits,
  };
}

export const PHONE_COUNTRIES: PhoneCountryOption[] = [
  makeCountryOption('VN', '+84', 9, 10),
  makeCountryOption('SG', '+65', 8, 8),
  makeCountryOption('KR', '+82', 9, 10),
  makeCountryOption('JP', '+81', 9, 10),
  makeCountryOption('US', '+1', 10, 10),
  makeCountryOption('AU', '+61', 9, 9),
  makeCountryOption('GB', '+44', 10, 10),
  makeCountryOption('TH', '+66', 8, 9),
];

export function detectPhoneCountry(rawPhone?: string | null): string {
  const clean = (rawPhone || '').trim();
  if (!clean.startsWith('+')) return 'VN';
  const sorted = [...PHONE_COUNTRIES].sort((a, b) => b.dial.length - a.dial.length);
  const matched = sorted.find((c) => clean.startsWith(c.dial));
  return matched?.iso ?? 'VN';
}

export function normalizeE164Phone(raw: string, countryIso = 'VN'): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 32) return null;
  if (!/^\+?[0-9().\s-]+$/.test(trimmed)) return null;

  const country = PHONE_COUNTRIES.find((c) => c.iso === countryIso) ?? PHONE_COUNTRIES[0];
  const digitsOnly = trimmed.replace(/[^0-9+]/g, '');

  if (digitsOnly.startsWith('+')) {
    const bare = digitsOnly.slice(1);
    if (!/^[1-9][0-9]{7,14}$/.test(bare)) return null;
    if (digitsOnly.startsWith('+840') && bare.length >= 11) {
      return `+84${bare.slice(3)}`;
    }
    return `+${bare}`;
  }

  let national = digitsOnly.replace(/^0+/, '');
  if (country.iso === 'VN' && national.startsWith('84') && national.length >= 11) {
    national = national.slice(2);
  }
  if (national.length < country.minDigits || national.length > country.maxDigits) {
    return null;
  }
  return `${country.dial}${national}`;
}

export function validateCheckoutFullName(raw: string, isEn?: boolean): string | null {
  const normalized = raw.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const parts = normalized.split(' ').filter(Boolean);
  if (
    normalized.length > 150 ||
    parts.length < 2 ||
    parts.some((p) => !/^\p{L}[\p{L}\p{M}]*(?:['’.-]\p{L}[\p{L}\p{M}]*)*$/u.test(p))
  ) {
    const lng = isEn === undefined ? getCurrentMobileLanguage() : isEn ? 'en' : 'vi';
    return i18n.t('checkoutValidation.fullNameInvalid', { lng });
  }
  return null;
}

export function validateCheckoutEmail(raw: string, isEn?: boolean): string | null {
  const clean = raw.trim().toLowerCase();
  if (!clean || clean.length > 160 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(clean)) {
    const lng = isEn === undefined ? getCurrentMobileLanguage() : isEn ? 'en' : 'vi';
    return i18n.t('checkoutValidation.emailInvalid', { lng });
  }
  return null;
}

