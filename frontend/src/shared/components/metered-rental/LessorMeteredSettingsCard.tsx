import React from 'react';
import { Clock, ShieldCheck, Sliders } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatVnd, type BookingMode, type LessorMeteredSettings } from './types';

export interface LessorMeteredSettingsCardProps {
  settings: LessorMeteredSettings;
  onChange: (next: LessorMeteredSettings) => void;
  isPreview?: boolean;
}

export const LessorMeteredSettingsCard: React.FC<LessorMeteredSettingsCardProps> = ({
  settings,
  onChange,
  isPreview = true,
}) => {
  const { t } = useTranslation();
  const isMetered = settings.bookingMode === 'METERED';

  const setMode = (bookingMode: BookingMode) => {
    onChange({ ...settings, bookingMode });
  };

  return (
    <section
      aria-labelledby="lessor-metered-title"
      className="rounded-3xl border border-neutral-200 bg-white p-5 shadow-xs space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#16422C] text-[#E7F7D4]">
            <Sliders className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 id="lessor-metered-title" className="text-base font-bold text-[#0F172A]">
              {t('sharedExtra.metered.lessorSettings.title')}
            </h2>
            <p className="text-xs text-neutral-500">
              {t('sharedExtra.metered.lessorSettings.subtitle')}
            </p>
          </div>
        </div>
        {isPreview ? (
          <span className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-[11px] font-bold text-amber-900">
            {t('sharedExtra.metered.lessorSettings.previewBadge')}
          </span>
        ) : null}
      </div>

      {/* Mode Switcher */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label={t('sharedExtra.metered.lessorSettings.modeGroupAria')}>
        <button
          type="button"
          role="radio"
          aria-checked={settings.bookingMode === 'FIXED_SLOT'}
          onClick={() => setMode('FIXED_SLOT')}
          className={`cursor-pointer rounded-2xl border p-4 text-left transition ${
            settings.bookingMode === 'FIXED_SLOT'
              ? 'border-[#16422C] bg-[#F1F6F2] ring-1 ring-[#16422C]'
              : 'border-neutral-200 bg-white hover:bg-neutral-50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-[#0F172A]">{t('sharedExtra.metered.lessorSettings.fixedTitle')}</span>
            <span className="rounded-full bg-[#16422C] px-2 py-0.5 text-[10px] font-bold text-white">
              {t('sharedExtra.metered.lessorSettings.fixedBadge')}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-neutral-600">
            {t('sharedExtra.metered.lessorSettings.fixedDesc')}
          </p>
        </button>

        <button
          type="button"
          role="radio"
          aria-checked={isMetered}
          onClick={() => setMode('METERED')}
          className={`cursor-pointer rounded-2xl border p-4 text-left transition ${
            isMetered
              ? 'border-[#0E4F7E] bg-[#EFF6FB] ring-1 ring-[#0E4F7E]'
              : 'border-neutral-200 bg-white hover:bg-neutral-50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-[#0F172A]">{t('sharedExtra.metered.lessorSettings.meteredTitle')}</span>
            <span className="rounded-full bg-[#EFF6FB] px-2 py-0.5 text-[10px] font-bold text-[#0E4F7E] border border-[#BBDDF3]">
              {t('sharedExtra.metered.lessorSettings.meteredBadge')}
            </span>
          </div>
          <p className="mt-1.5 text-xs text-neutral-600">
            {t('sharedExtra.metered.lessorSettings.meteredDesc')}
          </p>
        </button>
      </div>

      {/* Parameter Form Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label htmlFor="lessor-rate" className="block text-xs font-semibold text-neutral-700">
            {t('sharedExtra.metered.lessorSettings.hourlyRateLabel')}
          </label>
          <input
            id="lessor-rate"
            type="number"
            min={10000}
            step={10000}
            value={settings.hourlyRate}
            onChange={(e) =>
              onChange({ ...settings, hourlyRate: Math.max(0, Number(e.target.value) || 0) })
            }
            className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-[#F8FAF8] px-3 py-2 text-sm font-semibold tabular-nums text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-hidden"
          />
          <p className="mt-1 text-[11px] text-neutral-500">
            {t('sharedExtra.metered.lessorSettings.hourlyRateHint', { amount: formatVnd(settings.hourlyRate) })}
          </p>
        </div>

        <div>
          <label htmlFor="lessor-unit" className="block text-xs font-semibold text-neutral-700">
            {t('sharedExtra.metered.lessorSettings.billingUnitLabel')}
          </label>
          <input
            id="lessor-unit"
            type="number"
            min={60}
            step={60}
            value={settings.billingUnitSeconds}
            onChange={(e) =>
              onChange({ ...settings, billingUnitSeconds: Math.max(60, Number(e.target.value) || 60) })
            }
            className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-[#F8FAF8] px-3 py-2 text-sm font-semibold tabular-nums text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-hidden"
          />
          <p className="mt-1 text-[11px] text-neutral-500">
            {t('sharedExtra.metered.lessorSettings.billingUnitHint', {
              seconds: settings.billingUnitSeconds,
              minutes: Math.round(settings.billingUnitSeconds / 60),
            })}
          </p>
        </div>

        <div>
          <label htmlFor="lessor-min" className="block text-xs font-semibold text-neutral-700">
            {t('sharedExtra.metered.lessorSettings.minBillableLabel')}
          </label>
          <input
            id="lessor-min"
            type="number"
            min={60}
            step={60}
            value={settings.minimumBillableSeconds}
            onChange={(e) =>
              onChange({
                ...settings,
                minimumBillableSeconds: Math.max(60, Number(e.target.value) || 60),
              })
            }
            className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-[#F8FAF8] px-3 py-2 text-sm font-semibold tabular-nums text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-hidden"
          />
          <p className="mt-1 text-[11px] text-neutral-500">
            {t('sharedExtra.metered.lessorSettings.minBillableHint', {
              minutes: Math.round(settings.minimumBillableSeconds / 60),
            })}
          </p>
        </div>

        <div>
          <label htmlFor="lessor-max-dur" className="block text-xs font-semibold text-neutral-700">
            {t('sharedExtra.metered.lessorSettings.maxDurationLabel')}
          </label>
          <input
            id="lessor-max-dur"
            type="number"
            min={60}
            step={30}
            value={settings.maxDurationMinutes}
            onChange={(e) =>
              onChange({ ...settings, maxDurationMinutes: Math.max(60, Number(e.target.value) || 60) })
            }
            className="mt-1.5 w-full rounded-xl border border-neutral-300 bg-[#F8FAF8] px-3 py-2 text-sm font-semibold tabular-nums text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-hidden"
          />
          <p className="mt-1 text-[11px] text-neutral-500">
            {t('sharedExtra.metered.lessorSettings.maxDurationHint', {
              hours: (settings.maxDurationMinutes / 60).toFixed(1).replace('.0', ''),
            })}
          </p>
        </div>

        <div>
          <label htmlFor="lessor-hard-cap" className="block text-xs font-semibold text-neutral-700">
            {t('sharedExtra.metered.lessorSettings.hardCapLabel')}
          </label>
          <div className="relative mt-1.5">
            <Clock className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
            <input
              id="lessor-hard-cap"
              type="text"
              value={settings.hardEndCapTime}
              onChange={(e) => onChange({ ...settings, hardEndCapTime: e.target.value })}
              placeholder="01:00"
              className="w-full rounded-xl border border-neutral-300 bg-[#F8FAF8] py-2 pl-9 pr-3 text-sm font-semibold tabular-nums text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-hidden"
            />
          </div>
          <p className="mt-1 text-[11px] text-neutral-500">{t('sharedExtra.metered.lessorSettings.hardCapHint')}</p>
        </div>

        <div className="flex flex-col justify-between rounded-2xl border border-neutral-200 bg-[#F8FAF8] p-3.5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#0F172A]">
                <ShieldCheck className="h-4 w-4 text-[#16422C]" aria-hidden="true" />
                {t('sharedExtra.metered.lessorSettings.requirePrepayTitle')}
              </div>
              <p className="mt-0.5 text-[11px] text-neutral-600">
                {t('sharedExtra.metered.lessorSettings.requirePrepayDesc')}
              </p>
            </div>
            <input
              id="lessor-prepay-toggle"
              type="checkbox"
              checked={settings.requireVerifiedPrepayment}
              onChange={(e) =>
                onChange({ ...settings, requireVerifiedPrepayment: e.target.checked })
              }
              aria-label={t('sharedExtra.metered.lessorSettings.requirePrepayAria')}
              className="mt-0.5 h-5 w-5 accent-[#16422C]"
            />
          </div>
        </div>
      </div>

      <div className="rounded-2xl border border-[#CDE2D3] bg-[#F1F6F2] px-4 py-3 text-xs text-[#16422C]">
        <strong>{t('sharedExtra.metered.lessorSettings.compatLead')}</strong>{' '}
        {t('sharedExtra.metered.lessorSettings.compatBody')}
      </div>
    </section>
  );
};
