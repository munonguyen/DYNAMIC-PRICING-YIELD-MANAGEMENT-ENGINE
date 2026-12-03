import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Activity,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock3,
  ExternalLink,
  DraftingCompass,
  LayoutGrid,
  List,
  MapPin,
  RefreshCw,
  Search,
  Users,
  Wallet,
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import type { LessorBookingOrder, PublishedListing, VenueCourt, VenueCourtSnapshot } from '@shared/types/marketplace';
import { formatVnd } from '@shared/api/marketplaceApi';
import { floorStatuses, type VenueFloorArchetype } from '@shared/components/court-floor/CourtFloorCanvas';
import { LiveCourtFloor } from './LiveCourtFloor';
import { StaffVenueMasterFloor } from './StaffVenueMasterFloor';
import { PillSelect } from '@shared/components/ui/FairwayControls';
import {
  AnimatedCounter,
  AnimatedVnd,
  DASHBOARD_STAGGER_CONTAINER,
  DASHBOARD_STAGGER_ITEM,
  ScrollReveal,
} from '@shared/components/ui/motionPrimitives';

const bookingStatuses = {
  RENTED: { labelKey: 'opsExtra.staff.courtFloorStatus.RENTED', tone: floorStatuses.RENTED.tile },
  CONFIRMED: { labelKey: 'opsExtra.staff.staffCourtStatus.status.CONFIRMED', tone: floorStatuses.AWAITING_CHECK_IN.tile },
  HELD: { labelKey: 'opsExtra.staff.staffCourtStatus.status.HELD', tone: floorStatuses.PAYMENT_HOLD.tile },
  CHECKED_IN: { labelKey: 'opsExtra.staff.staffCourtStatus.status.CHECKED_IN', tone: 'border-[#B2D1C5] bg-[#DDEDE6] text-[#15473B]' },
  ENDED: { labelKey: 'opsExtra.staff.staffCourtStatus.status.ENDED', tone: 'border-slate-200 bg-slate-50 text-slate-700' },
  CANCELLED: { labelKey: 'opsExtra.staff.staffCourtStatus.status.CANCELLED', tone: 'border-slate-200 bg-slate-50 text-slate-700' },
  NO_SHOW: { labelKey: 'opsExtra.staff.staffCourtStatus.status.NO_SHOW', tone: 'border-rose-200 bg-rose-50 text-rose-900' },
};
const venueTimeZone = 'Asia/Ho_Chi_Minh';
const localDate = new Intl.DateTimeFormat('sv-SE', { timeZone: venueTimeZone, dateStyle: 'short' });
const pageSize = 10;
const guestColumns = 'md:grid-cols-[minmax(0,1.4fr)_minmax(0,0.85fr)_minmax(0,1.15fr)_minmax(0,0.9fr)_8.5rem]';

type RosterStatusFilter = 'ALL' | 'ACTIVE_PLAY' | 'CONFIRMED' | 'HELD' | 'ENDED' | 'ISSUE';

