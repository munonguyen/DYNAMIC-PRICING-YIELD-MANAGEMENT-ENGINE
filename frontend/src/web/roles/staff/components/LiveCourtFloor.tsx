import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Compass, Expand, MapPin, PencilRuler } from 'lucide-react';
import type { CourtFloorLayout, LessorBookingOrder, PublishedListing, VenueCourt } from '@shared/types/marketplace';
import { resolveCourtThumbnail } from '@shared/data/courtServicesData';
import {
  buildVenueArchetypeDraft,
  CourtFloorCanvas,
  courtDisplayName,
  describeCourtLocation,
  floorStatuses,
  VENUE_FLOOR_ARCHETYPES,
  type VenueFloorArchetype,
} from '@shared/components/court-floor/CourtFloorCanvas';
import { PillSelect } from '@shared/components/ui/FairwayControls';

interface LiveCourtFloorProps {
  courts: VenueCourt[];
  layout?: CourtFloorLayout;
  listing?: PublishedListing;
  sportCode?: string;
  sportName?: string;
  archetype?: VenueFloorArchetype;
  onChangeArchetype?: (archetype: VenueFloorArchetype) => void;
  selectedId: string | null;
  onSelectCourt: (id: string) => void;
  bookings: Map<string, LessorBookingOrder>;
  onEdit?: () => void;
  onInspectCourt?: (court: VenueCourt) => void;
  onOpenOrder: (reservationId: string) => void;
  bookingTime: (order: LessorBookingOrder) => string;
}

const states = Object.keys(floorStatuses) as VenueCourt['status'][];

