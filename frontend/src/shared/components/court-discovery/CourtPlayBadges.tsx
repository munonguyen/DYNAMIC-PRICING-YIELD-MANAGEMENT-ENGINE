import React from 'react';
import { useTranslation } from 'react-i18next';
import { Users, Clock3 } from 'lucide-react';
import type { PublishedListing } from '@shared/types/marketplace';
import { courtFormatLabel } from '@shared/utils/courtDiscovery';
import { formatVnd } from '@shared/api/marketplaceApi';
import '@shared/i18n/courtDiscovery';
export function CourtPlayBadges({listing,detailed=false}:{listing:PublishedListing;detailed?:boolean}) {
 const {t,i18n}=useTranslation('courtDiscovery');const formats=listing.playProfile?.configured?listing.playProfile.formats:[];
 return <div className="mt-3 space-y-2" data-court-play-profile={formats.length?'declared':'unknown'}>
  <div className="flex flex-wrap gap-1.5 text-[11px]">
   <span className="inline-flex items-center gap-1 rounded-lg border border-[#DCE7E0] bg-white px-2 py-1 font-semibold text-[#16422C]"><Clock3 className="h-3 w-3"/>{t(listing.rentalMode==='METERED'?'metered':'fixedSlot')}</span>
   {formats.length?formats.map(f=><span key={f.code} className="inline-flex items-center gap-1 rounded-lg border border-[#DCE7E0] bg-[#F4F8F4] px-2 py-1 text-[#16422C]"><Users className="h-3 w-3"/>{courtFormatLabel(f,i18n.language)} · {t('totalPlayers',{count:f.simultaneousPlayers})}</span>):<span className="rounded-lg border border-neutral-200 bg-white px-2 py-1 text-neutral-500">{t('unknown')}</span>}
  </div>
  {listing.rentalMode==='METERED'&&listing.meteredHourlyRateVnd&&<p className="text-[11px] font-medium text-[#16422C]">{t('hourlyPolicy',{rate:formatVnd(listing.meteredHourlyRateVnd),block:listing.meteredBillingIncrementMinutes??'—',minimum:listing.meteredMinimumBillableMinutes??'—'})}</p>}
  {detailed&&<p className="text-xs leading-relaxed text-neutral-500">{t(formats.length?'declarationHint':'unknownHint')}</p>}
 </div>;
}
