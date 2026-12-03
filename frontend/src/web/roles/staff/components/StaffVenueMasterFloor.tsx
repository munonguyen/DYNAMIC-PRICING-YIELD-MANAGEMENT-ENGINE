import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowUpRight, MapPin } from 'lucide-react';
import { findCourtSubtypeSpec } from '@shared/components/court-floor/sportCourtSpecs';
import { VenueFloorMap, type VenueMapStatus } from '@shared/components/venue-floor/VenueFloorMap';
import type { LessorBookingOrder, VenueCourt, VenueCourtSnapshot, VenueMasterFloor } from '@shared/types/marketplace';

const statusDot: Record<VenueCourt['status'], string> = {
  AVAILABLE: '#21734C',
  RENTED: '#15685E',
  AWAITING_CHECK_IN: '#9B5B0B',
  PAYMENT_HOLD: '#35739E',
  UNAVAILABLE: '#68797E',
};

export function StaffVenueMasterFloor({ map, snapshot, selectedId, onSelect, onInspect, onOpenOrder, bookingTime }: {
  map: VenueMasterFloor;
  snapshot: VenueCourtSnapshot;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onInspect?: (court: VenueCourt) => void;
  onOpenOrder: (id: string) => void;
  bookingTime: (order: LessorBookingOrder) => string;
}) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState({ id: '', selectedId });
  const courtById = useMemo(() => new Map(snapshot.courts.map(court => [court.id, court])), [snapshot.courts]);
  const statuses = useMemo(() => new Map<string, VenueMapStatus>(snapshot.courts.map(court => [court.id, {
    label: t(`opsExtra.staff.courtFloorStatus.${court.status}`), color: statusDot[court.status], muted: court.status === 'UNAVAILABLE',
  }])), [snapshot.courts, t]);
  const groups = new Map(map.courts.map(({ unit }) => [unit.groupId, unit.groupName]));
  const selectedCourt = selectedId ? courtById.get(selectedId) : undefined;
  const groupId = selectedCourt && groupFilter.selectedId !== selectedId && selectedCourt.groupId !== groupFilter.id
    ? '' : groupFilter.id;
  const courts = map.courts.filter(({ unit }) => !groupId || unit.groupId === groupId);
  const visibleSelectedId = courts.some(({ unit }) => unit.id === selectedId) ? selectedId : null;
  const focused = courts.find(({ unit }) => unit.id === (preview ?? visibleSelectedId));
  const live = focused ? courtById.get(focused.unit.id) : undefined;
  const order = live?.reservationId ? snapshot.bookings.find(item => item.reservationId === live.reservationId) : undefined;
  const unmapped = snapshot.courts.length - map.courts.length;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[#264C3E]">
          {t('opsExtra.staff.masterFloor.filterByGroup')}
          <select value={groupId} onChange={event => { setGroupFilter({ id: event.target.value, selectedId }); setPreview(null); }}
            className="max-w-full rounded-lg border border-[#D7E6DE] bg-white px-2 py-1.5 text-xs">
            <option value="">{t('opsExtra.staff.masterFloor.allGroups')}</option>
            {[...groups].map(([id, name]) => <option value={id} key={id}>{name}</option>)}
          </select>
        </label>
        <span className="text-xs text-[#526C60]">
          {t('opsExtra.staff.masterFloor.courtsOnMap', { count: courts.length })}
          {unmapped > 0 ? ` · ${t('opsExtra.staff.masterFloor.unmappedBelow', { count: unmapped })}` : ''}
        </span>
      </div>
      <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_224px]">
        <VenueFloorMap {...map} courts={courts} statuses={statuses} selectedId={visibleSelectedId}
          onSelect={onSelect} onPreview={setPreview} />
        <aside aria-label={t('opsExtra.staff.masterFloor.mapInfoAria')} className="min-w-0 rounded-2xl border border-[#DFEBE4] bg-[#F8FBF9] p-3.5">
          <h3 className="flex items-center gap-1.5 text-sm font-bold text-[#173D31]"><MapPin size={15} aria-hidden="true" /> {t('opsExtra.staff.masterFloor.courtStatusTitle')}</h3>
          <div className="mt-2.5 space-y-1.5 text-[11px] font-medium text-[#435F55]">
            {Object.entries(statusDot).map(([status, color]) => (
              <div key={status} className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
                {t(`opsExtra.staff.courtFloorStatus.${status}`)}
              </div>
            ))}
          </div>
          {focused && live ? (
            <div className="mt-3 space-y-1.5 rounded-xl border border-[#DCEBE2] bg-white p-2.5 text-xs text-[#435F55]">
              <p className="font-bold text-[#163E31]">{focused.unit.unitNumber} · {focused.placement.label}</p>
              <p>{findCourtSubtypeSpec(focused.unit.sportCode, focused.placement.modelCode).name}</p>
              <p>{focused.unit.groupName}</p>
              <p className="font-semibold" style={{ color: statusDot[live.status] }}>{t(`opsExtra.staff.courtFloorStatus.${live.status}`)}</p>
              {order && <p>{bookingTime(order)} · {order.customerName}</p>}
              {onInspect && <button type="button" className="block font-semibold text-[#175740] hover:underline" onClick={() => onInspect(live)}>{t('opsExtra.staff.masterFloor.courtInfoBtn')}</button>}
              {order && <button type="button" className="inline-flex items-center gap-1 font-semibold text-[#175740] hover:underline"
                onClick={() => onOpenOrder(order.reservationId)}>{t('opsExtra.staff.masterFloor.openBookingBtn')} <ArrowUpRight size={12} /></button>}
            </div>
          ) : <p className="mt-3 border-t border-[#DFEBE4] pt-2.5 text-xs text-[#526C60]">{t('opsExtra.staff.masterFloor.hoverHint')}</p>}
        </aside>
      </div>
    </div>
  );
}