function customerInitials(name: string, fallback: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[parts.length - 1][0] ?? ''}`.toUpperCase();
}

function classifyRosterKey(order: LessorBookingOrder, updatedAt: number): Exclude<RosterStatusFilter, 'ALL'> {
  if (order.status === 'CANCELLED' || order.status === 'NO_SHOW') return 'ISSUE';
  if (order.slotEnd && Date.parse(order.slotEnd) <= updatedAt) return 'ENDED';
  if (order.status === 'HELD') return 'HELD';
  if (order.status === 'CONFIRMED') return 'CONFIRMED';
  return 'ACTIVE_PLAY';
}

function normalizeSearch(value: string) {
  return value.toLocaleLowerCase('vi').normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/\u0111/g, 'd');
}

function bookingBadge(order: LessorBookingOrder, updatedAt: number) {
  if (order.status === 'CANCELLED' || order.status === 'NO_SHOW') return bookingStatuses[order.status];
  if (order.slotEnd && Date.parse(order.slotEnd) <= updatedAt) return bookingStatuses.ENDED;
  if (order.status === 'HELD') return bookingStatuses.HELD;
  if (order.status === 'CONFIRMED') return bookingStatuses.CONFIRMED;
  return order.slotStart && Date.parse(order.slotStart) <= updatedAt ? bookingStatuses.RENTED : bookingStatuses.CHECKED_IN;
}

interface StaffCourtStatusBase {
  snapshot: VenueCourtSnapshot | null;
  error: string | null;
  onRefresh: () => void;
  onOpenOrder: (reservationId: string) => void;
}

type StaffCourtStatusProps = StaffCourtStatusBase & ({
  view: 'floor';
  venueName: string;
  listings: PublishedListing[];
  onOpenVenue?: () => void;
  floorGroup: string;
  selectedCourtId: string | null;
  archetype?: VenueFloorArchetype;
  onChangeArchetype?: (archetype: VenueFloorArchetype) => void;
  onSelectCourt: (id: string) => void;
  onSelectFloorGroup: (groupId: string) => void;
  onInspectCourt?: (court: VenueCourt) => void;
  onEditFloor?: (groupId: string, groupName: string) => void;
  onEditMasterFloor?: () => void;
} | {
  view: 'roster';
  onOpenSchedule: () => void;
  onOpenInventory: () => void;
});

const headerAction = 'inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-[#DDE8E1] px-3 text-xs font-semibold text-[#16422C] hover:bg-[#EDF5EF]';

export function StaffCourtStatus(props: StaffCourtStatusProps) {
  const { t, i18n } = useTranslation();
  const locale = i18n.resolvedLanguage?.startsWith('en') ? 'en-US' : 'vi-VN';
  const { localClock, localRefreshClock } = useMemo(() => ({
    localClock: new Intl.DateTimeFormat(locale, {
      timeZone: venueTimeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }),
    localRefreshClock: new Intl.DateTimeFormat(locale, {
      timeZone: venueTimeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }),
  }), [locale]);
  const bookingTime = (order: LessorBookingOrder, today: string) => {
    if (!order.slotStart) return order.slotLabel;
    const label = (iso: string) => {
      const date = new Date(iso);
      const day = localDate.format(date);
      const clock = localClock.format(date);
      return day === today ? clock : `${clock} (${day.slice(8, 10)}/${day.slice(5, 7)})`;
    };
    const start = label(order.slotStart);
    return order.slotEnd ? `${start} – ${label(order.slotEnd)}` : start;
  };
  const { snapshot, error, onRefresh, onOpenOrder } = props;
  const prefersReduced = useReducedMotion();
  const [floorMode, setFloorMode] = useState<{ mode: 'MASTER' | 'PUBLISHED' | 'GROUP'; selected: string | null } | null>(null);
  const [rosterGroup, setRosterGroup] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<RosterStatusFilter>('ALL');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const floorListings = props.view === 'floor' ? props.listings : undefined;

  const groups = useMemo(() => {
    const entries = new Map(floorListings?.map(listing => [listing.groupId, listing.groupName]));
    for (const item of [...(snapshot?.courts ?? []), ...(snapshot?.bookings ?? [])]) {
      entries.set(item.groupId, item.groupName);
    }
    return [...entries].sort((a, b) => a[1].localeCompare(b[1], locale));
  }, [snapshot, floorListings, locale]);

  const activeGroup = (props.view === 'floor' ? groups.find(([id]) => id === props.floorGroup) : undefined) ?? groups[0];
  const activeGroupId = activeGroup?.[0];
  const listing = floorListings?.find(item => item.groupId === activeGroupId);
  const courts = useMemo(() => snapshot?.courts.filter(court => court.groupId === activeGroupId) ?? [],
    [snapshot, activeGroupId]);
  const bookingById = useMemo(() => new Map(snapshot?.bookings.map(order => [order.reservationId, order])), [snapshot]);
  const refreshedAt = snapshot ? Date.parse(snapshot.updatedAt) : 0;

  const groupBookings = useMemo(() => {
    const queryText = normalizeSearch(query.trim());
    return snapshot?.bookings.filter(order => (rosterGroup === 'ALL' || order.groupId === rosterGroup)
      && normalizeSearch(`${order.customerName} ${order.customerPhone ?? ''} ${order.orderId} ${order.unitNumber}`).includes(queryText)) ?? [];
  }, [snapshot, rosterGroup, query]);

  const rosterStats = useMemo(() => {
    let activePlay = 0;
    let awaiting = 0;
    let held = 0;
    let ended = 0;
    let issue = 0;
    let expectedBalanceAtCounter = 0;

    for (const order of groupBookings) {
      const bucket = classifyRosterKey(order, refreshedAt);
      if (bucket === 'ACTIVE_PLAY') activePlay += 1;
      else if (bucket === 'CONFIRMED') awaiting += 1;
      else if (bucket === 'HELD') held += 1;
      else if (bucket === 'ENDED') ended += 1;
      else issue += 1;
      if (order.status === 'CONFIRMED' || order.status === 'COMPLETED') {
        expectedBalanceAtCounter += order.remainingAtVenue || 0;
      }
    }
    return {
      total: groupBookings.length,
      activePlay,
      awaiting,
      held,
      ended,
      issue,
      expectedBalanceAtCounter,
    };
  }, [groupBookings, refreshedAt]);

  const bookings = useMemo(() => {
    if (statusFilter === 'ALL') return groupBookings;
    return groupBookings.filter((order) => classifyRosterKey(order, refreshedAt) === statusFilter);
  }, [groupBookings, statusFilter, refreshedAt]);

  const pageCount = Math.max(1, Math.ceil(bookings.length / pageSize));
  const currentPage = Math.min(page, pageCount);

  const loadStatus = error
    ? <p role="status" className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
      {snapshot ? t('opsExtra.staff.staffCourtStatus.staleRefreshNotice') : error}
    </p>
    : !snapshot && <p role="status" className="text-sm text-slate-600">
      {props.view === 'floor' ? t('opsExtra.staff.staffCourtStatus.loadingFloor') : t('opsExtra.staff.staffCourtStatus.loadingRoster')}
    </p>;

  if (props.view === 'floor') {
    const { venueName, onEditFloor, onOpenVenue, onInspectCourt, onEditMasterFloor } = props;
    const draft = snapshot?.masterFloor;
    const published = snapshot?.publishedMasterFloor;
    const showPublishedOption = !!published?.courts.length
      && (draft?.version !== published.version || draft.courts.length !== published.courts.length);
    const masterHasSelection = draft?.courts.some(({ unit }) => unit.id === props.selectedCourtId);
    const publishedHasSelection = published?.courts.some(({ unit }) => unit.id === props.selectedCourtId);
    const requestedMode = floorMode?.selected === props.selectedCourtId ? floorMode.mode : undefined;
    const defaultMode = !props.selectedCourtId || masterHasSelection ? 'MASTER'
      : publishedHasSelection ? 'PUBLISHED' : 'GROUP';
    const mapMode = requestedMode && (requestedMode !== 'PUBLISHED' || showPublishedOption)
      ? requestedMode : defaultMode;
    const master = mapMode === 'PUBLISHED' ? published : draft;
    const views = [
      ['MASTER', published && !showPublishedOption ? t('opsExtra.staff.staffCourtStatus.viewMaster') : t('opsExtra.staff.staffCourtStatus.viewInternal')],
      ...(showPublishedOption ? [['PUBLISHED', t('opsExtra.staff.staffCourtStatus.viewPublished')]] as const : []),
      ['GROUP', t('opsExtra.staff.staffCourtStatus.viewGroup')],
    ] as const;
    return (
      <ScrollReveal yOffset={16}>
      <section id="so-do-cum-san" tabIndex={-1} aria-label={t('opsExtra.staff.staffCourtStatus.floorSectionAria')}
        className="scroll-mt-24 rounded-[26px] border border-[#DCEAE7] bg-white shadow-[0_12px_40px_rgba(21,49,43,0.06)]">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E6EFEC] px-4 py-4 sm:px-6">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECF7F2] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#145D4A]">
              <LayoutGrid className="h-3 w-3" />
              {t('opsExtra.staff.staffCourtStatus.floorBadge')}
            </span>
            <h2 className="mt-1.5 text-xl font-bold tracking-tight text-[#152938]">{t('opsExtra.staff.staffCourtStatus.floorHeading')}</h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {venueName}
              {snapshot && <> · <time dateTime={snapshot.updatedAt}>{t('opsExtra.staff.staffCourtStatus.updatedAt', { time: localRefreshClock.format(refreshedAt) })}</time></>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {onEditMasterFloor && (
              <button type="button" onClick={onEditMasterFloor} className={`${headerAction} cursor-pointer`}>
                <DraftingCompass aria-hidden="true" size={15} /> {t('opsExtra.staff.staffCourtStatus.setupMasterFloorBtn')}
              </button>
            )}
            {onOpenVenue && (
              <button type="button" onClick={onOpenVenue}
                className={`${headerAction} hidden cursor-pointer lg:inline-flex`}>
                <ExternalLink aria-hidden="true" size={14} /> {t('opsExtra.staff.staffCourtStatus.viewShopBtn')}
              </button>
            )}
            <button type="button" onClick={onRefresh} className={`${headerAction} cursor-pointer`}>
              <RefreshCw aria-hidden="true" size={14} /> {t('opsExtra.staff.staffCourtStatus.refreshBtn')}
            </button>
            <a href="#danh-sach-cum-san"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-[#16422C] px-3.5 text-xs font-semibold text-white transition hover:bg-[#23563C]">
              <List aria-hidden="true" size={14} /> {t('opsExtra.staff.staffCourtStatus.courtListBtn')}
            </a>
          </div>
        </header>
        <div className="space-y-4 px-4 py-4 sm:px-6">
          {loadStatus}
          {!!(draft?.courts.length || published?.courts.length) && (
            <div className="flex flex-wrap gap-2" aria-label={t('opsExtra.staff.staffCourtStatus.floorModeAria')}>
              {views.map(([mode, label]) => (
                <button type="button" key={mode} aria-pressed={mapMode === mode}
                  className={`${headerAction} aria-pressed:border-[#A9CABC] aria-pressed:bg-[#E7F3ED]`}
                  onClick={() => setFloorMode({ mode, selected: props.selectedCourtId })}>{label}</button>
              ))}
            </div>
          )}
          {snapshot && master && mapMode !== 'GROUP' && (master.courts.length > 0 || showPublishedOption) ? (
            <StaffVenueMasterFloor key={mapMode} map={master} snapshot={snapshot} selectedId={props.selectedCourtId}
              onSelect={id => { setFloorMode({ mode: mapMode, selected: id }); props.onSelectCourt(id); }}
              onInspect={onInspectCourt} onOpenOrder={onOpenOrder} bookingTime={order => bookingTime(order, snapshot.today)} />
          ) : snapshot && (activeGroup ? (
            <>
              <div className="max-w-md">
                <PillSelect variant="soft" ariaLabel={t('opsExtra.staff.staffCourtStatus.selectFloorGroupAria')} value={activeGroup[0]} onChange={props.onSelectFloorGroup}
                  options={groups.map(([id, name]) => ({ value: id, label: name }))} />
              </div>
              <LiveCourtFloor key={activeGroup[0]} courts={courts}
                layout={snapshot.layouts.find(layout => layout.groupId === activeGroup[0])}
                listing={listing}
                archetype={props.archetype}
                onChangeArchetype={props.onChangeArchetype}
                selectedId={props.selectedCourtId} onSelectCourt={id => { setFloorMode({ mode: 'GROUP', selected: id }); props.onSelectCourt(id); }}
                sportCode={listing?.sportCode} sportName={listing?.sportName}
                bookings={bookingById} bookingTime={order => bookingTime(order, snapshot.today)}
                onInspectCourt={onInspectCourt}
                onOpenOrder={onOpenOrder}
                onEdit={onEditFloor ? () => onEditFloor(...activeGroup) : undefined} />
            </>
          ) : <p className="text-sm text-slate-600">{t('opsExtra.staff.staffCourtStatus.noGroupsToDisplay')}</p>)}
        </div>
      </section>
      </ScrollReveal>
    );
  }

    const filterPills: Array<{ id: RosterStatusFilter; label: string; count: number }> = [
      { id: 'ALL', label: t('opsExtra.staff.staffCourtStatus.rosterFilter.ALL'), count: rosterStats.total },
      { id: 'ACTIVE_PLAY', label: t('opsExtra.staff.staffCourtStatus.rosterFilter.ACTIVE_PLAY'), count: rosterStats.activePlay },
      { id: 'CONFIRMED', label: t('opsExtra.staff.staffCourtStatus.rosterFilter.CONFIRMED'), count: rosterStats.awaiting },
      { id: 'HELD', label: t('opsExtra.staff.staffCourtStatus.rosterFilter.HELD'), count: rosterStats.held },
      { id: 'ENDED', label: t('opsExtra.staff.staffCourtStatus.rosterFilter.ENDED'), count: rosterStats.ended },
      { id: 'ISSUE', label: t('opsExtra.staff.staffCourtStatus.rosterFilter.ISSUE'), count: rosterStats.issue },
    ];

    return (
      <div className="space-y-5">
        {/* Top KPI & Filter Command Card (aligned with VenueOperationsDashboard) */}
        <ScrollReveal yOffset={16}>
          <section
            aria-label={t('opsExtra.staff.staffCourtStatus.rosterSectionAria')}
            className="rounded-[26px] border border-[#DCEAE7] bg-white p-5 shadow-[0_12px_40px_rgba(21,49,43,0.06)] sm:p-6"
          >
            <header className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#ECF7F2] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-[#145D4A]">
                  <Activity className="h-3 w-3" />
                  {t('opsExtra.staff.staffCourtStatus.rosterBadge')}
                </span>
                <h2 className="mt-1.5 flex items-center gap-2 text-xl font-bold tracking-tight text-[#152938]">
                  <Users aria-hidden="true" size={20} className="text-[#145D4A]" />
                  {t('opsExtra.staff.staffCourtStatus.rosterHeading')}
                </h2>
                <p className="mt-0.5 text-xs text-neutral-600">
                  {snapshot
                    ? <>{t('opsExtra.staff.staffCourtStatus.datePrefix')} <time dateTime={snapshot.today} className="font-semibold text-[#15382A]">{snapshot.today.split('-').reverse().join('/')}</time> · {t('opsExtra.staff.staffCourtStatus.rosterSubtitle')}</>
                    : t('opsExtra.staff.staffCourtStatus.syncingTodayShifts')}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={onRefresh} className={`${headerAction} cursor-pointer transition`}>
                  <RefreshCw aria-hidden="true" size={14} /> {t('opsExtra.staff.staffCourtStatus.refreshBtn')}
                </button>
                <button type="button" onClick={props.onOpenSchedule} className={`${headerAction} cursor-pointer transition`}>
                  <CalendarDays aria-hidden="true" size={14} /> {t('opsExtra.staff.staffCourtStatus.weeklyScheduleBtn')}
                </button>
                <button
                  type="button"
                  onClick={props.onOpenInventory}
                  className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-[#16422C] px-3.5 text-xs font-semibold text-white transition hover:bg-[#23563C]"
                >
                  <LayoutGrid aria-hidden="true" size={14} /> {t('opsExtra.staff.staffCourtStatus.floorAndGroupsBtn')}
                </button>
              </div>
            </header>

            {snapshot && (
              <motion.dl
                variants={DASHBOARD_STAGGER_CONTAINER}
                initial={prefersReduced ? 'show' : 'hidden'}
                animate="show"
                className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-4 sm:gap-3"
              >
                <motion.div
                  variants={DASHBOARD_STAGGER_ITEM}
                  whileHover={{ y: -2 }}
                  className="min-w-0 rounded-2xl border border-[#154C40] bg-gradient-to-br from-[#113A34] via-[#175046] to-[#237159] p-3.5 text-white transition-shadow hover:shadow-md sm:p-4"
                >
                  <dt className="flex items-center gap-2 text-xs font-semibold">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white/15 text-[#E7F7D4]">
                      <Users aria-hidden="true" className="h-3.5 w-3.5" />
                    </span>
                    {t('opsExtra.staff.staffCourtStatus.kpiTotalToday')}
                  </dt>
                  <dd className="mt-2 flex items-baseline gap-2 text-xl font-bold tracking-tight lg:text-2xl">
                    <AnimatedCounter value={rosterStats.total} />
                    <span className="text-[11px] font-medium text-emerald-100/80">{t('opsExtra.staff.staffCourtStatus.bookingsUnit')}</span>
                  </dd>
                </motion.div>

                <motion.div
                  variants={DASHBOARD_STAGGER_ITEM}
                  whileHover={{ y: -2 }}
                  className="min-w-0 rounded-2xl border border-[#DFECE9] bg-[#F5FAF9] p-3.5 text-[#153F37] transition-shadow hover:shadow-md sm:p-4"
                >
                  <dt className="flex items-center gap-2 text-xs font-semibold">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-[#247362] shadow-2xs">
                      <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                    </span>
                    {t('opsExtra.staff.staffCourtStatus.kpiActivePlay')}
                  </dt>
                  <dd className="mt-2 flex items-baseline gap-2 text-xl font-bold tracking-tight lg:text-2xl">
                    <AnimatedCounter value={rosterStats.activePlay} />
                    <span className="text-[11px] font-medium text-[#466355]">({t('opsExtra.staff.staffCourtStatus.endedCount', { count: rosterStats.ended })})</span>
                  </dd>
                </motion.div>

                <motion.div
                  variants={DASHBOARD_STAGGER_ITEM}
                  whileHover={{ y: -2 }}
                  className="min-w-0 rounded-2xl border border-[#DCE5F5] bg-[#F4F7FD] p-3.5 text-[#163464] transition-shadow hover:shadow-md sm:p-4"
                >
                  <dt className="flex items-center gap-2 text-xs font-semibold">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-[#2F6FED] shadow-2xs">
                      <Clock3 aria-hidden="true" className="h-3.5 w-3.5" />
                    </span>
                    {t('opsExtra.staff.staffCourtStatus.kpiAwaitingCheckin')}
                  </dt>
                  <dd className="mt-2 flex items-baseline gap-2 text-xl font-bold tracking-tight lg:text-2xl">
                    <AnimatedCounter value={rosterStats.awaiting} />
                    <span className="text-[11px] font-medium text-[#4A6595]">
                      ({t('opsExtra.staff.staffCourtStatus.heldCount', { count: rosterStats.held })})
                    </span>
                  </dd>
                </motion.div>

                <motion.div
                  variants={DASHBOARD_STAGGER_ITEM}
                  whileHover={{ y: -2 }}
                  className="min-w-0 rounded-2xl border border-[#F3DFC1] bg-[#FFF9F0] p-3.5 text-[#703606] transition-shadow hover:shadow-md sm:p-4"
                >
                  <dt className="flex items-center gap-2 text-xs font-semibold">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-white text-[#C66312] shadow-2xs">
                      <Wallet aria-hidden="true" className="h-3.5 w-3.5" />
                    </span>
                    {t('opsExtra.staff.staffCourtStatus.kpiRemainingCounter')}
                  </dt>
                  <dd className="mt-2 break-words text-xl font-bold tracking-tight lg:text-2xl">
                    <AnimatedVnd value={rosterStats.expectedBalanceAtCounter} />
                  </dd>
                </motion.div>
              </motion.dl>
            )}
          </section>
        </ScrollReveal>

        {/* SHIFT ROSTER LIST CARD */}
        <ScrollReveal delay={0.05} yOffset={16}>
          <section className="overflow-hidden rounded-[26px] border border-[#DCEAE7] bg-white shadow-xs">
            <div className="space-y-3 border-b border-[#E6EFEC] bg-[#FAFDFC] px-4 py-4 sm:px-6">
              {loadStatus}
              {snapshot && (
                <>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-[14rem_minmax(0,1fr)]">
                    <PillSelect
                      variant="soft"
                      ariaLabel={t('opsExtra.staff.staffCourtStatus.filterRosterGroupAria')}
                      value={rosterGroup}
                      onChange={value => { setRosterGroup(value); setPage(1); }}
                      options={[{ value: 'ALL', label: t('opsExtra.staff.staffCourtStatus.allGroups') }, ...groups.map(([id, name]) => ({ value: id, label: name }))]}
                    />
                    <label className="relative block min-w-0">
                      <Search aria-hidden="true" size={15} className="pointer-events-none absolute left-3.5 top-3 text-slate-500" />
                      <input
                        type="search"
                        value={query}
                        onChange={event => { setQuery(event.target.value); setPage(1); }}
                        aria-label={t('opsExtra.staff.staffCourtStatus.searchAria')}
                        placeholder={t('opsExtra.staff.staffCourtStatus.searchPlaceholder')}
                        className="min-h-10 w-full rounded-xl border border-[#D8E5DF] bg-white pl-10 pr-3.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#16422C] focus:outline-none"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap gap-1.5" role="group" aria-label={t('opsExtra.staff.staffCourtStatus.quickStatusFilterAria')}>
                    {filterPills.map((pill) => {
                      const active = statusFilter === pill.id;
                      return (
                        <button
                          key={pill.id}
                          type="button"
                          onClick={() => { setStatusFilter(pill.id); setPage(1); }}
                          className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold transition ${
                            active
                              ? 'border-[#16422C] bg-[#16422C] text-white shadow-2xs'
                              : 'border-[#DCEAE7] bg-white text-[#355246] hover:bg-[#EDF5F1]'
                          }`}
                        >
                          <span>{pill.label}</span>
                          <span
                            className={`rounded-full px-1.5 py-0.2 text-[10px] tabular-nums ${
                              active ? 'bg-white/20 text-white' : 'bg-[#EFF5F3] text-[#4A655A]'
                            }`}
                          >
                            {pill.count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            {snapshot && (
              <>
                <div aria-hidden="true" className={`hidden gap-3 bg-[#F3F8F6] px-6 py-2.5 text-[11px] font-bold uppercase tracking-wider text-[#426154] md:grid ${guestColumns}`}>
                  <span>{t('opsExtra.staff.staffCourtStatus.colGuest')}</span>
                  <span>{t('opsExtra.staff.staffCourtStatus.colTimeSlot')}</span>
                  <span>{t('opsExtra.staff.staffCourtStatus.colLocation')}</span>
                  <span>{t('opsExtra.staff.staffCourtStatus.colPayment')}</span>
                  <span>{t('opsExtra.staff.staffCourtStatus.colStatus')}</span>
                </div>

                {bookings.length === 0 ? (
                  <div className="px-4 py-10 text-center sm:px-6">
                    <p className="text-sm font-semibold text-[#15382A]">{t('opsExtra.staff.staffCourtStatus.emptyTitle')}</p>
                    <p className="mt-1 text-xs text-slate-500">
                      {t('opsExtra.staff.staffCourtStatus.emptyHint')}
                    </p>
                  </div>
                ) : (
                  <motion.ul
                    variants={DASHBOARD_STAGGER_CONTAINER}
                    initial={prefersReduced ? 'show' : 'hidden'}
                    animate="show"
                    className="divide-y divide-[#E6EEE8]"
                  >
                    {bookings.slice((currentPage - 1) * pageSize, currentPage * pageSize).map(order => {
                      const status = bookingBadge(order, refreshedAt);
                      return (
                        <motion.li key={order.reservationId} variants={DASHBOARD_STAGGER_ITEM}>
                          <button
                            type="button"
                            onClick={() => onOpenOrder(order.reservationId)}
                            className={`group grid w-full cursor-pointer grid-cols-1 items-center gap-2 px-4 py-3.5 text-left text-sm transition hover:bg-[#F5FAF7] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#2A7350] sm:px-6 md:gap-3 ${guestColumns}`}
                          >
                            <span className="flex min-w-0 items-center gap-3">
                              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-[#D4E6DD] bg-[#EBF6F1] text-xs font-bold text-[#145D4A]">
                                {customerInitials(order.customerName, t('opsExtra.staff.staffCourtStatus.guestInitials'))}
                              </span>
                              <span className="min-w-0">
                                <span className="block truncate font-bold text-[#15382A] group-hover:text-[#0B4A35]">
                                  {order.customerName}
                                </span>
                                <span className="block truncate text-[11px] tabular-nums text-slate-500">
                                  {order.orderId}
                                  {order.customerPhone ? ` · •••• ${order.customerPhone.slice(-4)}` : ''}
                                </span>
                              </span>
                            </span>

                            <span className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-[#E2ECE8] bg-[#F8FBF9] px-2.5 py-1 text-xs font-semibold tabular-nums text-[#15382A]">
                              <Clock3 aria-hidden="true" size={12} className="text-[#148162]" />
                              {bookingTime(order, snapshot.today)}
                            </span>

                            <span className="min-w-0">
                              <span className="inline-flex items-center gap-1 text-xs font-bold text-[#0F172A]">
                                <MapPin aria-hidden="true" size={12} className="shrink-0 text-[#148162]" />
                                {order.unitNumber}
                              </span>
                              <span className="block truncate text-[11px] text-slate-600">{order.groupName}</span>
                            </span>

                            <span className="min-w-0 text-xs tabular-nums">
                              <span className="block font-semibold text-[#115946]">
                                {t('opsExtra.staff.staffCourtStatus.depositedPrefix')} {formatVnd(order.paidEscrow)}
                              </span>
                              <span className="block text-[11px] text-slate-500">
                                {order.remainingAtVenue > 0
                                  ? `${t('opsExtra.staff.staffCourtStatus.atCounterPrefix')}: ${formatVnd(order.remainingAtVenue)}`
                                  : t('opsExtra.staff.staffCourtStatus.paidInFull')}
                              </span>
                            </span>

                            <span className="flex items-center justify-between gap-2">
                              <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${status.tone}`}>
                                {t(status.labelKey)}
                              </span>
                              <ChevronRight aria-hidden="true" size={15} className="shrink-0 text-[#527064] transition-transform group-hover:translate-x-0.5" />
                            </span>
                          </button>
                        </motion.li>
                      );
                    })}
                  </motion.ul>
                )}

                {pageCount > 1 && (
                  <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6EEE8] bg-[#FAFDFC] px-4 py-3 text-xs text-slate-700 sm:px-6">
                    <span>
                      {t('opsExtra.staff.staffCourtStatus.paginationStatus', { page: currentPage, totalPages: pageCount, count: bookings.length })}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={currentPage === 1}
                        onClick={() => setPage(currentPage - 1)}
                        className="cursor-pointer rounded-lg border border-[#DDE8E1] bg-white px-3 py-1.5 font-semibold hover:bg-[#F3F8F6] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {t('opsExtra.staff.staffCourtStatus.prevBtn')}
                      </button>
                      <button
                        type="button"
                        disabled={currentPage === pageCount}
                        onClick={() => setPage(currentPage + 1)}
                        className="cursor-pointer rounded-lg border border-[#DDE8E1] bg-white px-3 py-1.5 font-semibold hover:bg-[#F3F8F6] disabled:cursor-not-allowed disabled:opacity-45"
                      >
                        {t('opsExtra.staff.staffCourtStatus.nextBtn')}
                      </button>
                    </div>
                  </footer>
                )}
              </>
            )}
          </section>
        </ScrollReveal>
      </div>
    );
}
