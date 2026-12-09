import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Plus, Sparkles, X } from 'lucide-react';
import i18n from '@shared/i18n';
import type { CourtSpecsInfo } from '@shared/types/marketplace';

export interface CourtPostSpecsDraft {
  description: string;
  surface: string;
  lighting: string;
  dimensions: string;
  roofType: string;
  amenities: string[];
  highlightsText: string;
  venueRules: string;
}

const PRESET_VENUE_AMENITY_KEYS = [
  'lessorExtra.courtPostSpecs.presets.parking',
  'lessorExtra.courtPostSpecs.presets.locker',
  'lessorExtra.courtPostSpecs.presets.shower',
  'lessorExtra.courtPostSpecs.presets.roof',
  'lessorExtra.courtPostSpecs.presets.lounge',
  'lessorExtra.courtPostSpecs.presets.rental',
  'lessorExtra.courtPostSpecs.presets.drinks',
  'lessorExtra.courtPostSpecs.presets.wifi',
  'lessorExtra.courtPostSpecs.presets.bleachers',
] as const;

export function buildDefaultCourtPostDraft(
  sportName = 'Pickleball',
  capacity = 4,
  existing?: { description?: string; specs?: CourtSpecsInfo }
): CourtPostSpecsDraft {
  const s = existing?.specs;
  return {
    description: existing?.description ?? '',
    surface: s?.surface || i18n.t('lessorExtra.courtPostSpecs.defaultSurface'),
    lighting: s?.lighting || i18n.t('lessorExtra.courtPostSpecs.defaultLighting'),
    dimensions: s?.dimensions || i18n.t('lessorExtra.courtPostSpecs.defaultDimensions', { sportName, capacity }),
    roofType: s?.roofType || i18n.t('lessorExtra.courtPostSpecs.defaultRoofType'),
    amenities:
      s?.amenities && s.amenities.length > 0
        ? [...s.amenities]
        : [
            i18n.t('lessorExtra.courtPostSpecs.presets.parking'),
            i18n.t('lessorExtra.courtPostSpecs.presets.locker'),
            i18n.t('lessorExtra.courtPostSpecs.presets.drinks'),
          ],
    highlightsText: (s?.highlights ?? []).join('\n'),
    venueRules: s?.venueRules ?? '',
  };
}

export function draftToCourtSpecs(draft: CourtPostSpecsDraft, checkinMode: string): CourtSpecsInfo {
  const highlights = draft.highlightsText
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  const checkinAmenity =
    checkinMode === 'QR_AND_PIN'
      ? i18n.t('lessorExtra.courtPostSpecs.checkinBothAmenity')
      : checkinMode === 'PIN_COUNTER'
        ? i18n.t('lessorExtra.courtPostSpecs.checkinPinAmenity')
        : i18n.t('lessorExtra.courtPostSpecs.checkinQrAmenity');
  const amenities = Array.from(
    new Set(
      [...draft.amenities.map((a) => a.trim()).filter(Boolean), checkinAmenity]
    )
  );
  return {
    surface: draft.surface.trim(),
    lighting: draft.lighting.trim(),
    dimensions: draft.dimensions.trim(),
    roofType: draft.roofType.trim(),
    amenities,
    highlights,
    venueRules: draft.venueRules.trim() || undefined,
  };
}

interface CourtPostSpecsEditorProps {
  draft: CourtPostSpecsDraft;
  onChange: (next: CourtPostSpecsDraft) => void;
  compact?: boolean;
}

/**
 * Reusable lessor authoring panel for court post description, surface technical specs, amenities & rules.
 */
