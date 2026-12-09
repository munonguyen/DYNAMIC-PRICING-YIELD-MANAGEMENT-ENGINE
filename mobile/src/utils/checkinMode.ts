import type { CheckinVerificationMode } from '@/types/domain';

export type CanonicalCheckinMode = 'QR_STAFF' | 'PIN_COUNTER' | 'QR_AND_PIN';

export function normalizeCheckinMode(mode?: string | null): CanonicalCheckinMode {
  const upper = (mode ?? '').trim().toUpperCase();
  if (upper === 'QR_AND_PIN') return 'QR_AND_PIN';
  if (upper === 'PIN_COUNTER' || upper === 'MANUAL') return 'PIN_COUNTER';
  return 'QR_STAFF';
}

export function checkinSupportsQr(mode?: string | null): boolean {
  const normalized = normalizeCheckinMode(mode);
  return normalized === 'QR_STAFF' || normalized === 'QR_AND_PIN';
}

export function checkinSupportsPin(mode?: string | null): boolean {
  const normalized = normalizeCheckinMode(mode);
  return normalized === 'PIN_COUNTER' || normalized === 'QR_AND_PIN';
}

export function resolveTicketPassDisplay(
  checkinMode?: CheckinVerificationMode | string | null,
  qrToken?: string | null,
  checkinPinCode?: string | null,
  rentalMode?: 'FIXED_SLOT' | 'METERED' | string | null
): { showQr: boolean; showPin: boolean; mode: CanonicalCheckinMode; isMeteredQr: boolean } {
  const hasQr = Boolean(qrToken && qrToken.trim());
  const hasPin = Boolean(checkinPinCode && checkinPinCode.trim());
  const raw = (checkinMode ?? '').trim().toUpperCase();
  const isMetered = (rentalMode ?? '').trim().toUpperCase() === 'METERED';

  if (isMetered) {
    return {
      showQr: hasQr,
      showPin: false,
      mode: 'QR_STAFF',
      isMeteredQr: true,
    };
  }

  if (raw === 'QR_AND_PIN') {
    return { showQr: hasQr, showPin: hasPin, mode: 'QR_AND_PIN', isMeteredQr: false };
  }
  if (raw === 'PIN_COUNTER' || raw === 'MANUAL') {
    return { showQr: false, showPin: hasPin, mode: 'PIN_COUNTER', isMeteredQr: false };
  }
  if (raw === 'QR_STAFF') {
    return { showQr: hasQr, showPin: false, mode: 'QR_STAFF', isMeteredQr: false };
  }
  return {
    showQr: hasQr,
    showPin: !hasQr && hasPin,
    mode: !hasQr && hasPin ? 'PIN_COUNTER' : 'QR_STAFF',
    isMeteredQr: false,
  };
}
