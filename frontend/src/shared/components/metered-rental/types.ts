import i18n, { getCurrentLanguage } from '@shared/i18n';

export type Phase =
  | 'AWAITING_PREPAYMENT'
  | 'READY'
  | 'ACTIVE'
  | 'SETTLEMENT_PENDING'
  | 'COMPLETED'
  | 'REVIEW_REQUIRED';

export type FundingState = 'NOT_FUNDED' | 'PENDING' | 'VERIFIED' | 'INSUFFICIENT';

export type RefundStatus = 'NONE' | 'DUE' | 'PROCESSING' | 'VERIFIED' | 'FAILED';

export type VoucherStatus =
  | 'NONE'
  | 'CHECKING'
  | 'RESERVED'
  | 'APPLIED'
  | 'INVALID'
  | 'EXPIRED'
  | 'INELIGIBLE';

export interface MeteredVoucherInfo {
  code: string;
  status: VoucherStatus;
  message: string;
  sponsor: 'PLATFORM' | 'VENUE';
  eligibleScopeNote?: string;
}

export interface MeteredRentalView {
  reservationId: string;
  courtName?: string;
  venueName?: string;
  customerName?: string;
  contactVerified?: boolean;
  phase: Phase;
  fundingState: FundingState;
  pendingTopUpAmount?: number;
  serverTime: string; // ISO UTC, display Asia/Ho_Chi_Minh
  scheduledStartAt: string;
  startedAt: string | null;
  stoppedAt: string | null;
  reservedUntil: string;
  hourlyRate: number; // integer VND
  billingUnitSeconds: number; // proposal: 60
  minimumBillableSeconds: number; // proposal: 60
  billableSeconds?: number;
  prepaidAmount: number; // only actual verified funds, not pending top-up
  grossAmount: number; // server amount / estimate for ACTIVE
  discountAmount: number;
  amountDue: number; // net total rental charge, before allocating prepayment
  additionalDue: number;
  refundDue: number;
  refundStatus: RefundStatus;
  voucher: MeteredVoucherInfo | null;
}

export type BookingMode = 'FIXED_SLOT' | 'METERED';

export interface LessorMeteredSettings {
  bookingMode: BookingMode;
  hourlyRate: number;
  billingUnitSeconds: number;
  minimumBillableSeconds: number;
  maxDurationMinutes: number;
  hardEndCapTime: string; // HH:mm local, e.g. '01:00'
  requireVerifiedPrepayment: boolean;
}

export type StaffActionKind = 'START' | 'STOP';

export interface StaffTerminalState {
  selectedAction: StaffActionKind | null;
  awaitingConfirmation: boolean;
  isSubmitting: boolean;
  duplicateBlockedMessage?: string | null;
  wrongVenueError?: string | null;
  offlineError?: string | null;
}

export function formatVnd(amount: number): string {
  const locale = getCurrentLanguage() === 'en' ? 'en-US' : 'vi-VN';
  return `${Math.round(amount).toLocaleString(locale)}₫`;
}

export function formatHcmDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const locale = getCurrentLanguage() === 'en' ? 'en-US' : 'vi-VN';
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour12: false,
  }).format(date);
}

