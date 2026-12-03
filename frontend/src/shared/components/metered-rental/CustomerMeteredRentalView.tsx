import React from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Info,
  QrCode,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { VoucherEntryCard } from './VoucherEntryCard';
import {
  formatBillableMinutesLabel,
  formatDurationSeconds,
  formatHcmDateTime,
  formatHcmTime,
  formatVnd,
  getFundingStateMeta,
  getPhaseMeta,
  getRefundStatusMeta,
  type MeteredRentalView,
} from './types';

export interface CustomerMeteredRentalViewProps {
  rental: MeteredRentalView;
  capHours: number;
  onCapHoursChange?: (hours: number) => void;
  draftVoucherCode: string;
  onDraftVoucherCodeChange: (code: string) => void;
  onApplyVoucher: (code: string) => void;
  onRemoveVoucher: () => void;
  onQuickSelectSampleVoucher?: (code: string) => void;
  displayElapsedSeconds?: number;
  onOpenStaffEndFlow?: () => void;
  isPreview?: boolean;
}

const CAP_OPTIONS = [
  { hours: 2, labelKey: 'sharedExtra.metered.customerView.cap2h' },
  { hours: 3, labelKey: 'sharedExtra.metered.customerView.cap3h' },
  { hours: 4, labelKey: 'sharedExtra.metered.customerView.cap4h' },
] as const;

