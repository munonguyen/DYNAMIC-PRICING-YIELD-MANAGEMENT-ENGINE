import React from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  Play,
  ShieldAlert,
  Square,
  WifiOff,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  formatBillableMinutesLabel,
  formatHcmDateTime,
  formatVnd,
  getFundingStateMeta,
  getPhaseMeta,
  getRefundStatusMeta,
  type MeteredRentalView,
  type StaffActionKind,
  type StaffTerminalState,
} from './types';

export interface StaffMeteredTerminalProps {
  rental: MeteredRentalView;
  terminal: StaffTerminalState;
  stopPreviewRental?: MeteredRentalView;
  onRequestAction: (action: StaffActionKind) => void;
  onCancelConfirmation: () => void;
  onConfirmAction: (action: StaffActionKind) => void;
  onTriggerGuardDemo?: (
    kind: 'INSUFFICIENT' | 'WRONG_VENUE' | 'OFFLINE' | 'DUPLICATE' | 'CLEAR',
  ) => void;
  isPreview?: boolean;
}

export const StaffMeteredTerminal: React.FC<StaffMeteredTerminalProps> = ({
  rental,
  terminal,
  stopPreviewRental,
  onRequestAction,
  onCancelConfirmation,
  onConfirmAction,
  onTriggerGuardDemo,
  isPreview = true,
}) => {
  const { t } = useTranslation();
  const phaseMeta = getPhaseMeta(rental.phase);
  const fundingMeta = getFundingStateMeta(rental.fundingState);
  const statement = stopPreviewRental ?? rental;
  const statementRefundMeta = getRefundStatusMeta(statement.refundStatus, statement.phase);

  const hasVerifiedContact = rental.contactVerified === true;
  const isOffline = Boolean(terminal.offlineError);
  const statementVoucherStatus = statement.voucher?.status;
  const statementVoucherLabel =
    statementVoucherStatus === 'RESERVED'
      ? t('sharedExtra.metered.staffTerminal.voucherReserved')
      : statementVoucherStatus === 'INELIGIBLE'
        ? t('sharedExtra.metered.staffTerminal.voucherIneligible')
        : statementVoucherStatus === 'EXPIRED'
          ? t('sharedExtra.metered.staffTerminal.voucherExpired')
          : statementVoucherStatus === 'INVALID'
            ? t('sharedExtra.metered.staffTerminal.voucherInvalid')
            : t('sharedExtra.metered.staffTerminal.voucherApplied');

  const canStart =
    rental.phase === 'READY' &&
    rental.fundingState === 'VERIFIED' &&
    hasVerifiedContact &&
    !terminal.isSubmitting &&
    !terminal.wrongVenueError &&
    !isOffline;

  const canStop =
    rental.phase === 'ACTIVE' &&
    !terminal.isSubmitting &&
    !terminal.wrongVenueError &&
    !isOffline;

  return (
    <section
      aria-labelledby="staff-terminal-heading"
      className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-xs space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[#0F172A] px-3 py-1 text-[11px] font-bold text-[#E7F7D4]">
              {t('sharedExtra.metered.staffTerminal.badge')}
            </span>
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${phaseMeta.toneClass}`}
            >
              {phaseMeta.label}
            </span>
          </div>
          <h2 id="staff-terminal-heading" className="mt-2 text-lg font-bold text-[#0F172A]">
            {t('sharedExtra.metered.staffTerminal.heading')}
          </h2>
          <p className="text-xs text-neutral-500">
            {t('sharedExtra.metered.staffTerminal.subheading')}
          </p>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-[#F8FAF8] px-3.5 py-2 text-xs">
          <div className="text-neutral-500">
            {t('sharedExtra.metered.staffTerminal.orderLabel')}{' '}
            <strong className="text-[#0F172A]">{rental.reservationId}</strong>
          </div>
          <div className="mt-0.5 font-semibold text-[#16422C]">
            {rental.customerName || t('sharedExtra.metered.staffTerminal.defaultCustomer')} •{' '}
            {rental.courtName || t('sharedExtra.metered.staffTerminal.defaultCourt')}
          </div>
        </div>
      </div>

      {/* Explicit Error & Guard Banners */}
      {terminal.wrongVenueError ? (
        <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-900">
          <AlertOctagon className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <div>
            <strong>{t('sharedExtra.metered.staffTerminal.wrongVenueLead')}</strong> {terminal.wrongVenueError}
          </div>
        </div>
      ) : null}

      {terminal.offlineError ? (
        <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <div>
            <strong>{t('sharedExtra.metered.staffTerminal.offlineLead')}</strong> {terminal.offlineError}
          </div>
        </div>
      ) : null}

      {terminal.duplicateBlockedMessage ? (
        <div role="status" className="flex items-start gap-2.5 rounded-2xl border border-[#BBDDF3] bg-[#EFF6FB] px-4 py-3 text-xs text-[#0E4F7E]">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div>
            <strong>{t('sharedExtra.metered.staffTerminal.duplicateLead')}</strong> {terminal.duplicateBlockedMessage}
          </div>
        </div>
      ) : null}

      {(rental.fundingState !== 'VERIFIED' || !hasVerifiedContact) ? (
        <div role="alert" className="flex items-start gap-2.5 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-900">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
          <div>
            <strong>{t('sharedExtra.metered.staffTerminal.ineligibleLead')}</strong>{' '}
            {!hasVerifiedContact
              ? t('sharedExtra.metered.staffTerminal.unverifiedContact')
              : t('sharedExtra.metered.staffTerminal.verifiedFundsSnippet', {
                  label: fundingMeta.label,
                  amount: formatVnd(rental.prepaidAmount),
                })}{' '}
            {t('sharedExtra.metered.staffTerminal.startLockedNote')}
          </div>
        </div>
      ) : null}

      {/* Completely Separate START and STOP Panels */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div
          className={`rounded-2xl border p-4 space-y-3 ${
            canStart ? 'border-[#B6E492] bg-[#F4FBF0]' : 'border-neutral-200 bg-neutral-50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-[#16422C]">
              {t('sharedExtra.metered.staffTerminal.startPanelTitle')}
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-semibold text-neutral-600 border border-neutral-200">
              {t('sharedExtra.metered.staffTerminal.startOnlyBadge')}
            </span>
          </div>
          <p className="text-xs text-neutral-600">
            {t('sharedExtra.metered.staffTerminal.startPanelDescLead')} <strong>READY</strong>{' '}
            {t('sharedExtra.metered.staffTerminal.startPanelDescTail')}
          </p>
          <button
            type="button"
            disabled={!canStart}
            onClick={() => onRequestAction('START')}
            className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#16422C] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#1E563A] disabled:cursor-not-allowed disabled:bg-neutral-300 disabled:text-neutral-600"
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            <span>
              {terminal.isSubmitting && terminal.selectedAction === 'START'
                ? t('sharedExtra.metered.staffTerminal.startingBtn')
                : t('sharedExtra.metered.staffTerminal.startBtn')}
            </span>
          </button>
        </div>

        <div
          className={`rounded-2xl border p-4 space-y-3 ${
            canStop ? 'border-amber-300 bg-amber-50/60' : 'border-neutral-200 bg-neutral-50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wide text-[#9A3412]">
              {t('sharedExtra.metered.staffTerminal.stopPanelTitle')}
            </span>
            <span className="rounded-full bg-white px-2 py-0.5 text-[10.5px] font-semibold text-neutral-600 border border-neutral-200">
              {t('sharedExtra.metered.staffTerminal.stopOnlyBadge')}
            </span>
          </div>
          <p className="text-xs text-neutral-600">
            {t('sharedExtra.metered.staffTerminal.stopPanelDescLead')} <strong>ACTIVE</strong>
            {t('sharedExtra.metered.staffTerminal.stopPanelDescTail')}
          </p>
          <button
            type="button"
            disabled={!canStop}
            onClick={() => onRequestAction('STOP')}
            className="inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#D9532F] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#C04423] disabled:cursor-not-allowed disabled:bg-neutral-300 disabled:text-neutral-600"
          >
            <Square className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              {terminal.isSubmitting && terminal.selectedAction === 'STOP'
                ? t('sharedExtra.metered.staffTerminal.stoppingBtn')
                : t('sharedExtra.metered.staffTerminal.stopBtn')}
            </span>
          </button>
        </div>
      </div>

      {/* Explicit Confirmation Panel */}
      {terminal.awaitingConfirmation && terminal.selectedAction === 'START' ? (
        <div
          role="dialog"
          aria-label={t('sharedExtra.metered.staffTerminal.confirmStartAria')}
          className="rounded-2xl border-2 border-[#16422C] bg-[#F1F6F2] p-4 space-y-3"
        >
          <div className="flex items-center gap-2 text-sm font-bold text-[#16422C]">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {t('sharedExtra.metered.staffTerminal.confirmStartTitle')}
          </div>
          <p className="text-xs text-neutral-700">
            {t('sharedExtra.metered.staffTerminal.confirmStartDescLead', {
              rate: formatVnd(rental.hourlyRate),
              unit: rental.billingUnitSeconds,
            })}{' '}
            <strong className="tabular-nums">{formatVnd(rental.prepaidAmount)}</strong>.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!canStart}
              onClick={() => onConfirmAction('START')}
              className="cursor-pointer rounded-xl bg-[#16422C] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#1E563A] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {t('sharedExtra.metered.staffTerminal.confirmStartBtn')}
            </button>
            <button
              type="button"
              disabled={terminal.isSubmitting}
              onClick={onCancelConfirmation}
              className="cursor-pointer rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              {t('sharedExtra.metered.staffTerminal.cancelBtn')}
            </button>
          </div>
        </div>
      ) : null}

      {terminal.awaitingConfirmation && terminal.selectedAction === 'STOP' ? (
        <div
          role="dialog"
          aria-label={t('sharedExtra.metered.staffTerminal.confirmStopAria')}
          className="rounded-2xl border-2 border-[#D9532F] bg-[#FEF3EF] p-4 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm font-bold text-[#9A3412]">
              {t('sharedExtra.metered.staffTerminal.confirmStopTitle')}
            </div>
            <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${statementRefundMeta.toneClass}`}>
              {statementRefundMeta.label}
            </span>
          </div>

          <dl className="divide-y divide-neutral-200/80 rounded-xl border border-neutral-200 bg-white px-3.5 text-xs">
            <div className="flex items-center justify-between py-2">
              <dt className="text-neutral-600">{t('sharedExtra.metered.staffTerminal.startStopTimeLabel')}</dt>
              <dd className="font-semibold tabular-nums text-[#0F172A]">
                {formatHcmDateTime(statement.startedAt)} → {formatHcmDateTime(statement.stoppedAt || statement.serverTime)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-neutral-600">{t('sharedExtra.metered.staffTerminal.billableDurationLabel')}</dt>
              <dd className="font-bold text-[#0F172A]">
                {statement.billableSeconds == null
                  ? t('sharedExtra.metered.staffTerminal.awaitingServerStatement')
                  : formatBillableMinutesLabel(statement.billableSeconds)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-neutral-600">{t('sharedExtra.metered.staffTerminal.grossRentLabel')}</dt>
              <dd className="font-bold tabular-nums text-[#0F172A]">{formatVnd(statement.grossAmount)}</dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-neutral-600">
                Voucher ({statement.voucher?.code || t('sharedExtra.metered.staffTerminal.noVoucher')}) —{' '}
                {statementVoucherLabel}
              </dt>
              <dd className="font-bold tabular-nums text-[#16422C]">
                {statement.discountAmount > 0 ? `-${formatVnd(statement.discountAmount)}` : formatVnd(0)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="font-semibold text-[#0F172A]">{t('sharedExtra.metered.staffTerminal.finalTotalDueLabel')}</dt>
              <dd className="font-bold tabular-nums text-[#0F172A]">{formatVnd(statement.amountDue)}</dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="text-neutral-600">{t('sharedExtra.metered.staffTerminal.verifiedPrepaidLabel')}</dt>
              <dd className="font-bold tabular-nums text-[#0F172A]">{formatVnd(statement.prepaidAmount)}</dd>
            </div>
            <div className="flex items-center justify-between py-2">
              <dt className="font-bold text-[#0E4F7E]">{t('sharedExtra.metered.staffTerminal.additionalOrRefundLabel')}</dt>
              <dd className="font-bold tabular-nums text-[#0E4F7E]">
                {statement.additionalDue > 0
                  ? t('sharedExtra.metered.staffTerminal.needCollectMore', { amount: formatVnd(statement.additionalDue) })
                  : t('sharedExtra.metered.staffTerminal.refundDueLine', {
                      amount: formatVnd(statement.refundDue),
                      status: statementRefundMeta.label,
                    })}
              </dd>
            </div>
          </dl>

          <p className="text-[11.5px] font-medium text-[#9A3412]">
            {t('sharedExtra.metered.staffTerminal.stopNoticeLead')} <strong>{statementRefundMeta.label}</strong>{' '}
            {t('sharedExtra.metered.staffTerminal.stopNoticeTail', { amount: formatVnd(statement.refundDue) })}
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!canStop}
              onClick={() => onConfirmAction('STOP')}
              className="cursor-pointer rounded-xl bg-[#D9532F] px-4 py-2.5 text-xs font-bold text-white hover:bg-[#C04423] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {t('sharedExtra.metered.staffTerminal.confirmStopBtn')}
            </button>
            <button
              type="button"
              disabled={terminal.isSubmitting}
              onClick={onCancelConfirmation}
              className="cursor-pointer rounded-xl border border-neutral-300 bg-white px-4 py-2.5 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              {t('sharedExtra.metered.staffTerminal.backToReviewBtn')}
            </button>
          </div>
        </div>
      ) : null}

      {/* Preview Guard Simulator Buttons */}
      {isPreview && onTriggerGuardDemo ? (
        <div className="border-t border-neutral-100 pt-3">
          <div className="mb-2 text-[11px] font-semibold text-neutral-500">
            {t('sharedExtra.metered.staffTerminal.guardDemoTitle')}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => onTriggerGuardDemo('INSUFFICIENT')}
              className="cursor-pointer rounded-full border border-neutral-200 bg-[#F8FAF8] px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:border-rose-400"
            >
              {t('sharedExtra.metered.staffTerminal.guardInsufficient')}
            </button>
            <button
              type="button"
              onClick={() => onTriggerGuardDemo('WRONG_VENUE')}
              className="cursor-pointer rounded-full border border-neutral-200 bg-[#F8FAF8] px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:border-rose-400"
            >
              {t('sharedExtra.metered.staffTerminal.guardWrongVenue')}
            </button>
            <button
              type="button"
              onClick={() => onTriggerGuardDemo('OFFLINE')}
              className="cursor-pointer rounded-full border border-neutral-200 bg-[#F8FAF8] px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:border-amber-400"
            >
              {t('sharedExtra.metered.staffTerminal.guardOffline')}
            </button>
            <button
              type="button"
              onClick={() => onTriggerGuardDemo('DUPLICATE')}
              className="cursor-pointer rounded-full border border-neutral-200 bg-[#F8FAF8] px-2.5 py-1 text-[11px] font-semibold text-neutral-700 hover:border-[#0E4F7E]"
            >
              {t('sharedExtra.metered.staffTerminal.guardDuplicate')}
            </button>
            <button
              type="button"
              onClick={() => onTriggerGuardDemo('CLEAR')}
              className="cursor-pointer rounded-full border border-neutral-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-[#16422C]"
            >
              {t('sharedExtra.metered.staffTerminal.guardClear')}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
};
