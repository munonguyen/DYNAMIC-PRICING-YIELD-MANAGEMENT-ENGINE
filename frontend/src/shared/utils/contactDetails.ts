import { parsePhoneNumberFromString, type CountryCode } from 'libphonenumber-js/max';
import i18n from '@shared/i18n';

export function contactNameError(raw: string): string | null {
  const value = raw.normalize('NFC').trim().replace(/\s+/gu, ' ');
  const parts = value.split(' ');
  return value.length > 150 || parts.length < 2
    || parts.some(part => !/^\p{L}[\p{L}\p{M}]*(?:['’.-]\p{L}[\p{L}\p{M}]*)*$/u.test(part))
    ? i18n.t('common.fullNameValidation') : null;
}

export function normalizedContactPhone(raw: string, country: CountryCode): string | null {
  if (raw.length > 40 || !/^\+?[0-9().\s-]+$/u.test(raw)) return null;
  const parsed = parsePhoneNumberFromString(raw, { defaultCountry: country, extract: false });
  return parsed?.isValid() && !parsed.ext && parsed.country === country ? parsed.number : null;
}

export function contactPhoneCountry(raw: string | null | undefined): CountryCode {
  return raw ? parsePhoneNumberFromString(raw, 'VN')?.country ?? 'VN' : 'VN';
}

export function normalizedContactEmail(raw: string): string | null {
  const value = raw.trim().toLowerCase();
  return value.length <= 160 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value) ? value : null;
}