export const CustomerMeteredRentalView: React.FC<CustomerMeteredRentalViewProps> = ({
  rental,
  capHours,
  onCapHoursChange,
  draftVoucherCode,
  onDraftVoucherCodeChange,
  onApplyVoucher,
  onRemoveVoucher,
  onQuickSelectSampleVoucher,
  displayElapsedSeconds,
  onOpenStaffEndFlow,
  isPreview = true,
}) => {
  const { t } = useTranslation();
  const phaseMeta = getPhaseMeta(rental.phase);
  const fundingMeta = getFundingStateMeta(rental.fundingState);
  const refundMeta = getRefundStatusMeta(rental.refundStatus, rental.phase);

  const capHoldExample = capHours * rental.hourlyRate;
  const elapsedSec = displayElapsedSeconds ?? rental.billableSeconds ?? 0;
  const budgetCap = Math.max(1, rental.prepaidAmount || capHoldExample);
  const usedRatio = Math.min(100, Math.round((rental.grossAmount / budgetCap) * 100));
  const remainingBudget = Math.max(0, rental.prepaidAmount - rental.grossAmount);
  const nearExhaustion =
    rental.phase === 'ACTIVE' &&
    rental.prepaidAmount > 0 &&
    (usedRatio >= 80 || remainingBudget <= Math.round(rental.hourlyRate * 0.25));

  const isVoucherPending = rental.voucher?.status === 'CHECKING';
  const showSettledStatement =
    rental.phase === 'SETTLEMENT_PENDING' ||
    rental.phase === 'COMPLETED' ||
    rental.phase === 'REVIEW_REQUIRED';

  return (
    <div className="space-y-4">
      {/* Header Summary */}
      <article className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-full bg-[#16422C] px-3 py-1 text-[11px] font-bold text-[#E7F7D4]">
                {t('sharedExtra.metered.customerView.badge')}
              </span>
              <span
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${phaseMeta.toneClass}`}
              >
                {phaseMeta.label}
              </span>
            </div>
            <h2 className="mt-2.5 text-lg font-bold tracking-tight text-[#0F172A]">
              {rental.courtName || t('sharedExtra.metered.customerView.defaultCourt')}
            </h2>
            <p className="mt-0.5 text-xs text-neutral-500">
              {t('sharedExtra.metered.customerView.reservationPrefix')}{' '}
              <strong className="text-[#0F172A]">{rental.reservationId}</strong> •{' '}
              {t('sharedExtra.metered.customerView.scheduledStartPrefix')}{' '}
              <strong className="tabular-nums text-[#0F172A]">
                {formatHcmTime(rental.scheduledStartAt)}
              </strong>{' '}
              {t('sharedExtra.metered.customerView.hcmTimezoneSuffix')}
            </p>
          </div>

          <div className="rounded-2xl border border-neutral-200 bg-[#F8FAF8] px-3.5 py-2.5 text-left sm:text-right">
            <div className="text-[11px] font-medium text-neutral-500">{t('sharedExtra.metered.customerView.appliedRateLabel')}</div>
            <div className="text-lg font-bold tabular-nums text-[#16422C]">
              {formatVnd(rental.hourlyRate)}
              <span className="text-xs font-medium text-neutral-500">{t('sharedExtra.metered.customerView.perHour')}</span>
            </div>
          </div>
        </div>

        {/* Cap selector & Prepayment vs Estimate Separation */}
        <div className="rounded-2xl border border-neutral-200 bg-[#F8FAF8] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-[#0F172A]">
              {t('sharedExtra.metered.customerView.capSectionTitle')}
            </span>
            <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${fundingMeta.toneClass}`}>
              {fundingMeta.label}
            </span>
          </div>

          {onCapHoursChange ? (
            <div className="space-y-1.5">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="radiogroup" aria-label={t('sharedExtra.metered.customerView.capRadioAria')}>
                {CAP_OPTIONS.map((opt) => {
                  const selected = capHours === opt.hours;
                  const capEditable =
                    rental.phase === 'AWAITING_PREPAYMENT' && rental.fundingState !== 'VERIFIED';
                  return (
                    <button
                      key={opt.hours}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      disabled={!capEditable}
                      onClick={() => {
                        if (capEditable) onCapHoursChange(opt.hours);
                      }}
                      className={`cursor-pointer rounded-xl border px-3 py-2 text-left text-xs transition disabled:cursor-not-allowed disabled:opacity-65 ${
                        selected
                          ? 'border-[#16422C] bg-[#16422C] text-white'
                          : 'border-neutral-200 bg-white text-[#0F172A] hover:border-[#16422C]'
                      }`}
                    >
                      <div className="font-bold">{t(opt.labelKey)}</div>
                      <div className={`mt-0.5 tabular-nums ${selected ? 'text-[#E7F7D4]' : 'text-neutral-500'}`}>
                        {t('sharedExtra.metered.customerView.holdPrefix', { amount: formatVnd(opt.hours * rental.hourlyRate) })}
                      </div>
                    </button>
                  );
                })}
              </div>
              {rental.phase !== 'AWAITING_PREPAYMENT' || rental.fundingState === 'VERIFIED' ? (
                <p className="text-[11px] text-neutral-500">
                  {t('sharedExtra.metered.customerView.capLockedNote', { hours: capHours })}
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-3">
            <div className="rounded-xl border border-neutral-200 bg-white p-3">
              <div className="text-[11px] font-medium text-neutral-500">
                {t('sharedExtra.metered.customerView.prepaidCapLabel', { hours: capHours })}
              </div>
              <div className="mt-1 text-base font-bold tabular-nums text-[#0F172A]">
                {formatVnd(rental.prepaidAmount > 0 ? rental.prepaidAmount : capHoldExample)}
              </div>
              <div className="mt-0.5 text-[11px] text-neutral-500">
                {t('sharedExtra.metered.customerView.verifiedActualLabel')}{' '}
                <strong className="tabular-nums">{formatVnd(rental.prepaidAmount)}</strong>
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-3">
              <div className="text-[11px] font-medium text-neutral-500">
                {rental.phase === 'COMPLETED'
                  ? t('sharedExtra.metered.customerView.settledRentLabel')
                  : t('sharedExtra.metered.customerView.estimatedRentLabel')}
              </div>
              <div className="mt-1 text-base font-bold tabular-nums text-[#0F172A]">
                {formatVnd(rental.grossAmount)}
              </div>
              <div className="mt-0.5 text-[11px] text-neutral-500">
                {isVoucherPending
                  ? t('sharedExtra.metered.customerView.voucherCheckingNote')
                  : rental.discountAmount > 0
                    ? t('sharedExtra.metered.customerView.afterVoucherNote', { amount: formatVnd(rental.amountDue) })
                    : t('sharedExtra.metered.customerView.perActualMinuteNote')}
              </div>
            </div>

            <div className="rounded-xl border border-neutral-200 bg-white p-3">
              <div className="text-[11px] font-medium text-neutral-500">
                {t('sharedExtra.metered.customerView.diffRefundLabel')}
              </div>
              <div className="mt-1 text-base font-bold tabular-nums text-[#0E4F7E]">
                {rental.refundDue > 0
                  ? `${formatVnd(rental.refundDue)} (${refundMeta.label})`
                  : rental.additionalDue > 0
                    ? t('sharedExtra.metered.customerView.collectMore', { amount: formatVnd(rental.additionalDue) })
                    : formatVnd(0)}
              </div>
              <div className="mt-0.5 text-[11px] text-neutral-500">
                {t('sharedExtra.metered.customerView.settledAtStopNote')}
              </div>
            </div>
          </div>

          {rental.fundingState === 'PENDING' && (rental.pendingTopUpAmount ?? 0) > 0 ? (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {t('sharedExtra.metered.customerView.pendingTopUpLead')}{' '}
              <strong>{formatVnd(rental.pendingTopUpAmount ?? 0)}</strong>{' '}
              {t('sharedExtra.metered.customerView.pendingTopUpTail', { amount: formatVnd(rental.prepaidAmount) })}
            </div>
          ) : null}

          <div className="rounded-xl border border-neutral-200 bg-white px-3.5 py-2.5 text-[11.5px] text-neutral-600 space-y-1">
            <div className="flex items-center gap-1.5 font-semibold text-[#0F172A]">
              <Info className="h-3.5 w-3.5 text-[#0E4F7E]" aria-hidden="true" />
              {t('sharedExtra.metered.customerView.rulesTitle')}
            </div>
            <p>
              {t('sharedExtra.metered.customerView.ruleUnitPrefix')}{' '}
              <strong>{t('sharedExtra.metered.customerView.ruleUnitMid', { seconds: rental.billingUnitSeconds })}</strong>{' '}
              {t('sharedExtra.metered.customerView.ruleUnitAfter')}{' '}
              <strong>{t('sharedExtra.metered.customerView.ruleMinSuffix', { seconds: rental.minimumBillableSeconds })}</strong>{' '}
              {t('sharedExtra.metered.customerView.ruleMinEnd')}
            </p>
            <p>
              {t('sharedExtra.metered.customerView.ruleRefund', {
                amount: formatVnd(capHoldExample),
                hours: capHours,
              })}
            </p>
          </div>
        </div>
      </article>

      {/* Voucher Entry */}
      <VoucherEntryCard
        draftCode={draftVoucherCode}
        onDraftCodeChange={onDraftVoucherCodeChange}
        voucher={rental.voucher}
        discountAmount={rental.discountAmount}
        phase={rental.phase}
        onApplyVoucher={onApplyVoucher}
        onRemoveVoucher={onRemoveVoucher}
        onQuickSelectSample={onQuickSelectSampleVoucher}
      />

      {/* AWAITING PREPAYMENT */}
      {rental.phase === 'AWAITING_PREPAYMENT' ? (
        <section className="rounded-3xl border border-amber-200 bg-amber-50/70 p-5 space-y-3">
          <div className="flex items-start gap-3">
            <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" aria-hidden="true" />
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-amber-950">
                {t('sharedExtra.metered.customerView.awaitingTitle')}
              </h3>
              <p className="text-xs leading-relaxed text-amber-900">
                {t('sharedExtra.metered.customerView.awaitingBodyLead')}{' '}
                <strong>{t('sharedExtra.metered.customerView.awaitingReady')}</strong>{' '}
                {t('sharedExtra.metered.customerView.awaitingBodyMid')}
                <strong>{formatVnd(capHoldExample)}</strong>
                {t('sharedExtra.metered.customerView.awaitingBodyTail')}
              </p>
              {isPreview ? (
                <p className="text-[11px] font-semibold text-amber-800">
                  {t('sharedExtra.metered.customerView.awaitingPreviewNote')}
                </p>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}

      {/* READY STATE: NON-SCANNABLE PLACEHOLDER + NO CUSTOMER START */}
      {rental.phase === 'READY' ? (
        <section
          aria-labelledby="ready-qr-heading"
          className="rounded-3xl border border-[#B6E492] bg-white p-5 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 id="ready-qr-heading" className="text-base font-bold text-[#16422C]">
                {t('sharedExtra.metered.customerView.readyTitle')}
              </h3>
              <p className="text-xs text-neutral-600">
                {t('sharedExtra.metered.customerView.readyDesc')}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F7D4] px-2.5 py-1 text-[11px] font-semibold text-[#16422C]">
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                {t('sharedExtra.metered.customerView.readyPrepaidBadge', { amount: formatVnd(rental.prepaidAmount) })}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#E7F7D4] px-2.5 py-1 text-[11px] font-semibold text-[#16422C]">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                {rental.contactVerified
                  ? t('sharedExtra.metered.customerView.contactVerified')
                  : t('sharedExtra.metered.customerView.contactNeedVerify')}
              </span>
            </div>
          </div>

          <div className="flex flex-col items-center rounded-2xl border-2 border-dashed border-neutral-300 bg-[#F8FAF8] p-5 text-center">
            <div
              aria-label={t('sharedExtra.metered.customerView.nonScannableAria')}
              className="flex h-36 w-36 flex-col items-center justify-center rounded-2xl border border-neutral-300 bg-white p-3 text-neutral-500"
            >
              <QrCode className="h-14 w-14 text-neutral-400" strokeWidth={1.5} aria-hidden="true" />
              <span className="mt-2 rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-900">
                {t('sharedExtra.metered.customerView.nonScannableStamp')}
              </span>
            </div>
            <p className="mt-3 text-xs font-bold text-[#0F172A]">
              {t('sharedExtra.metered.customerView.nonScannableHeadline')}
            </p>
            <p className="mt-1 max-w-md text-[11.5px] text-neutral-500">
              {t('sharedExtra.metered.customerView.nonScannableDesc')}
            </p>
          </div>
        </section>
      ) : null}

      {/* ACTIVE STATE: DISPLAY-ONLY METER + EXHAUSTION WARNING + BACKGROUND DISCLOSURE */}
      {rental.phase === 'ACTIVE' ? (
        <section
          aria-labelledby="active-meter-heading"
          className="rounded-3xl bg-[#0B2217] p-5 text-white shadow-sm space-y-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-bold text-[#E7F7D4]">
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {t('sharedExtra.metered.customerView.activeBadge')}
              </div>
              <h3 id="active-meter-heading" className="mt-2 text-2xl font-bold tabular-nums text-white">
                {formatDurationSeconds(elapsedSec)}
              </h3>
              <p className="text-[11.5px] text-white/75">
                {t('sharedExtra.metered.customerView.activeTimerDisclaimer')}
              </p>
            </div>

            <div className="rounded-2xl border border-white/15 bg-white/10 px-3.5 py-2.5 text-left sm:text-right">
              <div className="text-[11px] text-white/70">{t('sharedExtra.metered.customerView.serverStartLabel')}</div>
              <div className="text-xs font-bold tabular-nums text-[#E7F7D4]">
                {formatHcmDateTime(rental.startedAt)}
              </div>
              <div className="mt-1 text-[11px] text-white/75 tabular-nums">
                {t('sharedExtra.metered.customerView.reservedUntil', { time: formatHcmTime(rental.reservedUntil) })}
              </div>
            </div>
          </div>

          {/* Budget Progress Bar */}
          <div className="rounded-2xl border border-white/10 bg-white/8 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-white/80">
                {t('sharedExtra.metered.customerView.currentEstimate')}{' '}
                <strong className="tabular-nums text-white">{formatVnd(rental.grossAmount)}</strong>
              </span>
              <span className="text-[#E7F7D4]">
                {t('sharedExtra.metered.customerView.prepaidBudget')}{' '}
                <strong className="tabular-nums">{formatVnd(rental.prepaidAmount)}</strong>
              </span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/15">
              <div
                className={`h-full rounded-full transition-all ${
                  nearExhaustion ? 'bg-amber-400' : 'bg-[#A3E635]'
                }`}
                style={{ width: `${usedRatio}%` }}
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/75">
              <span>{t('sharedExtra.metered.customerView.rateInline', { rate: formatVnd(rental.hourlyRate) })}</span>
              <span className="tabular-nums">
                {t('sharedExtra.metered.customerView.remainingBudgetLabel')}{' '}
                <strong className="text-white">{formatVnd(remainingBudget)}</strong>
              </span>
            </div>
          </div>

          {nearExhaustion ? (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-2xl border border-amber-300/60 bg-amber-400/20 px-3.5 py-3 text-xs text-amber-100"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
              <div>
                <strong>{t('sharedExtra.metered.customerView.nearCapLead')}</strong>{' '}
                {t('sharedExtra.metered.customerView.nearCapMid')}{' '}
                <strong className="tabular-nums">{formatVnd(remainingBudget)}</strong>{' '}
                {t('sharedExtra.metered.customerView.nearCapBefore')}{' '}
                <strong>{formatHcmTime(rental.reservedUntil)}</strong>
                {t('sharedExtra.metered.customerView.nearCapTail')}
              </div>
            </div>
          ) : null}

          <div className="rounded-2xl border border-white/15 bg-white/10 px-3.5 py-3 text-xs text-white/90">
            <strong>{t('sharedExtra.metered.customerView.backgroundNoticeLead')}</strong>{' '}
            {t('sharedExtra.metered.customerView.backgroundNoticeMid')}{' '}
            <strong>{t('sharedExtra.metered.customerView.backgroundNoticeStrong')}</strong>
            {t('sharedExtra.metered.customerView.backgroundNoticeTail')}
          </div>

          {onOpenStaffEndFlow ? (
            <button
              type="button"
              onClick={onOpenStaffEndFlow}
              className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#E7F7D4] px-4 py-3 text-xs font-bold text-[#16422C] transition hover:bg-white sm:w-auto"
            >
              <span>{t('sharedExtra.metered.customerView.staffScanEndBtn')}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : null}
        </section>
      ) : null}

      {/* SETTLEMENT PENDING / COMPLETED / REVIEW REQUIRED */}
      {showSettledStatement ? (
        <section
          aria-labelledby="settlement-summary-heading"
          className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-xs space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 id="settlement-summary-heading" className="text-base font-bold text-[#0F172A]">
                {t('sharedExtra.metered.customerView.statementTitle')}
              </h3>
              <p className="text-xs text-neutral-500">
                {formatHcmTime(rental.startedAt)} → {formatHcmTime(rental.stoppedAt)} •{' '}
                {t('sharedExtra.metered.customerView.billableDurationPrefix')}{' '}
                <strong>{formatBillableMinutesLabel(rental.billableSeconds ?? elapsedSec)}</strong>
              </p>
            </div>
            <span
              className={`rounded-full border px-3 py-1 text-xs font-bold ${refundMeta.toneClass}`}
            >
              {refundMeta.label}
            </span>
          </div>

          <dl className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200 bg-[#F8FAF8] px-4 text-xs">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-neutral-600">{t('sharedExtra.metered.customerView.grossRentDt')}</dt>
              <dd className="font-bold tabular-nums text-[#0F172A]">{formatVnd(rental.grossAmount)}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-neutral-600">
                {t('sharedExtra.metered.customerView.voucherDiscountDt')} {rental.voucher ? `(${rental.voucher.code})` : ''}
              </dt>
              <dd className="font-bold tabular-nums text-[#16422C]">
                {rental.discountAmount > 0 ? `-${formatVnd(rental.discountAmount)}` : formatVnd(0)}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="font-semibold text-[#0F172A]">{t('sharedExtra.metered.customerView.netTotalDt')}</dt>
              <dd className="font-bold tabular-nums text-[#0F172A]">{formatVnd(rental.amountDue)}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-neutral-600">{t('sharedExtra.metered.customerView.verifiedPrepaidDt')}</dt>
              <dd className="font-bold tabular-nums text-[#0F172A]">{formatVnd(rental.prepaidAmount)}</dd>
            </div>
            {rental.additionalDue > 0 ? (
              <div className="flex items-center justify-between py-3">
                <dt className="font-bold text-rose-700">{t('sharedExtra.metered.customerView.additionalDueDt')}</dt>
                <dd className="text-base font-bold tabular-nums text-rose-700">
                  {formatVnd(rental.additionalDue)}
                </dd>
              </div>
            ) : null}
            <div className="flex items-center justify-between py-3">
              <dt className="font-bold text-[#0E4F7E]">{t('sharedExtra.metered.customerView.refundDueDt')}</dt>
              <dd className="text-base font-bold tabular-nums text-[#0E4F7E]">
                {formatVnd(rental.refundDue)}
              </dd>
            </div>
          </dl>

          <div className={`rounded-2xl border px-4 py-3 text-xs ${refundMeta.toneClass}`}>
            <div className="font-bold">{t('sharedExtra.metered.customerView.refundStatusLine', { label: refundMeta.label })}</div>
            <p className="mt-1 leading-relaxed">{refundMeta.note}</p>
          </div>
        </section>
      ) : null}
    </div>
  );
};
