import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CalendarDays, ChevronLeft, ChevronRight, ExternalLink, LayoutGrid, Lock, Plus, Printer, Trash2, X } from 'lucide-react';
import type { LessorBookingOrder, PublishedListing } from '@shared/types/marketplace';
import { PillSelect } from '@shared/components/ui/FairwayControls';
import { ScrollReveal } from '@shared/components/ui/motionPrimitives';
import { WeeklyBookingCard, weeklyBookingStatus } from './WeeklyBookingCard';

export interface WeeklyFixedBlock {
  id: string;
  dateIso: string;
  hour: number;
  groupId: string;
  groupName: string;
  unitNumber: string;
  title: string;
  kind: 'RECURRING_CLIENT' | 'MAINTENANCE';
}

interface WeeklyScheduleGridProps {
  expanded?: boolean;
  venueName?: string;
  onOpenVenue?: () => void;
  onOpenCourtInventory?: () => void;
  listings: PublishedListing[];
  providerOrders: LessorBookingOrder[];
  fixedBlocks: WeeklyFixedBlock[];
  onAddFixedBlock: (block: WeeklyFixedBlock) => void;
  onRemoveFixedBlock: (blockId: string) => void;
  onOpenOrderDetail: (orderId: string) => void;
}

interface ScheduleCell {
  orders: LessorBookingOrder[];
  blocks: WeeklyFixedBlock[];
  hasCollision: boolean;
}

const weekdayKeys = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;
const vietnamDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' });
const scheduleStatuses = ['CONFIRMED', 'COMPLETED', 'HELD'] as const;
const weekOffsets = [-2, -1, 0, 1, 2, 3, 4];
const weekButton = 'grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#DDE8E1] bg-white text-[#16422C] hover:bg-[#EDF5EF] disabled:opacity-40';

