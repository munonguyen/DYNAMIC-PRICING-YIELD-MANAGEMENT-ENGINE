import i18n from '@/i18n';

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
  hardEndCapTime: string;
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
  const safe = Math.round(amount || 0);
  return `${safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.')}₫`;
}

function toHcmParts(iso: string | null | undefined) {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  // Deterministic UTC+7 offset for Asia/Ho_Chi_Minh (Vietnam has no DST)
  const d = new Date(ms + 7 * 3600_000);
  return {
    hh: String(d.getUTCHours()).padStart(2, '0'),
    mm: String(d.getUTCMinutes()).padStart(2, '0'),
    ss: String(d.getUTCSeconds()).padStart(2, '0'),
    dd: String(d.getUTCDate()).padStart(2, '0'),
    mo: String(d.getUTCMonth() + 1).padStart(2, '0'),
    yy: d.getUTCFullYear(),
  };
}

export function formatHcmDateTime(iso: string | null | undefined): string {
  const p = toHcmParts(iso);
  if (!p) return '—';
  return `${p.hh}:${p.mm}:${p.ss} ${p.dd}/${p.mo}/${p.yy}`;
}

export function formatHcmTime(iso: string | null | undefined): string {
  const p = toHcmParts(iso);
  if (!p) return '—';
  return `${p.hh}:${p.mm}`;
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
    return i18n.t('metered.durationHoursMins', { hours, mins: remMins, total: mins });
  }
  if (hours > 0) {
    return i18n.t('metered.durationHours', { hours, total: mins });
  }
  return i18n.t('metered.durationMins', { total: mins });
}

export function getPhaseBadgePalette(phase: Phase) {
  switch (phase) {
    case 'AWAITING_PREPAYMENT':
      return { label: i18n.t('metered.phase.AWAITING_PREPAYMENT'), bg: '#FFFBEB', text: '#92400E', border: '#FCD34D' };
    case 'READY':
      return { label: i18n.t('metered.phase.READY'), bg: '#E7F7D4', text: '#16422C', border: '#86EFAC' };
    case 'ACTIVE':
      return { label: i18n.t('metered.phase.ACTIVE'), bg: '#EFF6FB', text: '#0E4F7E', border: '#7DD3FC' };
    case 'SETTLEMENT_PENDING':
      return { label: i18n.t('metered.phase.SETTLEMENT_PENDING'), bg: '#FFFBEB', text: '#92400E', border: '#FCD34D' };
    case 'COMPLETED':
      return { label: i18n.t('metered.phase.COMPLETED'), bg: '#F1F6F2', text: '#16422C', border: '#BBF7D0' };
    case 'REVIEW_REQUIRED':
      return { label: i18n.t('metered.phase.REVIEW_REQUIRED'), bg: '#FEF2F2', text: '#DC2626', border: '#FCA5A5' };
  }
}

export function getFundingBadgePalette(state: FundingState) {
  switch (state) {
    case 'VERIFIED':
      return { label: i18n.t('metered.funding.VERIFIED'), bg: '#E7F7D4', text: '#16422C' };
    case 'PENDING':
      return { label: i18n.t('metered.funding.PENDING'), bg: '#FEF3C7', text: '#92400E' };
    case 'INSUFFICIENT':
      return { label: i18n.t('metered.funding.INSUFFICIENT'), bg: '#FEE2E2', text: '#DC2626' };
    case 'NOT_FUNDED':
      return { label: i18n.t('metered.funding.NOT_FUNDED'), bg: '#F1F5F9', text: '#475569' };
  }
}

export function getRefundStatusPalette(status: RefundStatus, phase: Phase) {
  if (phase === 'REVIEW_REQUIRED' || status === 'FAILED') {
    return {
      label: i18n.t('metered.refund.REVIEW_LABEL'),
      bg: '#FEE2E2',
      text: '#DC2626',
      border: '#FCA5A5',
      note: i18n.t('metered.refund.REVIEW_NOTE'),
    };
  }
  switch (status) {
    case 'DUE':
      return {
        label: i18n.t('metered.refund.DUE_LABEL'),
        bg: '#FEF3C7',
        text: '#92400E',
        border: '#FCD34D',
        note: i18n.t('metered.refund.DUE_NOTE'),
      };
    case 'PROCESSING':
      return {
        label: i18n.t('metered.refund.PROCESSING_LABEL'),
        bg: '#EFF6FB',
        text: '#0E4F7E',
        border: '#BAE6FD',
        note: i18n.t('metered.refund.PROCESSING_NOTE'),
      };
    case 'VERIFIED':
      return {
        label: i18n.t('metered.refund.VERIFIED_LABEL'),
        bg: '#E7F7D4',
        text: '#16422C',
        border: '#86EFAC',
        note: i18n.t('metered.refund.VERIFIED_NOTE'),
      };
    case 'NONE':
    default:
      return {
        label: i18n.t('metered.refund.NONE_LABEL'),
        bg: '#F1F5F9',
        text: '#475569',
        border: '#CBD5E1',
        note: i18n.t('metered.refund.NONE_NOTE'),
      };
  }
}

export function getVoucherStatusPalette(status: VoucherStatus) {
  switch (status) {
    case 'CHECKING':
      return { label: i18n.t('metered.voucherStatus.CHECKING'), bg: '#EFF6FB', text: '#0E4F7E', border: '#BAE6FD' };
    case 'RESERVED':
      return { label: i18n.t('metered.voucherStatus.RESERVED'), bg: '#FFFBEB', text: '#92400E', border: '#FCD34D' };
    case 'APPLIED':
      return { label: i18n.t('metered.voucherStatus.APPLIED'), bg: '#E7F7D4', text: '#16422C', border: '#86EFAC' };
    case 'INVALID':
      return { label: i18n.t('metered.voucherStatus.INVALID'), bg: '#FEF2F2', text: '#DC2626', border: '#FCA5A5' };
    case 'EXPIRED':
      return { label: i18n.t('metered.voucherStatus.EXPIRED'), bg: '#FEF2F2', text: '#DC2626', border: '#FCA5A5' };
    case 'INELIGIBLE':
      return { label: i18n.t('metered.voucherStatus.INELIGIBLE'), bg: '#FFFBEB', text: '#92400E', border: '#FCD34D' };
    case 'NONE':
    default:
      return { label: i18n.t('metered.voucherStatus.NONE'), bg: '#F1F5F9', text: '#475569', border: '#CBD5E1' };
  }
}

export function isRentalSettledPhase(phase: Phase): boolean {
  return phase === 'SETTLEMENT_PENDING' || phase === 'COMPLETED' || phase === 'REVIEW_REQUIRED';
}