export function LiveCourtFloor({
  courts,
  layout,
  listing,
  sportCode,
  sportName,
  archetype = 'PARALLEL_FACING',
  onChangeArchetype,
  selectedId,
  onSelectCourt,
  bookings,
  onEdit,
  onInspectCourt,
  onOpenOrder,
  bookingTime,
}: LiveCourtFloorProps) {
  const { t } = useTranslation();
  const [filter, setFilter] = useState<VenueCourt['status'] | null>(null);
  const [localArchetype, setLocalArchetype] = useState<VenueFloorArchetype>(archetype);
  const [preferSavedLayout, setPreferSavedLayout] = useState<boolean>(Boolean(layout));
  const activeArchetype = onChangeArchetype ? archetype : localArchetype;
  const setArchetype = (next: VenueFloorArchetype) => {
    setPreferSavedLayout(false);
    setLocalArchetype(next);
    onChangeArchetype?.(next);
  };

  const { byId, statuses, unitCodes, counts, dimmed } = useMemo(() => {
    const byId = new Map(courts.map(court => [court.id, court]));
    const statuses = new Map(courts.map(court => [court.id, court.status]));
    const unitCodes = new Map(courts.map(court => [court.id, court.unitNumber]));
    const counts = { RENTED: 0, AWAITING_CHECK_IN: 0, PAYMENT_HOLD: 0, AVAILABLE: 0, UNAVAILABLE: 0 };
    for (const court of courts) counts[court.status]++;
    const dimmed = new Set(filter ? courts.filter(court => court.status !== filter).map(court => court.id) : []);
    return { byId, statuses, unitCodes, counts, dimmed };
  }, [courts, filter]);
  const usingSavedLayout = Boolean(layout && preferSavedLayout);
  const draft = useMemo(() => usingSavedLayout && layout
    ? { ...layout, placements: layout.placements.filter(court => byId.has(court.unitId)) }
    : buildVenueArchetypeDraft(courts, activeArchetype), [usingSavedLayout, layout, courts, byId, activeArchetype]);
  const placements = new Map(draft.placements.map(placement => [placement.unitId, placement]));
  const current = selectedId ? byId.get(selectedId) : undefined;
  const selected = current ?? courts.find(court => court.status === 'RENTED') ?? courts[0];
  const placement = selected ? placements.get(selected.id) : undefined;
  const order = selected?.reservationId ? bookings.get(selected.reservationId) : undefined;
  const remaining = courts.length - placements.size;
  const effectiveArchetype = usingSavedLayout ? undefined : activeArchetype;
  const selectedLocation = selected
    ? describeCourtLocation(placement, draft.widthCm, draft.lengthCm, selected.unitNumber, effectiveArchetype)
    : null;
  const previewThumb = resolveCourtThumbnail(listing?.imageUrl, sportName ?? listing?.sportName);
  const activeArchetypeMeta = VENUE_FLOOR_ARCHETYPES.find((a) => a.id === activeArchetype);

  return (
    <div className="space-y-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-[#476458]">
          {t('opsExtra.staff.liveFloor.physicalCourtsCount', { count: courts.length })}
          {' · '}
          <strong className="text-[#15382A]">
            {usingSavedLayout
              ? t('opsExtra.staff.liveFloor.savedVenueLayout')
              : t('opsExtra.staff.liveFloor.archetypePrefix', {
                  name: activeArchetypeMeta
                    ? t(`opsExtra.staff.archetype.${activeArchetypeMeta.id}.label`)
                    : t('opsExtra.staff.liveFloor.defaultArchetype'),
                })}
          </strong>
        </p>
        {onEdit && (
          <button type="button" onClick={onEdit}
            className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-[#C7DCCD] bg-[#EAF4EC] px-3 text-xs font-bold text-[#16422C] hover:bg-[#DDEFE2]">
            <PencilRuler aria-hidden="true" size={15} /> {layout ? t('opsExtra.staff.liveFloor.editFloor') : t('opsExtra.staff.liveFloor.setupFloor')}
          </button>
        )}
      </div>

      {/* Master Venue Floor Archetype Classifier Bar */}
      {courts.length > 0 && (
        <div className="rounded-2xl border border-[#DFECE7] bg-[#F7FBFA] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-bold uppercase tracking-wider text-[#145D4A]">
              {t('opsExtra.staff.liveFloor.archetypeBarTitle')}
            </span>
            <span className="text-[#526674]">
              {usingSavedLayout
                ? t('opsExtra.staff.liveFloor.showingSavedLayout')
                : activeArchetypeMeta
                  ? t(`opsExtra.staff.archetype.${activeArchetypeMeta.id}.shortDesc`)
                  : ''}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('opsExtra.staff.liveFloor.chooseArchetypeAria')}>
            {layout && (
              <button
                type="button"
                onClick={() => setPreferSavedLayout(true)}
                className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                  usingSavedLayout
                    ? 'border-[#16422C] bg-[#16422C] text-white shadow-2xs'
                    : 'border-[#DCEAE7] bg-white text-[#355246] hover:bg-[#EAF4EF]'
                }`}
              >
                {t('opsExtra.staff.liveFloor.savedLayoutBtn')}
              </button>
            )}
            {VENUE_FLOOR_ARCHETYPES.map((arch) => {
              const active = !usingSavedLayout && activeArchetype === arch.id;
              return (
                <button
                  key={arch.id}
                  type="button"
                  onClick={() => setArchetype(arch.id)}
                  className={`cursor-pointer rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'border-[#16422C] bg-[#16422C] text-white shadow-2xs'
                      : 'border-[#DCEAE7] bg-white text-[#355246] hover:bg-[#EAF4EF]'
                  }`}
                >
                  {t(`opsExtra.staff.archetype.${arch.id}.label`)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {courts.length === 0 ? <p className="rounded-xl border border-dashed border-[#D8E5DC] p-4 text-sm text-[#476458]">{t('opsExtra.staff.liveFloor.noPhysicalCourts')}</p> : (
        <>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5" aria-label={t('opsExtra.staff.liveFloor.filterStatusAria')}>
            {states.map(state => {
              const style = floorStatuses[state];
              return (
                <button key={state} type="button" aria-pressed={filter === state}
                  onClick={() => {
                    setFilter(current => current === state ? null : state);
                    const match = courts.find(court => court.status === state);
                    if (filter !== state && match) onSelectCourt(match.id);
                  }}
                  className={`flex min-h-12 items-center justify-between gap-2 rounded-[10px] border px-2 py-1.5 text-left text-[11px] font-semibold hover:brightness-[0.96] sm:px-2.5
                    ${state === 'RENTED' ? 'border-[#B2D1C5] bg-[#DDEDE6] text-[#15473B]' : style.tile}
                    ${filter === state ? 'ring-2 ring-[#376853] ring-offset-1' : ''}`}>
                  <span className="flex items-start gap-1.5 leading-tight">
                    <span aria-hidden="true" className={`mt-1 h-1.5 w-1.5 shrink-0 rounded-full ${state === 'RENTED' ? 'bg-[#1C554D]' : style.dot}`} />
                    {t(`opsExtra.staff.courtFloorStatus.${state}`)}
                  </span>
                  <span className="text-base font-bold tabular-nums">{counts[state]}</span>
                </button>
              );
            })}
          </div>
          {remaining > 0 && <p className="text-xs font-medium text-amber-900">{t('opsExtra.staff.liveFloor.unplacedNotice', { count: remaining })}</p>}
          <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
            <CourtFloorCanvas draft={draft} selectedId={selected?.id ?? null} onSelect={onSelectCourt}
              statuses={statuses} unitCodes={unitCodes} dimmedIds={dimmed} schematic={!usingSavedLayout}
              archetype={effectiveArchetype}
              sportCode={sportCode} sportName={sportName} defaultView="3d" showViewToggle />
            {selected && (
              <aside aria-label={t('opsExtra.staff.liveFloor.selectedCourtAria')} className="min-w-0 space-y-3 self-start rounded-[22px] border border-[#DCEAE7] bg-[#FAFCFA] p-3.5 shadow-2xs sm:p-4">
                <PillSelect variant="soft" ariaLabel={t('opsExtra.staff.liveFloor.selectCourtOnFloorAria')} value={selected.id} onChange={onSelectCourt}
                  options={courts.map(court => ({ value: court.id, label: `${court.unitNumber} · ${placements.get(court.id)?.label ?? courtDisplayName(court.unitNumber)}` }))} />
                <div className="relative h-32 w-full overflow-hidden rounded-xl border border-[#DCEAE7] bg-[#132A26]">
                  <img
                    src={previewThumb}
                    alt={`${selected.unitNumber} - ${selected.groupName}`}
                    className="h-full w-full object-cover"
                  />
                  <span className="absolute left-2.5 top-2.5 rounded-full bg-[#091D19]/85 px-2.5 py-0.5 text-[11px] font-extrabold tracking-wide text-[#E7F7D4] backdrop-blur-xs">
                    {selected.unitNumber}
                  </span>
                  <span className={`absolute bottom-2.5 left-2.5 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold shadow-2xs ${floorStatuses[selected.status].tile}`}>
                    {t(`opsExtra.staff.courtFloorStatus.${selected.status}`)}
                  </span>
                </div>
                <div className="space-y-2 border-t border-[#E5EDE7] pt-3">
                  <div className="flex items-start justify-between gap-2">
                    <p className="flex items-start gap-1.5 break-words text-base font-bold text-[#15382A]">
                      <MapPin aria-hidden="true" size={15} className="mt-1 shrink-0 text-[#148162]" />
                      {placement?.label ?? courtDisplayName(selected.unitNumber)}
                    </p>
                    <span className="shrink-0 rounded-md bg-[#EBF6F1] px-1.5 py-0.5 text-[11px] font-bold text-[#145D4A] tabular-nums">
                      {selected.unitNumber}
                    </span>
                  </div>
                  {selectedLocation && (
                    <div className="rounded-xl border border-[#E2ECE8] bg-white p-2.5 text-[11.5px] leading-relaxed text-[#355246] space-y-1">
                      <p className="flex items-center gap-1.5 font-bold text-[#15382A]">
                        <Compass aria-hidden="true" size={13} className="shrink-0 text-[#148162]" />
                        {selectedLocation.zoneLabel}
                      </p>
                      <p>{selectedLocation.wingLabel} · {selectedLocation.dimensionsLabel}</p>
                      <p className="text-[11px] text-[#526674]">{selectedLocation.landmarkLabel}</p>
                    </div>
                  )}
                  {onInspectCourt && (
                    <button
                      type="button"
                      onClick={() => onInspectCourt(selected)}
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-[#C7DCCD] bg-white px-3 py-2 text-xs font-bold text-[#16422C] transition hover:bg-[#EAF4EC]"
                    >
                      <Expand aria-hidden="true" size={13} />
                      {t('opsExtra.staff.liveFloor.inspectPhotosAndDirections')}
                    </button>
                  )}
                  {order && (
                    <div className="space-y-1 rounded-xl bg-[#F4F8F5] p-2.5 text-xs text-[#40564A]">
                      <p className="break-words text-sm font-bold text-[#15382A]">{order.customerName}</p>
                      <p className="tabular-nums">{bookingTime(order)}</p>
                      <button type="button" onClick={() => onOpenOrder(order.reservationId)}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1 font-bold text-[#16422C] hover:underline">
                        {t('opsExtra.staff.liveFloor.orderDetailsBtn')} <ChevronRight aria-hidden="true" size={14} />
                      </button>
                    </div>
                  )}
                </div>
              </aside>
            )}
          </div>
        </>
      )}
    </div>
  );
}
