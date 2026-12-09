import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Crosshair,
  ExternalLink,
  Link2,
  MapPin,
  RotateCcw,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { LessorLocationSource } from '@shared/types/marketplace';
import { ActionButton } from '@shared/components/ui/FairwayControls';

const VN_LAT_MIN = 8.1;
const VN_LAT_MAX = 23.5;
const VN_LNG_MIN = 102.1;
const VN_LNG_MAX = 109.6;

export interface VenueLocationSelection {
  venueLatitude?: number | null;
  venueLongitude?: number | null;
  locationSource?: LessorLocationSource | null;
  locationAccuracyMeters?: number | null;
  locationCapturedAt?: string | null;
}

interface VenueLocationPickerCardProps {
  value: VenueLocationSelection;
  onChange: (next: VenueLocationSelection) => void;
}

export function isWithinVietnamBounds(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= VN_LAT_MIN &&
    lat <= VN_LAT_MAX &&
    lng >= VN_LNG_MIN &&
    lng <= VN_LNG_MAX
  );
}

export function parseGoogleMapsOrCoordinateInput(raw: string): { lat: number; lng: number } | null {
  const input = raw.trim();
  if (!input) return null;

  const patterns = [
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /[?&](?:q|ll|query|center)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
    /^(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)$/,
  ];

  for (const regex of patterns) {
    const match = input.match(regex);
    if (match) {
      const lat = Number(match[1]);
      const lng = Number(match[2]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
        return {
          lat: Number(lat.toFixed(6)),
          lng: Number(lng.toFixed(6)),
        };
      }
    }
  }
  return null;
}

export const VenueLocationPickerCard: React.FC<VenueLocationPickerCardProps> = ({
  value,
  onChange,
}) => {
  const { t } = useTranslation();
  const [locating, setLocating] = useState(false);
  const [pasteInput, setPasteInput] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const hasCoords =
    typeof value.venueLatitude === 'number' &&
    typeof value.venueLongitude === 'number' &&
    isWithinVietnamBounds(value.venueLatitude, value.venueLongitude);

  const handleCaptureGps = () => {
    setLocalError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocalError(t('lessorExtra.onboarding.locationGpsUnsupported'));
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        if (!isWithinVietnamBounds(lat, lng)) {
          setLocalError(t('lessorExtra.onboarding.locationOutOfVietnamError'));
          return;
        }
        onChange({
          venueLatitude: lat,
          venueLongitude: lng,
          locationSource: 'GPS_ON_SITE',
          locationAccuracyMeters: Math.round(pos.coords.accuracy),
          locationCapturedAt: new Date().toISOString(),
        });
      },
      () => {
        setLocating(false);
        setLocalError(t('lessorExtra.onboarding.locationGpsDenied'));
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 }
    );
  };

  const handleApplyPastedLocation = () => {
    setLocalError(null);
    const parsed = parseGoogleMapsOrCoordinateInput(pasteInput);
    if (!parsed) {
      setLocalError(t('lessorExtra.onboarding.locationPasteInvalid'));
      return;
    }
    if (!isWithinVietnamBounds(parsed.lat, parsed.lng)) {
      setLocalError(t('lessorExtra.onboarding.locationOutOfVietnamError'));
      return;
    }
    onChange({
      venueLatitude: parsed.lat,
      venueLongitude: parsed.lng,
      locationSource: 'MAP_PIN',
      locationAccuracyMeters: null,
      locationCapturedAt: new Date().toISOString(),
    });
    setPasteInput('');
  };

  const handleClear = () => {
    setLocalError(null);
    onChange({
      venueLatitude: null,
      venueLongitude: null,
      locationSource: null,
      locationAccuracyMeters: null,
      locationCapturedAt: null,
    });
  };

  const googleMapsPreviewUrl = hasCoords
    ? `https://www.google.com/maps/search/?api=1&query=${value.venueLatitude},${value.venueLongitude}`
    : null;

  const accuracyHighWarning =
    value.locationSource === 'GPS_ON_SITE' &&
    typeof value.locationAccuracyMeters === 'number' &&
    value.locationAccuracyMeters > 150;

  return (
    <div className="sm:col-span-2 rounded-2xl border border-[#0E4F7E]/25 bg-[#F4F8FB] p-4 space-y-3 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 font-semibold text-[#0E4F7E]">
            <MapPin className="h-4 w-4 shrink-0" />
            <span>{t('lessorExtra.onboarding.locationTitle')}</span>
          </div>
          <p className="mt-1 text-[11.5px] leading-relaxed text-neutral-600">
            {t('lessorExtra.onboarding.locationDesc')}
          </p>
        </div>

        <ActionButton
          variant="forest"
          size="sm"
          disabled={locating}
          onClick={handleCaptureGps}
        >
          <Crosshair className="mr-1.5 h-3.5 w-3.5" />
          {locating
            ? t('lessorExtra.onboarding.locationLocatingBtn')
            : t('lessorExtra.onboarding.locationCaptureGpsBtn')}
        </ActionButton>
      </div>

      {/* Paste Google Maps link or raw coordinates */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Link2 className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={pasteInput}
            onChange={(e) => {
              setLocalError(null);
              setPasteInput(e.target.value);
            }}
            placeholder={t('lessorExtra.onboarding.locationPastePlaceholder')}
            className="w-full rounded-xl border border-neutral-200 bg-white py-2.5 pl-8 pr-3 text-xs text-[#0F172A]"
          />
        </div>
        <ActionButton variant="outline" size="sm" onClick={handleApplyPastedLocation}>
          {t('lessorExtra.onboarding.locationApplyPasteBtn')}
        </ActionButton>
      </div>

      {hasCoords && (
        <div className="rounded-xl border border-emerald-200 bg-white p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold text-emerald-800 border border-emerald-200">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {value.locationSource === 'GPS_ON_SITE'
                  ? t('lessorExtra.onboarding.locationSourceGps')
                  : t('lessorExtra.onboarding.locationSourcePin')}
              </span>
              <span className="font-mono text-xs font-semibold tabular-nums text-[#0F172A]">
                {value.venueLatitude?.toFixed(6)}, {value.venueLongitude?.toFixed(6)}
              </span>
              {typeof value.locationAccuracyMeters === 'number' && (
                <span className="text-[11px] text-neutral-500 tabular-nums">
                  (±{value.locationAccuracyMeters}m)
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {googleMapsPreviewUrl && (
                <a
                  href={googleMapsPreviewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#0E4F7E]/25 bg-[#F4F8FB] px-2.5 py-1 text-[11px] font-semibold text-[#0E4F7E] hover:bg-[#E7F1F8]"
                >
                  {t('lessorExtra.onboarding.locationOpenMapsBtn')}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center gap-1 rounded-lg border border-neutral-200 px-2 py-1 text-[11px] text-neutral-500 hover:text-rose-600 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                {t('lessorExtra.onboarding.locationResetBtn')}
              </button>
            </div>
          </div>

          {accuracyHighWarning && (
            <div className="flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{t('lessorExtra.onboarding.locationLowAccuracyWarning')}</span>
            </div>
          )}
        </div>
      )}

      {localError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-medium text-rose-700">
          {localError}
        </div>
      )}
    </div>
  );
};
