import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Compass, Layers, MapPin, RefreshCw, Sparkles, X } from 'lucide-react';
import { marketplaceApi } from '@shared/api/marketplaceApi';
import type { BookingCourtAvailability, CourtUnitChoice, PublishedListing, VenueCourt } from '@shared/types/marketplace';
import {
  buildVenueArchetypeDraft,
  CourtFloorCanvas,
  courtDisplayName,
  describeCourtLocation,
  VENUE_FLOOR_ARCHETYPES,
  type VenueFloorArchetype,
} from '@shared/components/court-floor/CourtFloorCanvas';
import {
  COURT_TIER_OPTIONS,
  findCourtSubtypeSpec,
} from '@shared/components/court-floor/sportCourtSpecs';
import { ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { VenueFloorMap, type VenueMapStatus } from '@shared/components/venue-floor/VenueFloorMap';

export interface BookingCourtPickerControls {
  selection: CourtUnitChoice | null;
  onSelect: (choice: CourtUnitChoice | null) => void;
  revision: number;
}

export function BookingCourtPicker({
  listing,
  slotStart,
  durationSlots = 1,
  controls,
  disabled = false,
  embeddedMode = false,
}: {
  listing: PublishedListing;
  slotStart: string;
  durationSlots?: number;
  controls: BookingCourtPickerControls;
  disabled?: boolean;
  embeddedMode?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const currentLang = i18n.resolvedLanguage || i18n.language || 'vi';
  const { selection, onSelect, revision } = controls;
  const [data, setData] = useState<BookingCourtAvailability | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [showGroupOnly, setShowGroupOnly] = useState(false);

  const envLabels = useMemo<Record<string, string>>(
    () => ({
      INDOOR: t('booking.env.INDOOR'),
      COVERED_DOME: t('booking.env.COVERED_DOME'),
      OUTDOOR: t('booking.env.OUTDOOR'),
    }),
    [t]
  );

  const choiceLabels = useMemo(
    () =>
      ({
        AVAILABLE: {
          label: t('booking.status.AVAILABLE_label'),
          short: t('booking.status.AVAILABLE_short'),
          color: 'AVAILABLE',
          dot: 'bg-[#29734D]',
        },
        TAKEN: {
          label: t('booking.status.TAKEN_label'),
          short: t('booking.status.TAKEN_short'),
          color: 'AWAITING_CHECK_IN',
          dot: 'bg-[#D69232]',
        },
        UNAVAILABLE: {
          label: t('booking.status.UNAVAILABLE_label'),
          short: t('booking.status.UNAVAILABLE_short'),
          color: 'UNAVAILABLE',
          dot: 'bg-slate-400',
        },
      }) satisfies Record<
        BookingCourtAvailability['courts'][number]['status'],
        { label: string; short: string; color: VenueCourt['status']; dot: string }
      >,
    [t]
  );

  useEffect(() => {
    const controller = new AbortController();
    let pending = false;
    const load = async () => {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const response = await marketplaceApi.getBookingCourtAvailability(
          listing.groupId,
          slotStart,
          controller.signal,
          durationSlots
        );
        if (!controller.signal.aborted) {
          setData(response);
          setError(false);
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      } finally {
        pending = false;
      }
    };
    void load();
    const timer = window.setInterval(load, 15_000);
    document.addEventListener('visibilitychange', load);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', load);
    };
  }, [listing.groupId, slotStart, durationSlots, refresh, revision, currentLang]);

  const courts = data?.courts ?? [];
  const availableCount = courts.filter((court) => court.status === 'AVAILABLE').length;
  const takenCount = courts.filter((court) => court.status === 'TAKEN').length;
  const courtsById = useMemo(() => new Map(courts.map((court) => [court.id, court])), [courts]);

  const draft = useMemo(() => {
    if (data?.layout) {
      return {
        ...data.layout,
        placements: data.layout.placements.filter((court) => courtsById.has(court.unitId)),
      };
    }
    return buildVenueArchetypeDraft(courts, 'PARALLEL_FACING');
  }, [data?.layout, courts, courtsById]);

  const placementsById = useMemo(
    () => new Map(draft.placements.map((p) => [p.unitId, p])),
    [draft.placements]
  );
  const labels = useMemo(() => new Map(draft.placements.map((court) => [court.unitId, court.label])), [draft.placements]);
  const unitCodes = useMemo(() => new Map(courts.map((court) => [court.id, court.unitNumber])), [courts]);
  const statuses = useMemo(
    () => new Map(courts.map((court) => [court.id, choiceLabels[court.status].color])),
    [courts, choiceLabels]
  );
  const statusLabels = useMemo(
    () => new Map(courts.map((court) => [court.id, choiceLabels[court.status]])),
    [courts, choiceLabels]
  );
  const disabledIds = useMemo(
    () => new Set(courts.filter((court) => disabled || error || court.status !== 'AVAILABLE').map((court) => court.id)),
    [courts, disabled, error]
  );

  const masterFloor = showGroupOnly ? null : data?.masterFloor;
  const masterStatuses = new Map<string, VenueMapStatus>(
    masterFloor?.courts.map(({ unit }) => {
      const court = courtsById.get(unit.id);
      const status = court?.status;
      const color = status === 'AVAILABLE' ? '#29734D' : status === 'TAKEN' ? '#B07218' : '#647771';
      return [
        unit.id,
        {
          label: status ? choiceLabels[status].label : t('booking.status.otherGroup'),
          color,
          muted: !court,
          disabled: !court || disabledIds.has(unit.id),
        },
      ];
    })
  );
  const selectedCourt = selection ? courtsById.get(selection.id) : undefined;
  const selectedUnavailable = Boolean(selection && data && selectedCourt?.status !== 'AVAILABLE');
  const selectedMasterPlacement = data?.masterFloor?.courts.find(({ unit }) => unit.id === selectedCourt?.id)?.placement;
  const selectedPlacement = selectedCourt ? placementsById.get(selectedCourt.id) : undefined;
  const venueModel = data?.layout?.venueModel;
  const landmarks = data?.layout?.landmarks ?? [];
  const savedArchetype = data?.layout?.archetype as VenueFloorArchetype | undefined;
  const archetypeMeta = VENUE_FLOOR_ARCHETYPES.find(
    (a) => a.id === (savedArchetype ?? 'PARALLEL_FACING')
  );
  const selectedLocation = selectedCourt
    ? describeCourtLocation(
        selectedPlacement,
        draft.widthCm,
        draft.lengthCm,
        selectedCourt.unitNumber,
        savedArchetype ?? 'PARALLEL_FACING'
      )
    : null;

  const choose = (id: string) => {
    const court = courtsById.get(id);
    if (court && !disabledIds.has(id)) {
      const location = data?.masterFloor?.courts.find(({ unit }) => unit.id === id)?.placement;
      onSelect({ id, label: location?.label ?? labels.get(id) ?? courtDisplayName(court.unitNumber) });
    }
  };

  const content = (
    <section
      aria-label={t('booking.sectionAria')}
      className={
        embeddedMode
          ? 'min-w-0 space-y-3 rounded-[22px] border border-[#DCEAE7] bg-[#FAFDFC] p-3.5 sm:p-4'
          : 'min-w-0 space-y-3.5 rounded-[24px] border border-[#DCEAE7] bg-white p-4 shadow-[0_8px_28px_rgba(21,49,43,0.05)] sm:p-5'
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-bold text-[#152938] sm:text-base">
              {t('booking.title')}
            </h3>
            {data && (
              <span className="rounded-full bg-[#ECF7F2] px-2.5 py-0.5 text-[11px] font-bold text-[#145D4A] tabular-nums">
                {t('booking.availableRatio', { avail: availableCount, total: courts.length })}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-[#526674]">
            {selection ? (
              <>
                {t('booking.selectedPrefix')}{' '}
                <strong className="text-[#16422C]">
                  {selectedCourt?.unitNumber ?? ''} · {selection.label}
                </strong>{' '}
                {t('booking.selectedSuffix')}
              </>
            ) : (
              t('booking.pickHint')
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setRefresh((current) => current + 1)}
            aria-label={t('booking.refreshAria')}
            title={t('booking.refreshAria')}
            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-[#DDE8E1] text-[#16422C] transition hover:bg-[#EDF5EF]"
          >
            <RefreshCw size={13} aria-hidden="true" />
          </button>
          {selection && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onSelect(null)}
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-[#DDE8E1] bg-[#F8FBF9] px-3 text-xs font-semibold text-[#16422C] transition hover:bg-[#EDF5EF] disabled:opacity-50"
            >
              <X size={12} aria-hidden="true" />
              {t('booking.autoAssignBtn')}
            </button>
          )}
        </div>
      </div>

      {error && (
        <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {t('booking.loadError')}{' '}
          <button
            type="button"
            onClick={() => setRefresh((current) => current + 1)}
            className="font-semibold underline cursor-pointer"
          >
            {t('booking.retry')}
          </button>
        </p>
      )}
      {!data && !error && (
        <p role="status" className="py-2 text-xs text-[#476458]">
          {t('booking.loading')}
        </p>
      )}
      {selectedUnavailable && (
        <p role="status" className="rounded-xl bg-amber-50 p-2.5 text-xs font-medium text-amber-950">
          {t('booking.selectedUnavailable')}
        </p>
      )}
      {data && availableCount === 0 && (
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-[#476458]">
          {t('booking.allSoldOut')}
        </p>
      )}

      {courts.length > 0 && (
        <div className="space-y-3.5">
          {data?.masterFloor && (
            <div aria-label={t('booking.floorModeAria')} className="flex flex-wrap items-center gap-2">
              {(
                [
                  [false, t('booking.masterFloorTab')],
                  [true, t('booking.groupFloorTab')],
                ] as const
              ).map(([groupOnly, label]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setShowGroupOnly(groupOnly)}
                  aria-pressed={showGroupOnly === groupOnly}
                  className="rounded-lg border border-[#DCEAE7] px-3 py-1.5 text-xs font-semibold text-[#205840] aria-pressed:border-[#B0CDBD] aria-pressed:bg-[#E7F3ED]"
                >
                  {label}
                </button>
              ))}
              {masterFloor && <p className="text-[11px] text-[#526674]">{t('booking.otherGroupHint')}</p>}
            </div>
          )}
          {!masterFloor && (
            <div className="rounded-2xl border border-[#DCEAE7] bg-[#F7FBF9] p-3.5 text-xs space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-bold text-[#145D4A]">
                  <Layers size={14} className="shrink-0" />
                  {t('booking.modelHeader', { count: courts.length })}
                  {archetypeMeta ? ` · ${archetypeMeta.label}` : ''}
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {venueModel?.environmentType && (
                    <span className="rounded-full bg-[#16422C] px-2.5 py-0.5 text-[10.5px] font-bold text-[#E7F7D4]">
                      {envLabels[venueModel.environmentType] ?? venueModel.environmentType}
                    </span>
                  )}
                  {venueModel?.surfaceType && (
                    <span className="rounded-full border border-[#CBE0D6] bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#15382A]">
                      {t('booking.surfacePrefix', { surface: venueModel.surfaceType })}
                    </span>
                  )}
                  {venueModel?.lightingType && (
                    <span className="rounded-full border border-[#CBE0D6] bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#15382A]">
                      {venueModel.lightingType}
                    </span>
                  )}
                  {venueModel?.ceilingHeightM && (
                    <span className="rounded-full border border-[#CBE0D6] bg-white px-2.5 py-0.5 text-[10.5px] font-semibold text-[#15382A]">
                      {t('booking.ceilingLabel', { height: venueModel.ceilingHeightM })}
                    </span>
                  )}
                </div>
              </div>

              {((venueModel?.amenities && venueModel.amenities.length > 0) || landmarks.length > 0) && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#3E584B]">
                  {(venueModel?.amenities ?? []).map((am) => (
                    <span key={am} className="rounded-md bg-white px-2 py-0.5 border border-[#E2EEE8] font-medium">
                      ✓ {am}
                    </span>
                  ))}
                  {landmarks
                    .filter((lm) => lm.type !== 'OBSTACLE')
                    .map((lm) => (
                      <span key={lm.id} className="rounded-md bg-[#EBF5F0] px-2 py-0.5 text-[#145D4A] font-semibold">
                        📍 {lm.label}
                      </span>
                    ))}
                </div>
              )}

              {venueModel?.overviewNote && (
                <p className="text-[11.5px] text-[#476458] leading-snug">{venueModel.overviewNote}</p>
              )}
            </div>
          )}

          <div
            className={`grid min-w-0 items-start gap-3.5 ${
              embeddedMode ? 'grid-cols-1' : 'lg:grid-cols-[minmax(0,1fr)_270px]'
            }`}
          >
            <div className="min-w-0">
              {masterFloor ? (
                <VenueFloorMap {...masterFloor} statuses={masterStatuses} selectedId={selection?.id} onSelect={choose} />
              ) : draft.placements.length > 0 ? (
                <CourtFloorCanvas
                  draft={draft}
                  selectedId={selection?.id ?? null}
                  onSelect={choose}
                  statuses={statuses}
                  unitCodes={unitCodes}
                  statusLabels={statusLabels}
                  disabledIds={disabledIds}
                  schematic={!data?.layout}
                  sportCode={listing.sportCode}
                  sportName={listing.sportName}
                  archetype={savedArchetype ?? 'PARALLEL_FACING'}
                  defaultView="3d"
                  showViewToggle
                  compact
                />
              ) : (
                <p className="rounded-xl border border-dashed border-[#DCEAE7] p-6 text-center text-xs text-[#526674]">
                  {t('booking.emptyCanvas')}
                </p>
              )}
            </div>

            <aside className="min-w-0 space-y-3 rounded-[20px] border border-[#DCEAE7] bg-[#FAFDFC] p-3.5">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[#E6EFEC] pb-2.5 text-[11px] text-[#405866]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#15473B]">
                  <span className="h-2 w-2 rounded-full bg-[#29734D]" />
                  {t('booking.legendOpen', { count: availableCount })}
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="h-2 w-2 rounded-full bg-[#D69232]" />
                  {t('booking.legendTaken', { count: takenCount })}
                </span>
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span className="h-2 w-2 rounded-full bg-slate-400" />
                  {t('booking.legendClosed')}
                </span>
              </div>

              <div className="space-y-1.5">
                <span className="block text-[11px] font-bold uppercase tracking-wider text-[#145D4A]">
                  {t('booking.quickPickHeading')}
                </span>
                <div
                  className={`grid gap-1.5 ${
                    embeddedMode ? 'grid-cols-3 sm:grid-cols-5' : 'grid-cols-2 sm:grid-cols-5 lg:grid-cols-2'
                  }`}
                >
                  {courts.map((court) => {
                    const isSelected = selection?.id === court.id;
                    const isDisabled = disabledIds.has(court.id);
                    const meta = choiceLabels[court.status];
                    const placement = placementsById.get(court.id);
                    const subtype = placement?.courtType
                      ? findCourtSubtypeSpec(listing.sportCode, placement.courtType)
                      : null;
                    return (
                      <button
                        key={court.id}
                        type="button"
                        aria-pressed={isSelected}
                        disabled={isDisabled}
                        onClick={() => choose(court.id)}
                        className={`flex items-center justify-between gap-1.5 rounded-xl border px-2.5 py-1.5 text-left text-[11.5px] font-bold transition ${
                          isSelected
                            ? 'border-[#16422C] bg-[#16422C] text-white shadow-xs'
                            : isDisabled
                              ? 'cursor-not-allowed border-slate-200 bg-slate-100/70 text-slate-400'
                              : 'cursor-pointer border-[#DCEAE7] bg-white text-[#15382A] hover:border-[#16422C]/50 hover:bg-[#EFF7F3]'
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate tabular-nums">{court.unitNumber}</span>
                          {(subtype || placement?.tier === 'VIP') && (
                            <span
                              className={`block truncate text-[9.5px] font-medium ${
                                isSelected ? 'text-[#E7F7D4]' : 'text-[#526674]'
                              }`}
                            >
                              {placement?.tier === 'VIP' ? 'VIP · ' : ''}
                              {subtype?.shortTag ?? ''}
                            </span>
                          )}
                        </span>
                        <span
                          aria-hidden="true"
                          className={`h-2 w-2 shrink-0 rounded-full ${isSelected ? 'bg-[#E7F7D4]' : meta.dot}`}
                          title={meta.label}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>

              {masterFloor && selectedCourt ? (
                <div className="space-y-1.5 rounded-xl border border-[#C7DCCD] bg-white p-3 text-xs text-[#36574A]">
                  <p className="font-bold text-[#15473B]">
                    {selectedCourt.unitNumber} · {selection?.label}
                  </p>
                  {selectedMasterPlacement ? (
                    <>
                      <p>{findCourtSubtypeSpec(listing.sportCode, selectedMasterPlacement.modelCode).name}</p>
                      <p>
                        {selectedMasterPlacement.widthCm / 100} × {selectedMasterPlacement.lengthCm / 100} m ·{' '}
                        {t('booking.rotationDeg', { deg: selectedMasterPlacement.rotationDeg })}
                      </p>
                    </>
                  ) : (
                    <p>{t('booking.notOnMasterFloor')}</p>
                  )}
                </div>
              ) : selectedCourt && selectedLocation ? (
                <div className="space-y-1.5 rounded-xl border border-[#C7DCCD] bg-white p-3 text-[11.5px] shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1 font-bold text-[#16422C]">
                      <CheckCircle2 size={13} className="shrink-0" />
                      {selectedCourt.unitNumber} · {selection?.label}
                    </span>
                    <span className="rounded-full bg-[#E7F7D4] px-2 py-0.5 text-[10px] font-bold text-[#16422C]">
                      {COURT_TIER_OPTIONS.find((opt) => opt.code === selectedPlacement?.tier)?.badge ??
                        t('booking.selectedBadge')}
                    </span>
                  </div>
                  {selectedPlacement?.courtType && (
                    <p className="text-[11px] font-semibold text-[#0E4F7E]">
                      {t('booking.courtSubtypePrefix', {
                        name: findCourtSubtypeSpec(listing.sportCode, selectedPlacement.courtType).name,
                      })}
                    </p>
                  )}
                  <p className="flex items-center gap-1.5 font-semibold text-[#152938]">
                    <Compass size={12} className="shrink-0 text-[#148162]" />
                    {selectedPlacement?.zoneName || selectedLocation.zoneLabel}
                  </p>
                  <p className="text-[#476458] leading-snug">
                    {selectedPlacement?.surfaceSpec
                      ? `${selectedPlacement.surfaceSpec} · `
                      : `${selectedLocation.wingLabel} · `}
                    <span className="tabular-nums font-medium">{selectedLocation.dimensionsLabel}</span>
                  </p>
                  {selectedPlacement?.features && selectedPlacement.features.length > 0 && (
                    <div className="flex flex-wrap gap-1 pt-0.5">
                      {selectedPlacement.features.map((f) => (
                        <span
                          key={f}
                          className="rounded-full bg-[#ECF7F2] px-2 py-0.5 text-[10px] font-semibold text-[#145D4A]"
                        >
                          {f}
                        </span>
                      ))}
                    </div>
                  )}
                  <p className="flex items-center gap-1 text-[11px] text-[#526674]">
                    <MapPin size={11} className="shrink-0" />
                    {selectedPlacement?.positionNote || selectedLocation.landmarkLabel}
                  </p>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed border-[#CBE0D6] bg-white/80 p-3 text-[11px] leading-relaxed text-[#476458]">
                  <p className="flex items-center gap-1.5 font-semibold text-[#16422C]">
                    <Sparkles size={12} className="shrink-0" />
                    {t('booking.autoModeTitle')}
                  </p>
                  <p className="mt-0.5">{t('booking.autoModeDesc')}</p>
                </div>
              )}
            </aside>
          </div>
        </div>
      )}
    </section>
  );

  return embeddedMode ? content : <ScrollReveal yOffset={12}>{content}</ScrollReveal>;
}
