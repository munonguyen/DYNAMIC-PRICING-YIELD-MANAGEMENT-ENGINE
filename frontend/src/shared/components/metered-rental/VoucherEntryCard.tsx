import React from 'react';
import { Loader2, Tag, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  formatVnd,
  getVoucherStatusMeta,
  isRentalSettledPhase,
  type MeteredVoucherInfo,
  type Phase,
} from './types';

export interface VoucherEntryCardProps {
  draftCode: string;
  onDraftCodeChange: (nextCode: string) => void;
  voucher: MeteredVoucherInfo | null;
  discountAmount: number;
  phase: Phase;
  disabled?: boolean;
  onApplyVoucher: (code: string) => void;
  onRemoveVoucher: () => void;
  onQuickSelectSample?: (code: string) => void;
}

export const VoucherEntryCard: React.FC<VoucherEntryCardProps> = ({
  draftCode,
  onDraftCodeChange,
  voucher,
  discountAmount,
  phase,
  disabled = false,
  onApplyVoucher,
  onRemoveVoucher,
  onQuickSelectSample,
}) => {
  const { t } = useTranslation();
  const status = voucher?.status ?? 'NONE';
  const isChecking = status === 'CHECKING';
  const isSettled = isRentalSettledPhase(phase);
  const isLocked = disabled || isChecking || isSettled;
  const statusMeta = getVoucherStatusMeta(status);
  const inputId = 'metered-voucher-input';

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = draftCode.trim().toUpperCase();
    if (!cleaned || isLocked) return;
    onApplyVoucher(cleaned);
  };

  return (
    <section
      aria-labelledby="voucher-section-title"
      className="min-w-0 rounded-2xl border border-neutral-200 bg-white p-4 shadow-2xs space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#E7F7D4] text-[#16422C]">
            <Tag className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h3 id="voucher-section-title" className="text-sm font-semibold text-[#0F172A]">
              {t('sharedExtra.metered.voucherCard.title')}
            </h3>
            <p className="text-xs text-neutral-500">
              {isSettled
                ? t('sharedExtra.metered.voucherCard.settledNote')
                : t('sharedExtra.metered.voucherCard.pendingNote')}
            </p>
          </div>
        </div>
        {voucher ? (
          <span
            className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${statusMeta.toneClass}`}
          >
            {statusMeta.label}
          </span>
        ) : null}
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
        <div className="min-w-0 flex-1">
          <label htmlFor={inputId} className="sr-only">
            {t('sharedExtra.metered.voucherCard.inputLabel')}
          </label>
          <input
            id={inputId}
            type="text"
            value={draftCode}
            disabled={isLocked}
            onChange={(e) => {
              if (isLocked) return;
              onDraftCodeChange(e.target.value.toUpperCase());
            }}
            placeholder={t('sharedExtra.metered.voucherCard.inputPlaceholder')}
            autoComplete="off"
            className="w-full rounded-xl border border-neutral-300 bg-[#F8FAF8] px-3.5 py-2.5 text-sm font-medium uppercase tracking-wide text-[#0F172A] placeholder:normal-case placeholder:tracking-normal placeholder:text-neutral-400 focus:border-[#16422C] focus:bg-white focus:outline-hidden disabled:cursor-not-allowed disabled:opacity-60"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={isLocked || !draftCode.trim()}
            className="inline-flex min-h-[42px] flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#16422C] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#1E563A] disabled:cursor-not-allowed disabled:opacity-50 sm:flex-none"
          >
            {isChecking ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : null}
            <span>{isChecking ? t('sharedExtra.metered.voucherCard.checking') : t('sharedExtra.metered.voucherCard.apply')}</span>
          </button>

          {(voucher || draftCode.trim()) && (
            <button
              type="button"
              disabled={isLocked}
              onClick={onRemoveVoucher}
              aria-label={t('sharedExtra.metered.voucherCard.removeAria')}
              className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-1 rounded-xl border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('sharedExtra.metered.voucherCard.remove')}</span>
            </button>
          )}
        </div>
      </form>

      {onQuickSelectSample && !isSettled ? (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-500">
          <span>{t('sharedExtra.metered.voucherCard.sampleTitle')}</span>
          {[
            { code: 'ARENA50', hint: t('sharedExtra.metered.voucherCard.sampleArena50Hint') },
            { code: 'OLD50', hint: t('sharedExtra.metered.voucherCard.sampleOld50Hint') },
            { code: 'VIP300K', hint: t('sharedExtra.metered.voucherCard.sampleVip300kHint') },
            { code: 'KHONGTONTAI', hint: t('sharedExtra.metered.voucherCard.sampleInvalidHint') },
          ].map((item) => (
            <button
              key={item.code}
              type="button"
              disabled={isLocked}
              onClick={() => onQuickSelectSample(item.code)}
              className="cursor-pointer rounded-full border border-neutral-200 bg-[#F6F7F5] px-2.5 py-0.5 font-semibold text-[#0F172A] hover:border-[#16422C] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {item.code} ({item.hint})
            </button>
          ))}
        </div>
      ) : null}

      {/* Checking state: strictly hides final discount claims */}
      {isChecking ? (
        <div
          role="status"
          className="rounded-xl border border-[#BBDDF3] bg-[#EFF6FB] px-3.5 py-2.5 text-xs text-[#0E4F7E]"
        >
          {t('sharedExtra.metered.voucherCard.checkingBannerPrefix')}{' '}
          <strong>{voucher?.code || draftCode}</strong>{' '}
          {t('sharedExtra.metered.voucherCard.checkingBannerSuffix')}
        </div>
      ) : null}

      {/* Validated / Reserved / Error states */}
      {!isChecking && voucher ? (
        <div className={`rounded-xl border px-3.5 py-3 text-xs space-y-1.5 ${statusMeta.toneClass}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold">
              {voucher.code} •{' '}
              {voucher.sponsor === 'PLATFORM'
                ? t('sharedExtra.metered.voucherCard.sponsorPlatform')
                : t('sharedExtra.metered.voucherCard.sponsorVenue')}
            </span>
            {(status === 'RESERVED' || status === 'APPLIED') && discountAmount > 0 ? (
              <span className="tabular-nums font-bold">
                {isSettled
                  ? t('sharedExtra.metered.voucherCard.settledDiscount', { amount: formatVnd(discountAmount) })
                  : t('sharedExtra.metered.voucherCard.estimatedDiscount', { amount: formatVnd(discountAmount) })}
              </span>
            ) : null}
          </div>
          <p className="leading-relaxed">{voucher.message}</p>
          <p className="text-[11px] opacity-85">
            {voucher.eligibleScopeNote || t('sharedExtra.metered.voucherCard.defaultScopeNote')}
          </p>
        </div>
      ) : null}
    </section>
  );
};