export const CourtPostSpecsEditor: React.FC<CourtPostSpecsEditorProps> = ({
  draft,
  onChange,
  compact = false,
}) => {
  const { t } = useTranslation();
  const [customAmenity, setCustomAmenity] = useState('');

  const presetAmenities = useMemo(
    () => PRESET_VENUE_AMENITY_KEYS.map((key) => t(key)),
    [t]
  );

  const toggleAmenity = (item: string) => {
    const exists = draft.amenities.includes(item);
    onChange({
      ...draft,
      amenities: exists
        ? draft.amenities.filter((a) => a !== item)
        : [...draft.amenities, item],
    });
  };

  const handleAddCustomAmenity = () => {
    const trimmed = customAmenity.trim();
    if (!trimmed) return;
    if (!draft.amenities.includes(trimmed)) {
      onChange({ ...draft, amenities: [...draft.amenities, trimmed] });
    }
    setCustomAmenity('');
  };

  const extraCustomAmenities = draft.amenities.filter(
    (a) => !presetAmenities.includes(a)
  );

  return (
    <div className="space-y-3 text-xs">
      {/* 1. Post Description written by Lessor */}
      <div>
        <label className="mb-1 flex items-center justify-between font-semibold text-[#16422C]">
          <span>{t('lessorExtra.courtPostSpecs.descriptionLabel')}</span>
          <span className="text-[10px] font-normal text-neutral-400">{t('lessorExtra.courtPostSpecs.descriptionHint')}</span>
        </label>
        <textarea
          rows={compact ? 3 : 3}
          value={draft.description}
          onChange={(e) => onChange({ ...draft, description: e.target.value })}
          placeholder={t('lessorExtra.courtPostSpecs.descriptionPlaceholder')}
          className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs leading-relaxed text-[#0F172A] focus:border-[#16422C] focus:outline-none"
        />
      </div>

      {/* 2. Structured Technical Spec Inputs */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 block font-semibold text-neutral-700">
            {t('lessorExtra.courtPostSpecs.surfaceLabel')}
          </label>
          <input
            type="text"
            value={draft.surface}
            onChange={(e) => onChange({ ...draft, surface: e.target.value })}
            placeholder={t('lessorExtra.courtPostSpecs.surfacePlaceholder')}
            className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-[#0F172A]"
          />
        </div>
        <div>
          <label className="mb-1 block font-semibold text-neutral-700">
            {t('lessorExtra.courtPostSpecs.lightingLabel')}
          </label>
          <input
            type="text"
            value={draft.lighting}
            onChange={(e) => onChange({ ...draft, lighting: e.target.value })}
            placeholder={t('lessorExtra.courtPostSpecs.lightingPlaceholder')}
            className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-[#0F172A]"
          />
        </div>
        <div>
          <label className="mb-1 block font-semibold text-neutral-700">
            {t('lessorExtra.courtPostSpecs.dimensionsLabel')}
          </label>
          <input
            type="text"
            value={draft.dimensions}
            onChange={(e) => onChange({ ...draft, dimensions: e.target.value })}
            placeholder={t('lessorExtra.courtPostSpecs.dimensionsPlaceholder')}
            className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-[#0F172A]"
          />
        </div>
        <div>
          <label className="mb-1 block font-semibold text-neutral-700">
            {t('lessorExtra.courtPostSpecs.roofTypeLabel')}
          </label>
          <input
            type="text"
            value={draft.roofType}
            onChange={(e) => onChange({ ...draft, roofType: e.target.value })}
            placeholder={t('lessorExtra.courtPostSpecs.roofTypePlaceholder')}
            className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-xs text-[#0F172A]"
          />
        </div>
      </div>

      {/* 3. Interactive Amenity Chips + Custom Tag Input */}
      <div className="space-y-2 rounded-xl border border-neutral-200/80 bg-[#F8FAFC] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1 font-semibold text-[#0F172A]">
            <Sparkles className="h-3.5 w-3.5 text-[#16422C]" />
            {t('lessorExtra.courtPostSpecs.amenitiesHeading', { count: draft.amenities.length })}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {presetAmenities.map((item) => {
            const active = draft.amenities.includes(item);
            return (
              <button
                key={item}
                type="button"
                onClick={() => toggleAmenity(item)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  active
                    ? 'border-[#16422C] bg-[#16422C] text-white'
                    : 'border-neutral-200 bg-white text-neutral-700 hover:border-[#16422C]/50'
                }`}
              >
                {active && <Check className="h-3 w-3" />}
                {item}
              </button>
            );
          })}

          {extraCustomAmenities.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => toggleAmenity(item)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-[#16422C] bg-[#E7F7D4] px-2.5 py-1 text-[11px] font-semibold text-[#16422C]"
            >
              <span>{item}</span>
              <X className="h-3 w-3" />
            </button>
          ))}
        </div>

        <div className="flex gap-1.5 pt-1">
          <input
            type="text"
            value={customAmenity}
            onChange={(e) => setCustomAmenity(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCustomAmenity();
              }
            }}
            placeholder={t('lessorExtra.courtPostSpecs.customAmenityPlaceholder')}
            className="flex-1 rounded-xl border border-neutral-200 bg-white px-3 py-1.5 text-[11.5px] text-[#0F172A]"
          />
          <button
            type="button"
            onClick={handleAddCustomAmenity}
            className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-[#16422C] bg-white px-3 py-1.5 text-[11px] font-bold text-[#16422C] hover:bg-[#16422C] hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('lessorExtra.courtPostSpecs.addButton')}
          </button>
        </div>
      </div>

      {/* 4. Highlights & Venue Rules */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <div>
          <label className="mb-1 block font-semibold text-neutral-700">
            {t('lessorExtra.courtPostSpecs.highlightsLabel')}
          </label>
          <textarea
            rows={2}
            value={draft.highlightsText}
            onChange={(e) => onChange({ ...draft, highlightsText: e.target.value })}
            placeholder={t('lessorExtra.courtPostSpecs.highlightsPlaceholder')}
            className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[11.5px] text-[#0F172A]"
          />
        </div>
        <div>
          <label className="mb-1 block font-semibold text-neutral-700">
            {t('lessorExtra.courtPostSpecs.rulesLabel')}
          </label>
          <textarea
            rows={2}
            value={draft.venueRules}
            onChange={(e) => onChange({ ...draft, venueRules: e.target.value })}
            placeholder={t('lessorExtra.courtPostSpecs.rulesPlaceholder')}
            className="w-full rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[11.5px] text-[#0F172A]"
          />
        </div>
      </div>
    </div>
  );
};