export function formatHcmTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  const locale = getCurrentLanguage() === 'en' ? 'en-US' : 'vi-VN';
  return new Intl.DateTimeFormat(locale, {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(date);
}

export function formatDurationSeconds(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatBillableMinutesLabel(totalSeconds: number): string {
  const mins = Math.max(0, Math.ceil(totalSeconds / 60));
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  if (hours > 0 && remMins > 0) {
    return i18n.t('sharedExtra.metered.duration.hoursMinutes', { hours, remMins, mins });
  }
  if (hours > 0) {
    return i18n.t('sharedExtra.metered.duration.hours', { hours, mins });
  }
  return i18n.t('sharedExtra.metered.duration.minutes', { mins });
}

export function getPhaseMeta(phase: Phase): { label: string; toneClass: string } {
  switch (phase) {
    case 'AWAITING_PREPAYMENT':
      return { label: i18n.t('sharedExtra.metered.phases.AWAITING_PREPAYMENT'), toneClass: 'bg-amber-50 text-amber-900 border-amber-200' };
    case 'READY':
      return { label: i18n.t('sharedExtra.metered.phases.READY'), toneClass: 'bg-[#E7F7D4] text-[#16422C] border-[#B6E492]' };
    case 'ACTIVE':
      return { label: i18n.t('sharedExtra.metered.phases.ACTIVE'), toneClass: 'bg-[#EFF6FB] text-[#0E4F7E] border-[#BBDDF3]' };
    case 'SETTLEMENT_PENDING':
      return { label: i18n.t('sharedExtra.metered.phases.SETTLEMENT_PENDING'), toneClass: 'bg-amber-50 text-amber-900 border-amber-200' };
    case 'COMPLETED':
      return { label: i18n.t('sharedExtra.metered.phases.COMPLETED'), toneClass: 'bg-[#F1F6F2] text-[#16422C] border-[#CDE2D3]' };
    case 'REVIEW_REQUIRED':
      return { label: i18n.t('sharedExtra.metered.phases.REVIEW_REQUIRED'), toneClass: 'bg-rose-50 text-rose-800 border-rose-200' };
  }
}

export function getFundingStateMeta(state: FundingState): { label: string; toneClass: string } {
  switch (state) {
    case 'VERIFIED':
      return { label: i18n.t('sharedExtra.metered.funding.VERIFIED'), toneClass: 'bg-[#E7F7D4] text-[#16422C]' };
    case 'PENDING':
      return { label: i18n.t('sharedExtra.metered.funding.PENDING'), toneClass: 'bg-amber-100 text-amber-900' };
    case 'INSUFFICIENT':
      return { label: i18n.t('sharedExtra.metered.funding.INSUFFICIENT'), toneClass: 'bg-rose-100 text-rose-800' };
    case 'NOT_FUNDED':
      return { label: i18n.t('sharedExtra.metered.funding.NOT_FUNDED'), toneClass: 'bg-neutral-100 text-neutral-700' };
  }
}

export function getRefundStatusMeta(
  status: RefundStatus,
  phase: Phase,
): { label: string; toneClass: string; note: string } {
  if (phase === 'REVIEW_REQUIRED' || status === 'FAILED') {
    return {
      label: i18n.t('sharedExtra.metered.refund.FAILED.label'),
      toneClass: 'bg-rose-100 text-rose-800 border-rose-200',
      note: i18n.t('sharedExtra.metered.refund.FAILED.note'),
    };
  }
  switch (status) {
    case 'DUE':
      return {
        label: i18n.t('sharedExtra.metered.refund.DUE.label'),
        toneClass: 'bg-amber-100 text-amber-900 border-amber-200',
        note: i18n.t('sharedExtra.metered.refund.DUE.note'),
      };
    case 'PROCESSING':
      return {
        label: i18n.t('sharedExtra.metered.refund.PROCESSING.label'),
        toneClass: 'bg-[#EFF6FB] text-[#0E4F7E] border-[#BBDDF3]',
        note: i18n.t('sharedExtra.metered.refund.PROCESSING.note'),
      };
    case 'VERIFIED':
      return {
        label: i18n.t('sharedExtra.metered.refund.VERIFIED.label'),
        toneClass: 'bg-[#E7F7D4] text-[#16422C] border-[#B6E492]',
        note: i18n.t('sharedExtra.metered.refund.VERIFIED.note'),
      };
    case 'NONE':
    default:
      return {
        label: i18n.t('sharedExtra.metered.refund.NONE.label'),
        toneClass: 'bg-neutral-100 text-neutral-700 border-neutral-200',
        note: i18n.t('sharedExtra.metered.refund.NONE.note'),
      };
  }
}

export function getVoucherStatusMeta(status: VoucherStatus): { label: string; toneClass: string } {
  switch (status) {
    case 'CHECKING':
      return { label: i18n.t('sharedExtra.metered.voucherStatus.CHECKING'), toneClass: 'bg-[#EFF6FB] text-[#0E4F7E] border-[#BBDDF3]' };
    case 'RESERVED':
      return { label: i18n.t('sharedExtra.metered.voucherStatus.RESERVED'), toneClass: 'bg-[#FFFBEB] text-amber-900 border-amber-200' };
    case 'APPLIED':
      return { label: i18n.t('sharedExtra.metered.voucherStatus.APPLIED'), toneClass: 'bg-[#E7F7D4] text-[#16422C] border-[#B6E492]' };
    case 'INVALID':
      return { label: i18n.t('sharedExtra.metered.voucherStatus.INVALID'), toneClass: 'bg-rose-50 text-rose-800 border-rose-200' };
    case 'EXPIRED':
      return { label: i18n.t('sharedExtra.metered.voucherStatus.EXPIRED'), toneClass: 'bg-rose-50 text-rose-800 border-rose-200' };
    case 'INELIGIBLE':
      return { label: i18n.t('sharedExtra.metered.voucherStatus.INELIGIBLE'), toneClass: 'bg-amber-50 text-amber-900 border-amber-200' };
    case 'NONE':
    default:
      return { label: i18n.t('sharedExtra.metered.voucherStatus.NONE'), toneClass: 'bg-neutral-100 text-neutral-600 border-neutral-200' };
  }
}

export function isRentalSettledPhase(phase: Phase): boolean {
  return phase === 'SETTLEMENT_PENDING' || phase === 'COMPLETED' || phase === 'REVIEW_REQUIRED';
}