function shiftDate(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function formatShortDate(iso: string) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

function hourLabel(hour: number) {
  return `${String(hour).padStart(2, '0')}:00`;
}

function unitKey(unit: string) {
  const number = unit.match(/\d+$/)?.[0];
  return number ? String(Number(number)) : unit.trim().toLowerCase();
}

export function WeeklyScheduleGrid({
  expanded = false, venueName, onOpenVenue, onOpenCourtInventory,
  listings, providerOrders, fixedBlocks, onAddFixedBlock, onRemoveFixedBlock, onOpenOrderDetail,
}: WeeklyScheduleGridProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en-US' : 'vi-VN';
  const time = useMemo(
    () => new Intl.DateTimeFormat(locale, { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }),
    [locale]
  );

  const orderTimeLabel = (order: LessorBookingOrder) => {
    if (!order.slotStart) return order.slotLabel;
    const start = new Date(order.slotStart);
    if (!order.slotEnd) return time.format(start);
    const end = new Date(order.slotEnd);
    const day = vietnamDate.format(end);
    return `${time.format(start)}–${time.format(end)}${day !== vietnamDate.format(start) ? ` (${formatShortDate(day)})` : ''}`;
  };

  const [weekOffset, setWeekOffset] = useState(0);
  const [mobileDay, setMobileDay] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState('ALL');
  const [unitFilter, setUnitFilter] = useState('ALL');
  const [hiddenStatuses, setHiddenStatuses] = useState<Set<LessorBookingOrder['status']>>(() => new Set());
  const [showFixed, setShowFixed] = useState(true);
  const [showConflictOnly, setShowConflictOnly] = useState(false);
  const [compact, setCompact] = useState(false);

  const [draftCell, setDraftCell] = useState<{ dateIso: string; dayLabel: string; hour: number } | null>(null);
  const [draftTitle, setDraftTitle] = useState(() => t('opsExtra.staff.weeklySchedule.defaultClubTitle'));
  const [draftUnit, setDraftUnit] = useState('S\u00e2n 01');
  const [draftKind, setDraftKind] = useState<WeeklyFixedBlock['kind']>('RECURRING_CLIENT');

  const today = vietnamDate.format(new Date());
  const weekBase = shiftDate(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
  const weekStart = shiftDate(weekBase, weekOffset * 7);
  const weekDays = weekdayKeys.map((dayKey, index) => {
    const iso = shiftDate(weekStart, index);
    return { dayName: t(`opsExtra.staff.weeklySchedule.weekdays.${dayKey}`), iso, short: formatShortDate(iso), isToday: iso === today };
  });
  const weekEnd = weekDays[6].iso;
  const currentMobileDay = weekDays.find(day => day.iso === mobileDay)
    ?? weekDays.find(day => day.isToday) ?? weekDays[0];

  const weekOptions = weekOffsets.map(offset => {
    const start = shiftDate(weekBase, offset * 7);
    const end = shiftDate(start, 6);
    return { value: String(offset), label: `${formatShortDate(start)} – ${formatShortDate(end)}/${end.slice(0, 4)}` };
  });

  const changeWeek = (offset: number) => {
    setWeekOffset(offset);
    setMobileDay(null);
  };
  const changeStatusVisibility = (status: LessorBookingOrder['status']) => {
    setHiddenStatuses(current => {
      const next = new Set(current);
      if (next.has(status)) next.delete(status);
      else next.add(status);
      return next;
    });
  };

  const availableUnits = useMemo(() => {
    const capacity = listings.reduce((max, listing) => Math.max(max, listing.upcomingSlots[0]?.totalCapacity ?? 4), 4);
    return Array.from({ length: Math.min(12, capacity) }, (_, index) => {
      const num = String(index + 1).padStart(2, '0');
      return { value: `S\u00e2n ${num}`, label: t('opsExtra.staff.weeklySchedule.unitLabel', { num }) };
    });
  }, [listings, t]);

  const { cellIndex, hours, countByDay, totalOrders } = useMemo(() => {
    const cells = new Map<string, ScheduleCell>();
    const counts = new Map<string, number>();
    let firstHour = 6;
    let lastHour = 21;
    let total = 0;
    const getCell = (date: string, hour: number) => {
      const key = `${date}__${hour}`;
      const cell = cells.get(key) ?? { orders: [], blocks: [], hasCollision: false };
      cells.set(key, cell);
      firstHour = Math.min(firstHour, hour);
      lastHour = Math.max(lastHour, hour);
      return cell;
    };

    for (const order of providerOrders) {
      if (!scheduleStatuses.some(status => status === order.status) || hiddenStatuses.has(order.status)) continue;
      if (groupFilter !== 'ALL' && order.groupId !== groupFilter) continue;
      if (unitFilter !== 'ALL' && unitKey(order.unitNumber) !== unitKey(unitFilter)) continue;
      const date = order.dateIso ?? (order.slotStart ? vietnamDate.format(new Date(order.slotStart)) : '');
      const hour = order.slotHour ?? (order.slotStart ? Number(time.format(new Date(order.slotStart)).slice(0, 2)) : NaN);
      if (date < weekStart || date > weekEnd || !Number.isInteger(hour) || hour < 0 || hour > 23) continue;
      getCell(date, hour).orders.push(order);
    }

    if (showFixed) {
      for (const block of fixedBlocks) {
        if (block.dateIso < weekStart || block.dateIso > weekEnd) continue;
        if (groupFilter !== 'ALL' && block.groupId !== groupFilter) continue;
        if (unitFilter !== 'ALL' && unitKey(block.unitNumber) !== unitKey(unitFilter)) continue;
        getCell(block.dateIso, block.hour).blocks.push(block);
      }
    }

    for (const [key, cell] of cells) {
      cell.orders.sort((left, right) => (left.slotStart ?? left.slotLabel).localeCompare(right.slotStart ?? right.slotLabel));
      const units = [...cell.orders, ...cell.blocks].map(item => `${item.groupId}__${unitKey(item.unitNumber)}`);
      cell.hasCollision = new Set(units).size < units.length;
      if (!showConflictOnly || cell.hasCollision) {
        const day = key.slice(0, 10);
        counts.set(day, (counts.get(day) ?? 0) + cell.orders.length + cell.blocks.length);
        total += cell.orders.length;
      }
    }

    return {
      cellIndex: cells, hours: Array.from({ length: lastHour - firstHour + 1 }, (_, index) => firstHour + index),
      countByDay: counts, totalOrders: total,
    };
  }, [providerOrders, fixedBlocks, groupFilter, unitFilter, hiddenStatuses, showFixed, showConflictOnly, weekStart, weekEnd, time]);

  const handleSaveFixedBlock = (event: FormEvent) => {
    event.preventDefault();
    if (!draftCell) return;
    const listing = listings.find(item => item.groupId === groupFilter) ?? listings[0];
    onAddFixedBlock({
      id: `blk-${Date.now()}`, dateIso: draftCell.dateIso, hour: draftCell.hour,
      groupId: listing?.groupId ?? '', groupName: listing?.groupName ?? t('opsExtra.staff.weeklySchedule.defaultVenueGroup'),
      unitNumber: draftUnit, title: draftTitle.trim()
        || (draftKind === 'MAINTENANCE' ? t('opsExtra.staff.weeklySchedule.defaultMaintenanceTitle') : t('opsExtra.staff.weeklySchedule.defaultRecurringTitle')),
      kind: draftKind,
    });
    setDraftCell(null);
  };

  const openBlock = (day: (typeof weekDays)[number], hour: number) => {
    setDraftCell({ dateIso: day.iso, dayLabel: `${day.dayName} · ${day.short}`, hour });
  };

  const renderCell = (cell: ScheduleCell, day: (typeof weekDays)[number], preview: boolean) => (
    <div className="space-y-1.5">
      {cell.hasCollision && <p className="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">{t('opsExtra.staff.weeklySchedule.collisionBadge')}</p>}
      {cell.orders.map(order => (
        <WeeklyBookingCard key={order.orderId} order={order} dateLabel={`${day.dayName}, ${day.short}`}
          timeLabel={orderTimeLabel(order)} preview={preview} roomy={expanded && preview} onOpen={() => onOpenOrderDetail(order.orderId)} />
      ))}
      {cell.blocks.map(block => (
        <div key={block.id} className={`flex items-start gap-1.5 rounded-xl border p-2 text-[11px] ${block.kind === 'MAINTENANCE'
          ? 'border-[#E9DAB6] bg-[#FCF7EB] text-[#604721]' : 'border-[#D4DFD8] bg-[#F0F5F2] text-[#284B3A]'}`}>
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{block.unitNumber} · {block.title}</p>
            <p className="truncate opacity-80">{block.groupName}</p>
          </div>
          <button type="button" onClick={() => onRemoveFixedBlock(block.id)} aria-label={t('opsExtra.staff.weeklySchedule.deleteBlockAria', { title: block.title })}
            className="rounded p-1.5 hover:bg-white/70 hover:text-rose-700">
            <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );

  const visibleHours = compact || showConflictOnly
    ? hours.filter(hour => weekDays.some(day => {
        const cell = cellIndex.get(`${day.iso}__${hour}`);
        return cell && (!showConflictOnly || cell.hasCollision);
      }))
    : hours;

  const dayCells = hours.flatMap(hour => {
    const cell = cellIndex.get(`${currentMobileDay.iso}__${hour}`);
    return cell && (!showConflictOnly || cell.hasCollision) ? [{ hour, cell }] : [];
  });

  return (
    <ScrollReveal yOffset={14}>
    <section aria-label={t('opsExtra.staff.weeklySchedule.sectionAria')} className={`min-w-0 overflow-hidden rounded-[24px] border border-[#DEE9E1] bg-white
      ${expanded ? 'lg:rounded-[26px] lg:shadow-[0_8px_28px_rgba(24,63,44,0.07)]' : 'shadow-xs'}`}>
      <header className={`border-b border-[#E1EBE4] px-4 py-4 sm:px-5
        ${expanded ? 'bg-[#F8FBF9] lg:px-8 lg:py-6' : 'bg-gradient-to-r from-[#F3F8F4] to-white'}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#16422C] text-white
              ${expanded ? 'lg:h-12 lg:w-12 lg:rounded-2xl' : ''}`}>
              <CalendarDays aria-hidden="true" className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h2 className={`font-bold tracking-tight text-[#15382A] ${expanded ? 'text-lg sm:text-xl lg:text-[27px]' : 'text-lg sm:text-xl'}`}>{t('opsExtra.staff.weeklySchedule.heading')}</h2>
              {expanded && venueName && <p className="hidden text-sm leading-snug text-[#527064] lg:block">{venueName}</p>}
              <p className={`text-xs tabular-nums text-[#466355] ${expanded ? 'lg:hidden' : ''}`}>{t('opsExtra.staff.weeklySchedule.summaryCountTz', { count: totalOrders })}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {expanded && (
              <span className="hidden rounded-full bg-[#EAF3ED] px-3 py-1.5 text-xs font-semibold tabular-nums text-[#214D39] lg:inline-flex">
                {t('opsExtra.staff.weeklySchedule.summaryCountTz', { count: totalOrders })}
              </span>
            )}
            {onOpenCourtInventory && (
              <button type="button" onClick={onOpenCourtInventory}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#16422C] px-3 text-xs font-semibold text-white hover:bg-[#23563C] print:hidden">
                <LayoutGrid aria-hidden="true" className="h-4 w-4" /> {t('opsExtra.staff.weeklySchedule.floorAndGroupsBtn')}
              </button>
            )}
            {onOpenVenue && (
              <button type="button" onClick={onOpenVenue}
                className="hidden min-h-10 items-center gap-1.5 rounded-xl border border-[#DDE8E1] bg-white px-3 text-xs font-semibold text-[#16422C] hover:bg-[#EDF5EF] lg:inline-flex print:hidden">
                <ExternalLink aria-hidden="true" className="h-4 w-4" /> {t('opsExtra.staff.weeklySchedule.viewShopBtn')}
              </button>
            )}
            <button type="button" onClick={() => window.print()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#DDE8E1] bg-white px-3 text-xs font-semibold text-[#16422C] hover:bg-[#EDF5EF] print:hidden">
              <Printer aria-hidden="true" className="h-4 w-4" /> {t('opsExtra.staff.weeklySchedule.printBtn')}
            </button>
          </div>
        </div>

        <div className={`mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.7fr)]
          ${expanded ? 'lg:mt-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,0.7fr)] lg:gap-3' : ''}`}>
          <div className={`flex min-w-0 items-center gap-1.5 sm:col-span-2 xl:col-span-1 ${expanded ? 'lg:col-span-1' : ''}`}>
            <button type="button" aria-label={t('opsExtra.staff.weeklySchedule.prevWeekAria')} className={weekButton}
              disabled={weekOffset === weekOffsets[0]} onClick={() => changeWeek(weekOffset - 1)}>
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            </button>
            <div className="min-w-0 flex-1">
              <PillSelect variant="soft" ariaLabel={t('opsExtra.staff.weeklySchedule.selectWeekAria')} value={String(weekOffset)}
                onChange={value => changeWeek(Number(value))} options={weekOptions} />
            </div>
            <button type="button" aria-label={t('opsExtra.staff.weeklySchedule.nextWeekAria')} className={weekButton}
              disabled={weekOffset === weekOffsets[weekOffsets.length - 1]} onClick={() => changeWeek(weekOffset + 1)}>
              <ChevronRight aria-hidden="true" className="h-4 w-4" />
            </button>
            {weekOffset !== 0 && (
              <button type="button" onClick={() => changeWeek(0)}
                className="h-10 shrink-0 rounded-xl border border-[#DDE8E1] bg-white px-2 text-[11px] font-semibold text-[#16422C] hover:bg-[#EDF5EF]">
                {t('opsExtra.staff.weeklySchedule.thisWeekBtn')}
              </button>
            )}
          </div>
          <PillSelect variant="soft" ariaLabel={t('opsExtra.staff.weeklySchedule.filterGroupAria')} value={groupFilter} onChange={setGroupFilter}
            options={[{ value: 'ALL', label: t('opsExtra.staff.weeklySchedule.allGroups') }, ...listings.map(listing => ({ value: listing.groupId, label: listing.groupName }))]} />
          <PillSelect variant="soft" ariaLabel={t('opsExtra.staff.weeklySchedule.filterUnitAria')} value={unitFilter} onChange={setUnitFilter}
            options={[{ value: 'ALL', label: t('opsExtra.staff.weeklySchedule.allUnits') }, ...availableUnits]} />
        </div>

        <div aria-label={t('opsExtra.staff.weeklySchedule.statusFilterAria')} className={`mt-3 flex flex-wrap gap-x-3 gap-y-1.5
          ${expanded ? 'lg:mt-4 lg:gap-x-5 lg:border-t lg:border-[#E1EBE4] lg:pt-3' : ''}`}>
          {scheduleStatuses.map(key => (
            <label key={key} className="flex items-center gap-1.5 text-[11px] font-medium text-[#345546]">
              <input type="checkbox" checked={!hiddenStatuses.has(key)} onChange={() => changeStatusVisibility(key)}
                className="accent-[#16422C]" />
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${weeklyBookingStatus[key].marker}`} />
              {t(weeklyBookingStatus[key].titleKey)}
            </label>
          ))}
          <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#345546]">
            <input type="checkbox" checked={showFixed} onChange={event => setShowFixed(event.target.checked)} className="accent-[#16422C]" />
            {t('opsExtra.staff.weeklySchedule.fixedOrMaintenance')}
          </label>
          <label className="hidden items-center gap-1.5 text-[11px] font-medium text-[#345546] lg:flex">
            <input type="checkbox" checked={compact} onChange={event => setCompact(event.target.checked)} className="accent-[#16422C]" />
            {t('opsExtra.staff.weeklySchedule.compactHoursOnly')}
          </label>
          <label className="flex items-center gap-1.5 text-[11px] font-medium text-[#345546]">
            <input type="checkbox" checked={showConflictOnly} onChange={event => setShowConflictOnly(event.target.checked)} className="accent-[#16422C]" />
            {t('opsExtra.staff.weeklySchedule.conflictsOnly')}
          </label>
        </div>
      </header>

      <div className="hidden overflow-x-auto lg:block print:block print:overflow-visible">
        <table aria-label={t('opsExtra.staff.weeklySchedule.tableAria')} className="w-full min-w-[790px] table-fixed border-separate border-spacing-0 text-xs print:min-w-0">
          <thead>
            <tr>
              <th scope="col" className={`sticky left-0 z-[1] border-b border-r border-[#E3ECE5] bg-[#F1F6F2] text-left font-semibold text-[#355545]
                ${expanded ? 'w-[82px] px-3 py-3.5' : 'w-[68px] px-2 py-2'}`}>{t('opsExtra.staff.weeklySchedule.hourCol')}</th>
              {weekDays.map(day => (
                <th key={day.iso} scope="col" aria-current={day.isToday ? 'date' : undefined}
                  className={`border-b border-r border-[#E3ECE5] text-left last:border-r-0
                    ${expanded ? 'px-3 py-3.5' : 'px-2 py-2'}
                    ${day.isToday ? 'bg-[#16422C] text-white' : 'bg-[#F6F9F6] text-[#254737]'}`}>
                  <span className="flex items-center justify-between gap-1 font-semibold">
                    {day.dayName}
                    {expanded && day.isToday && (
                      <span className="rounded-full bg-white/15 px-1.5 py-0.5 text-[10px] font-medium">{t('opsExtra.staff.weeklySchedule.todayBadge')}</span>
                    )}
                  </span>
                  <time dateTime={day.iso} className={`block font-semibold tabular-nums
                    ${expanded ? 'mt-0.5 text-base' : 'text-[11px]'}
                    ${day.isToday ? 'text-emerald-50/90' : 'text-[#537064]'}`}>{day.short}</time>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {visibleHours.length === 0 && (
              <tr><td colSpan={8} className="p-4 text-center text-sm text-[#50685D]">{t('opsExtra.staff.weeklySchedule.emptyWeek')}</td></tr>
            )}
            {visibleHours.map(hour => (
              <tr key={hour} className={expanded ? 'even:bg-[#FAFCFA]' : undefined}>
                <th scope="row" className={`sticky left-0 z-[1] border-b border-r border-[#E6EEE8] bg-[#F8FAF8] text-left align-top font-semibold tabular-nums text-[#436355]
                  ${expanded ? 'px-3 py-3.5 text-xs' : 'px-2 py-2 text-[11px]'}`}>
                  {hourLabel(hour)}
                </th>
                {weekDays.map(day => {
                  const cell = cellIndex.get(`${day.iso}__${hour}`);
                  const visible = cell && (!showConflictOnly || cell.hasCollision);
                  return (
                    <td key={day.iso} className={`group/cell border-b border-r border-[#E6EEE8] align-top last:border-r-0
                      ${expanded ? 'h-[52px] p-1.5' : 'h-9 p-1'}
                      ${day.isToday ? 'bg-[#F1F7F2]' : expanded ? '' : 'bg-white'}`}>
                      {visible && renderCell(cell, day, true)}
                      {!showConflictOnly && (
                        <button type="button" onClick={() => openBlock(day, hour)} aria-label={t('opsExtra.staff.weeklySchedule.addBlockAria', { day: day.dayName, hour: hourLabel(hour) })}
                          className={`flex w-full items-center justify-center rounded-md text-[#387256] opacity-0 group-hover/cell:opacity-100 hover:bg-[#E6F1E9] focus-visible:opacity-100 ${visible ? 'mt-0.5 h-5' : expanded ? 'h-9' : 'h-7'}`}>
                          <Plus aria-hidden="true" className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="px-3 pb-4 pt-3 lg:hidden print:hidden">
        <div aria-label={t('opsExtra.staff.weeklySchedule.selectDayAria')} className="grid grid-cols-7 gap-px rounded-[16px] bg-[#F1F6F2] p-0.5">
          {weekDays.map(day => (
            <button type="button" key={day.iso} onClick={() => setMobileDay(day.iso)} aria-pressed={day.iso === currentMobileDay.iso}
              aria-current={day.isToday ? 'date' : undefined} aria-label={t('opsExtra.staff.weeklySchedule.mobileDayAria', { day: day.dayName, short: day.short, count: countByDay.get(day.iso) ?? 0 })}
              className={`min-h-12 min-w-0 rounded-xl text-center text-[10px] font-semibold tabular-nums ${day.iso === currentMobileDay.iso
                ? 'bg-[#16422C] text-white' : 'text-[#355545] hover:bg-[#E5EFE8]'}`}>
              <span className="block">{day.dayName}</span><span className="block text-xs">{day.short}</span>
            </button>
          ))}
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[#15382A]">{currentMobileDay.dayName} · {currentMobileDay.short}</h3>
          {!showConflictOnly && (
            <button type="button" onClick={() => openBlock(currentMobileDay, hours[0])}
              className="inline-flex min-h-10 items-center gap-1 rounded-xl border border-[#DDE8E1] px-2.5 text-xs font-semibold text-[#16422C] hover:bg-[#EDF5EF]">
              <Plus aria-hidden="true" className="h-3.5 w-3.5" /> {t('opsExtra.staff.weeklySchedule.addBlockBtn')}
            </button>
          )}
        </div>
        <div className="mt-2 space-y-2">
          {dayCells.length ? dayCells.map(({ hour, cell }) => (
            <div key={hour}>{renderCell(cell, currentMobileDay, false)}</div>
          )) : <p className="rounded-xl border border-dashed border-[#DDE8E1] p-3 text-sm text-[#50685D]">{t('opsExtra.staff.weeklySchedule.emptyDay')}</p>}
        </div>
      </div>
      {/* OVERLAY MODAL FOR ADDING FIXED / MAINTENANCE BLOCK */}
      {draftCell && (
        <div
          onClick={() => setDraftCell(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveFixedBlock}
            className="w-full max-w-md rounded-[26px] border border-neutral-200 bg-white p-6 shadow-2xl space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#E8F0EA] px-2.5 py-0.5 text-[10.5px] font-bold text-[#16422C]">
                  <Lock className="h-3 w-3" />
                  {t('opsExtra.staff.weeklySchedule.modalBadge')}
                </span>
                <h4 className="mt-1 text-base font-bold text-[#0F172A]">
                  {draftCell.dayLabel} • {String(draftCell.hour).padStart(2, '0')}:00 –{' '}
                  {String(draftCell.hour + 1).padStart(2, '0')}:00
                </h4>
              </div>
              <button
                type="button"
                onClick={() => setDraftCell(null)}
                aria-label={t('opsExtra.staff.weeklySchedule.closeModalAria')}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-200 text-neutral-500 hover:bg-neutral-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {[
                { id: 'RECURRING_CLIENT' as const, label: t('opsExtra.staff.weeklySchedule.kindRecurring') },
                { id: 'MAINTENANCE' as const, label: t('opsExtra.staff.weeklySchedule.kindMaintenance') },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setDraftKind(opt.id)}
                  className={`rounded-xl border px-3 py-2 font-bold transition cursor-pointer ${
                    draftKind === opt.id
                      ? 'border-[#16422C] bg-[#E7F7D4]/70 text-[#16422C]'
                      : 'border-neutral-200 bg-[#F8FAFC] text-neutral-600'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <PillSelect variant="soft" ariaLabel={t('opsExtra.staff.weeklySchedule.selectStartHourAria')}
              value={String(draftCell.hour)} onChange={value => setDraftCell({ ...draftCell, hour: Number(value) })}
              options={hours.map(hour => ({ value: String(hour), label: hourLabel(hour) }))} />

            <div>
              <label className="mb-1 block font-semibold text-neutral-700">{t('opsExtra.staff.weeklySchedule.applyUnitLabel')}</label>
              <PillSelect
                variant="soft"
                ariaLabel={t('opsExtra.staff.weeklySchedule.selectUnitAria')}
                value={draftUnit}
                onChange={setDraftUnit}
                options={availableUnits}
              />
            </div>

            <div>
              <label className="mb-1 block font-semibold text-neutral-700">{t('opsExtra.staff.weeklySchedule.noteLabel')}</label>
              <input
                type="text"
                required
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder={t('opsExtra.staff.weeklySchedule.notePlaceholder')}
                className="w-full rounded-xl border border-neutral-200 bg-[#F8FAFC] px-3.5 py-2.5 text-[#0F172A] focus:border-[#16422C] focus:bg-white focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDraftCell(null)}
                className="rounded-full border border-neutral-200 bg-white px-4 py-2 font-semibold text-neutral-700 hover:bg-neutral-50 cursor-pointer"
              >
                {t('opsExtra.staff.weeklySchedule.cancelBtn')}
              </button>
              <button
                type="submit"
                className="rounded-full bg-[#16422C] px-4 py-2 font-bold text-white hover:bg-[#0F172A] cursor-pointer"
              >
                {t('opsExtra.staff.weeklySchedule.saveBtn')}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
    </ScrollReveal>
  );
}
