import React from 'react';
import { useTranslation } from 'react-i18next';
import { Users, Clock3, HelpCircle } from 'lucide-react';
import type { PublishedListing } from '@shared/types/marketplace';
import {
  courtFormatLabel,
  formatsForSport,
  sportCapacitySummary,
  sportFormatBriefLabel,
} from '@shared/utils/courtDiscovery';
import { formatVnd } from '@shared/api/marketplaceApi';
import '@shared/i18n/courtDiscovery';

export function CourtPlayBadges({
  listing,
  detailed = false,
  compact = false,
}: {
  listing: PublishedListing;
  detailed?: boolean;
  compact?: boolean;
}) {
  const { t, i18n } = useTranslation('courtDiscovery');
  const lang = i18n.resolvedLanguage || i18n.language || 'vi';
  const formats = listing.playProfile?.configured ? listing.playProfile.formats : [];
  const sportFormats = formatsForSport(listing.sportCode);
  const sportSummary = sportCapacitySummary(listing.sportCode, lang);

  if (compact) {
    return (
      <div
        className="mt-2 flex flex-wrap items-center gap-1.5 text-[10.5px]"
        data-court-play-profile={formats.length ? 'declared' : 'unknown'}
      >
        {formats.length ? (
          formats.slice(0, 2).map((f) => (
            <span
              key={f.code}
              className="inline-flex items-center gap-1 rounded-full border border-[#DCE7E0] bg-[#F4F8F4] px-2 py-0.5 font-semibold text-[#16422C]"
            >
              <Users className="h-3 w-3 shrink-0" />
              {sportFormatBriefLabel(f, lang)}
            </span>
          ))
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-[#F8F9FA] px-2 py-0.5 font-medium text-neutral-600">
            <Users className="h-3 w-3 shrink-0 text-neutral-400" />
            {sportSummary ? `${sportSummary} · ${t('undeclaredShort')}` : t('unknown')}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-2" data-court-play-profile={formats.length ? 'declared' : 'unknown'}>
      <div className="flex flex-wrap gap-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1 rounded-lg border border-[#DCE7E0] bg-white px-2 py-1 font-semibold text-[#16422C]">
          <Clock3 className="h-3 w-3" />
          {t(listing.rentalMode === 'METERED' ? 'metered' : 'fixedSlot')}
        </span>

        {formats.length ? (
          formats.map((f) => (
            <span
              key={f.code}
              className="inline-flex items-center gap-1 rounded-lg border border-[#16422C]/20 bg-[#E7F7D4]/55 px-2.5 py-1 font-semibold text-[#16422C]"
            >
              <Users className="h-3 w-3 shrink-0" />
              {detailed
                ? `${courtFormatLabel(f, lang)} · ${t('sideAndTotal', {
                    side: f.playersPerSide,
                    total: f.simultaneousPlayers,
                  })}`
                : `${courtFormatLabel(f, lang)} · ${t('totalPlayers', {
                    count: f.simultaneousPlayers,
                  })}`}
            </span>
          ))
        ) : sportFormats.length > 0 ? (
          <span
            title={t('unknownHint')}
            className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-amber-200/80 bg-amber-50/60 px-2.5 py-1 text-amber-900"
          >
            <HelpCircle className="h-3 w-3 shrink-0 text-amber-700" />
            <span className="font-semibold">{t('standardPrefix')}</span>
            <span>
              {sportFormats.map((f) => sportFormatBriefLabel(f, lang)).join(' · ')}
            </span>
            <span className="text-amber-700/90">({t('undeclaredShort')})</span>
          </span>
        ) : (
          <span className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-neutral-500">
            {t('unknown')}
          </span>
        )}
      </div>

      {listing.rentalMode === 'METERED' && listing.meteredHourlyRateVnd && (
        <p className="text-[11px] font-medium text-[#16422C]">
          {t('hourlyPolicy', {
            rate: formatVnd(listing.meteredHourlyRateVnd),
            block: listing.meteredBillingIncrementMinutes ?? '—',
            minimum: listing.meteredMinimumBillableMinutes ?? '—',
          })}
        </p>
      )}

      {detailed && (
        <p className="text-xs leading-relaxed text-neutral-500">
          {t(formats.length ? 'declarationHint' : 'unknownHint')}
        </p>
      )}
    </div>
  );
}
