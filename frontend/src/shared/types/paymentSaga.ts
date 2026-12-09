export type PaymentSagaState =
  | 'LINK_CREATING'
  | 'AWAITING_PAYMENT'
  | 'PAYMENT_UNKNOWN'
  | 'CANCEL_REQUESTED'
  | 'CANCELLED_UNPAID'
  | 'PAID_FINALIZING'
  | 'BOOKING_CONFIRMED'
  | 'REFUND_PENDING'
  | 'REFUNDED'
  | 'MANUAL_REVIEW'
  | 'EXPIRED_UNPAID';

export interface PaymentSagaStatus {
  id: string;
  state: string;
  purpose: string;
  receivedAmount: number;
  allocatedAmount: number;
  refundDue: number;
  refundedAmount: number;
  paidAt: string | null;
  confirmedAt: string | null;
  nextCheckAt: string | null;
  allowedActions: string[];
  reason: string | null;
}

const KNOWN_PAYMENT_SAGA_STATES: ReadonlySet<string> = new Set<PaymentSagaState>([
  'LINK_CREATING',
  'AWAITING_PAYMENT',
  'PAYMENT_UNKNOWN',
  'CANCEL_REQUESTED',
  'CANCELLED_UNPAID',
  'PAID_FINALIZING',
  'BOOKING_CONFIRMED',
  'REFUND_PENDING',
  'REFUNDED',
  'MANUAL_REVIEW',
  'EXPIRED_UNPAID',
]);

const PAY_AGAIN_BLOCKED_STATES: ReadonlySet<string> = new Set<PaymentSagaState>([
  'LINK_CREATING',
  'PAYMENT_UNKNOWN',
  'CANCEL_REQUESTED',
  'CANCELLED_UNPAID',
  'PAID_FINALIZING',
  'BOOKING_CONFIRMED',
  'REFUND_PENDING',
  'REFUNDED',
  'MANUAL_REVIEW',
]);

export function isKnownPaymentSagaState(state: string): state is PaymentSagaState {
  return KNOWN_PAYMENT_SAGA_STATES.has(state);
}

/**
 * Fail-closed guard: returns true ONLY when the server explicitly reports
 * `AWAITING_PAYMENT` (and never in unknown, finalizing, confirmed, refund,
 * manual-review, or unrecognized states).
 */
export function canOfferPaymentAction(status: PaymentSagaStatus | null | undefined): boolean {
  if (!status) return false;
  if (!isKnownPaymentSagaState(status.state)) return false;
  if (PAY_AGAIN_BLOCKED_STATES.has(status.state)) return false;
  return status.state === 'AWAITING_PAYMENT';
}

/**
 * True only when the booking itself is confirmed with a server `confirmedAt` timestamp.
 * Checkout must still enforce server contact-verification proof separately before showing QR/PIN.
 */
export function isSagaBookingConfirmed(status: PaymentSagaStatus | null | undefined): boolean {
  return Boolean(status && status.state === 'BOOKING_CONFIRMED' && status.confirmedAt);
}

export function formatSagaVnd(amount: number, lang: 'vi' | 'en'): string {
  const safe = Number.isFinite(amount) ? Math.max(0, Math.round(amount)) : 0;
  const formatted = new Intl.NumberFormat(lang === 'en' ? 'en-US' : 'vi-VN', {
    maximumFractionDigits: 0,
  }).format(safe);
  return `${formatted} VND`;
}
